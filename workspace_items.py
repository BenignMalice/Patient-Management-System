"""Encrypted shared work in progress. Never part of visit counts or email queues."""
import base64
import datetime
import hashlib
import io
import json
import re
import zipfile



def require(ok,msg):
    if not ok:raise ValueError(msg)

CONTACTS = {prefix+suffix: label+' '+part
            for prefix,label in [('emergency','Emergency contact'),('kin','Next of kin')]
            for suffix,part in [('Name','name'),('Relationship','relationship'),('Phone','phone'),
                                ('Alt','alternate phone'),('Email','email'),('Country','country')]}
CONTACTS['companyEmergency']='Company emergency contact'

def contacts(person,data):
    for key,label in CONTACTS.items():
        if key not in data:continue
        value=data[key]
        require(isinstance(value,str) and len(value)<=250 and value.strip().isprintable(),'Check '+label+'.')
        value=value.strip()
        if key.endswith('Email'):
            require(not value or re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+',value),'Check '+label+'.')
            value=value.lower()
        person[key]=value

def valid_docx(raw):
    import documents
    require(0<len(raw)<=5*1024*1024 and documents.identify(raw,'docx')=='docx','Choose a DOCX template up to 5 MB.')
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        require(len(z.infolist())<=1000 and sum(i.file_size for i in z.infolist())<=32*1024*1024,'Template too large.')
        for name in z.namelist():
            require('..' not in name and not re.search(r'(vbaProject|activeX|embeddings/|\.bin$)',name,re.I),'Use a plain Word template without embedded objects.')
            if name.endswith(('.rels','.xml')):
                xml=z.read(name)
                require(not re.search(rb'<!DOCTYPE|TargetMode\s*=\s*["\']External|<\w+:(?:altChunk|instrText|fldSimple)\b',xml,re.I),
                        'Remove external links, dynamic fields and embedded content.')

def signature(db,values):
    pid=values.get('pid')
    if not pid:return ''
    require(pid in db['patients'],'Patient file changed. Review the original before continuing.')
    source=[db['patients'][pid],[v for v in db['visits'] if v['pid']==pid]]
    return hashlib.sha256(json.dumps(source,sort_keys=True).encode()).hexdigest()

def setup(con):
    con.execute('CREATE TABLE IF NOT EXISTS work_items(id TEXT PRIMARY KEY,content BLOB NOT NULL)')

def get(con,crypt,key):
    import access
    row=con.execute('SELECT content FROM work_items WHERE id=?',(key,)).fetchone()
    return access.decode(row[0],crypt) if row else None

def consume(con,crypt,data,db,actor):
    import access
    key=data.get('workId')
    if not key:return
    setup(con)
    item=get(con,crypt,key)
    require(actor and item and item['type']=='draft' and item['rev']==data.get('workRev'),'Draft changed or completed elsewhere. Reopen Drafts.')
    require(item['base']==signature(db,item['values']),'Patient changed. Review the current record before re-entering this draft.')
    require(all(item['values'].get(k,'')==data.get(k,'') for k in ('pid','id','parent')),'Draft belongs to another visit.')
    con.execute('DELETE FROM work_items WHERE id=?',(key,))
    access.record(con,crypt,actor,'Completed visit draft',item['title']+' · Started by '+item['author'])

def handle(con,crypt,db,actor,payload,version):
    import access
    import documents
    require(actor,'Sign in first.')
    setup(con)
    data=json.loads(payload)
    op,kind,key=data['op'],data['type'],data.get('key','')
    manager=actor['role'] in ('Manager','Admin')
    require(kind in ('draft','template','quality','guide') and (kind!='quality' or manager),'Restricted work area.')
    if op=='list':
        entries=[]
        for (raw,) in con.execute('SELECT content FROM work_items WHERE id LIKE ?',(kind+'-%',)):
            item=access.decode(raw,crypt)
            entries.append({k:v for k,v in item.items() if k not in ('values','files','content','base')})
        return {'items':sorted(entries,key=lambda r:r['at'],reverse=True)}
    require(re.fullmatch(kind+'-[a-zA-Z0-9-]{1,90}',key),'Invalid work item.')
    old=get(con,crypt,key)
    if op=='read':
        require(old,'This item has been removed.')
        access.record(con,crypt,actor,'Opened '+kind,old['title'])
        if kind=='draft':
            old['stale']=old['values'].get('pid') not in ('',*db['patients']) or old['base']!=signature(db,old['values'])
            old['version']=db['version']
        return old
    require(manager or kind=='draft','Only managers and administrators can change this list.')
    require(data.get('rev',0)==(old['rev'] if old else 0),'This item changed. Reopen the list.')
    if op=='delete':
        require(old,'Already removed.')
        details=access.explanation(data,[access.change(kind,old['title'],'Removed')])
        con.execute('DELETE FROM work_items WHERE id=?',(key,))
        access.record(con,crypt,actor,'Removed '+kind,old['title'],**details)
        return {'ok':True}
    require(op=='write','Unknown operation.')
    now=datetime.datetime.now().isoformat(timespec='seconds')
    item=dict(key=key,type=kind,at=now,by=actor['name'],author=old['author'] if old else actor['name'],rev=data.get('rev',0)+1)
    if kind=='draft':
        values=data['values']
        require(len(json.dumps(values))<900000,'Visit draft too large.')
        if not old:require(str(db['version'])==version,'Register changed. Refresh before creating a draft.')
        base=old['base'] if old else signature(db,values)
        if old and data.get('assignPatient'):
            require(not any(old['values'].get(k) for k in ('pid','id','parent')) and values.get('pid')
                    and not values.get('id') and str(db['version'])==version,'Review the draft and patient before linking.')
            base=signature(db,values)
            access.record(con,crypt,actor,'Assigned draft to existing patient',old['title']+' · '+db['patients'][values['pid']]['patientNumber'])
        elif old:
            require(all(old['values'].get(k)==values.get(k) for k in ('pid','id','parent')),'Draft patient or visit changed.')
        title=' '.join(str(values.get(f,'')) for f in ('firstName','lastName')).strip()[:150] or 'Unnamed patient'
        files=data.get('files',[])
        total=0
        for f in files:
            size=len(base64.b64decode(f['data'],validate=True))
            require(0<size<=documents.LIMIT and f['category'] in documents.CATEGORIES,'Invalid draft file.')
            total+=size
        require(total<=documents.BATCH_LIMIT,'Draft files exceed 60 MB.')
        item.update(title=title,values=values,files=files,base=base,day=values.get('date',''),attachments=len(files))
    elif kind=='guide':
        title=data['title'].strip()
        require(not old and 0<len(title)<=80 and title.isprintable(),'Choose a short, non-patient label.')
        item.update(title=title)
        if 'box' in data:
            box=data['box']
            require(isinstance(box,list) and len(box)==4 and all(type(x) in (int,float) and 0<=x<=1 for x in box)
                    and box[2]>0 and box[3]>0 and box[0]+box[2]<=1.00001 and box[1]+box[3]<=1.00001,'Check the selected line.')
            item.update(box=box)
        else:
            term=data.get('term','').strip()
            require(0<len(term)<=120 and term.isprintable(),'Enter a short reference term.')
            item.update(term=term)
    elif kind=='template':
        title=data['title'].strip()
        require(0<len(title)<=100,'Enter a template name.')
        valid_docx(base64.b64decode(data['content'],validate=True))
        item.update(title=title,content=data['content'])
    else:
        require(str(db['version'])==version,'Register changed. Reopen quality control.')
        item.update(title=data['title'][:250],reason=access.explanation(data,[])['reason'])
    con.execute('INSERT OR REPLACE INTO work_items VALUES(?,?)',(key,access.encode(item,crypt)))
    access.record(con,crypt,actor,('Updated ' if old else 'Added ')+kind,item['title'],reason=item.get('reason',''))
    return {'rev':item['rev'],'at':now}
