"""Store encrypted files separately from the visit index in the same SQLite database."""
import re
import datetime
import io
import json
import zipfile
import uuid
from register import require

LIMIT=15*1024*1024
BATCH_LIMIT=4*LIMIT
CATEGORIES=('Patient details','ROMIF','Admission','Surgery','Medevac','Examination notes','Doctor report','Medical Report','Laboratory results','Radiology report','Other')

def identify(data,ext=None):
    if ext in ('csv','txt'):
        try:
            text=data.decode('utf-8-sig')
        except UnicodeDecodeError:
            raise ValueError('Save text and CSV files as UTF-8.') from None
        require(text.strip() and not re.search(r'[\x00-\x08\x0b\x0e-\x1f]',text),'Choose a readable text file.')
        return ext
    if data.startswith((b'GIF87a',b'GIF89a')):
        return 'gif'
    if data.startswith(b'BM') and len(data)>=26 and int.from_bytes(data[2:6],'little')==len(data):
        return 'bmp'
    if data.startswith(bytes.fromhex('d0cf11e0a1b11ae1')):
        # Legacy Excel compound files have a Workbook or Book directory entry.
        def entry(name):
            return (name+'\x00').encode('utf-16le') in data
        if (entry('Workbook') or entry('Book')) and not (entry('_VBA_PROJECT_CUR') or entry('VBA')):
            return 'xls'
    if data.startswith(b'\xff\xd8\xff'):
        return 'jpg'
    if data.startswith(b'\x89PNG\r\n\x1a\n'):
        return 'png'
    if data.startswith(b'%PDF-'):
        return 'pdf'
    if data[:4]==b'RIFF' and data[8:12]==b'WEBP':
        return 'webp'
    if data[4:8]==b'ftyp' and data[8:12] in (b'heic',b'heix',b'mif1'):
        return 'heic'
    if data.startswith(b'PK\x03\x04'):
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                names=z.namelist()
                require(not any(x.lower().endswith('vbaproject.bin') or '/macrosheets/' in x.lower() for x in names),
                        'Choose a document without macros.')
                if 'word/document.xml' in names:
                    return 'docx'
                for kind,suffix in [('xlsx','xml'),('xlsb','bin')]:
                    if 'xl/workbook.'+suffix in names and any(n.startswith('xl/worksheets/') and n.endswith('.'+suffix) for n in names):
                        return kind
        except zipfile.BadZipFile:
            pass
    raise ValueError('Choose a supported PDF, Word, spreadsheet, text or image file.')

def unpack_visit(payload):
    # UTF-8 JSON metadata followed by contiguous binary attachments.
    end=payload.find(b'\n',0,1000000)
    require(end>0,'Invalid visit data.')
    meta=json.loads(payload[:end])
    start=end+1
    require(len(payload)-start<=BATCH_LIMIT,'Attach up to 60 MB per save.')
    files=[]
    for spec in meta['files']:
        size=spec['size']
        category=spec['category']
        require(category in CATEGORIES and type(size) is int and 0<size<=LIMIT,
                'Choose a supported document up to 15 MB.')
        files.append((category,memoryview(payload)[start:start+size],spec.get('ext')))
        start+=size
    require(start==len(payload) and files,'Incomplete file transfer. Please select the files again.')
    return meta['visit'],files


def attach(con,db,payload,crypt):
    if payload.startswith(b'{'):
        visit,files=unpack_visit(payload)
        for category,content,ext in files:
            store(con,db,visit['id'],category,bytes(content),crypt,ext)
        return
    header,_,data=payload.partition(b'\n')
    require(0<len(data)<=LIMIT and len(header)<256,'Choose a file up to 15 MB.')
    visit_id,category=header.decode('ascii').split('|')
    store(con,db,visit_id,category,data,crypt)


def store(con,db,visit_id,category,data,crypt,ext=None):
    visit=next((v for v in db['visits'] if v['id']==visit_id),None)
    require(visit is not None and category in CATEGORIES,'Select a saved visit and document category.')
    actual=identify(data,ext)
    require(ext is None or actual==ext or (actual=='jpg' and ext=='jpeg'),'The file contents do not match its extension.')
    import hashlib
    fingerprint=hashlib.sha256(data).hexdigest()
    for existing in visit.get('documents',[]):
        if existing['size']!=len(data) or existing['category']!=category:continue
        if not existing.get('digest'):
            existing['digest']=hashlib.sha256(retrieve(con,db,existing['id'],crypt)).hexdigest()
        require(existing['digest']!=fingerprint,'Identical document already attached to this visit under this category.')
    doc=dict(digest=fingerprint,id=uuid.uuid4().hex,category=category,ext=actual,size=len(data),
             created=datetime.datetime.now().isoformat(timespec='seconds'))
    con.execute('CREATE TABLE IF NOT EXISTS documents(id TEXT PRIMARY KEY, content BLOB NOT NULL)')
    con.execute('INSERT INTO documents VALUES(?,?)',(doc['id'],crypt(data,True)))
    visit.setdefault('documents',[]).append(doc)

def detach(db,data):
    """Retain the encrypted original and metadata outside the active patient record."""
    visit=next((v for v in db['visits'] if v['id']==data.get('visit') and v['pid']==data.get('pid')),None)
    require(visit,'Check the patient and visit before removing a document.')
    doc=next((f for f in visit.get('documents',[]) if f['id']==data.get('document')),None)
    require(doc,'Document no longer attached to this visit. Reopen the patient record.')
    visit['documents'].remove(doc)
    db['log'].append(dict(at=datetime.datetime.now().isoformat(),visit=visit['id'],
                          pid=visit['pid'],removedDocument=doc))
    if doc['category']=='Laboratory results':
        # A visit may have changed date or been merged since the order was saved.
        for days in db.get('labOrders',{}).values():
            for day,ids in list(days.items()):
                if doc['id'] in ids:
                    ids.remove(doc['id'])
                    if len(ids)<2:
                        del days[day]
    return visit,doc


def retrieve(con,db,key,crypt):
    require(any(doc['id']==key for v in db['visits'] for doc in v.get('documents',[])),'Unknown document.')
    row=con.execute('SELECT content FROM documents WHERE id=?',(key,)).fetchone()
    require(row is not None,'Document missing.')
    return crypt(row[0],False)


def name_documents(db):
    """Assign Windows-safe names while keeping the encrypted blob IDs stable."""
    counts={}
    changed=False
    for visit in db['visits']:
        for doc in visit.get('documents',[]):
            patient=db['patients'][visit['pid']]
            name=safe_part(patient['name']) or patient['patientNumber']
            kind={'Doctor report':'Medical Report','ROMIF':'ROMIF'}.get(doc['category'],doc['category'].title())
            stem=f"{name} - {safe_part(visit['number'])} - {safe_part(kind)}"
            key=(visit['pid'],stem.casefold(),doc['ext'])
            counts[key]=counts.get(key,0)+1
            suffix='' if counts[key]==1 else f' ({counts[key]})'
            filename=f"{stem}{suffix}.{doc['ext']}"
            if doc.get('filename')!=filename:
                doc['filename']=filename
                changed=True
    return changed


def safe_part(text):
    return re.sub(r'[<>:"/\\|?*\x00-\x1f\u202a-\u202e\u2066-\u2069]', '_', text.strip())[:80].strip(' .')


def mail_selection(con,db,request,crypt):
    recipient=request.get('recipient','').strip().lower()
    require(re.fullmatch(r"[A-Za-z0-9_.+%-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+",recipient),
            'Enter one manager email address.')
    ids=request.get('ids',[])
    require(isinstance(ids,list) and ids and len(set(ids))==len(ids),'Select one or more documents.')
    allowed={f['id']:f for v in db['visits'] if v['pid']==request.get('pid') for f in v.get('documents',[])}
    require(all(key in allowed for key in ids),'Select documents belonging to this patient only.')
    require(sum(allowed[k]['size'] for k in ids)<=LIMIT,'Choose at most 15 MB per email.')
    require(any(allowed[k]['category']=='ROMIF' for k in ids) or request.get('acknowledgeNoRomif') is True,
            'Select a ROMIF or acknowledge its absence.')
    return recipient,[(allowed[k]['filename'],retrieve(con,db,k,crypt)) for k in ids]


def confirm_labs(db,data):
    require(data.get('confirmed') is True,'Check the patient and results before saving.')
    visit=next((v for v in db['visits'] if v['id']==data.get('visit') and v['pid']==data.get('pid')),None)
    require(visit is not None,'Unknown patient or visit.')
    doc=next((d for d in visit.get('documents',[]) if d['id']==data.get('document') and d['category']=='Laboratory results'),None)
    require(doc is not None,'Select a laboratory report from this visit.')
    ids=daily_lab_ids(db,visit['pid'],visit['date'])
    order=db.get('labOrders',{}).get(visit['pid'],{}).get(visit['date'],[])
    require(len(ids)<2 or set(order)==ids,'Confirm the order of the same-day reports first.')
    rows=data.get('rows')
    require(isinstance(rows,list) and 1<=len(rows)<=100,'Check the number of results.')
    for row in rows:
        require(isinstance(row,dict) and row.keys()=={'test','value','unit','range'} and
                all(isinstance(v,str) and len(v)<=100 and v==v.strip() and v.isprintable() for v in row.values())
                and row['test'] and row['value'],'Check the test names and results.')
    stamp=datetime.datetime.now().isoformat(timespec='seconds')
    previous=doc.get('labs')
    if 'labs' in doc:
        db['log'].append(dict(at=stamp,document=doc['id'],previousLabs=doc['labs']))
    collected=data.get('collected','')
    require(isinstance(collected,str),'Check collection date and time.')
    if collected:
        require(re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}',collected) and len(collected)==16 and datetime.datetime.fromisoformat(collected).isoformat(timespec='minutes')==collected,'Check collection date and time.')
    doc['labs']=dict(rows=rows,confirmedAt=stamp,collected=collected)
    return previous


def daily_lab_ids(db,pid,day):
    return {f['id'] for v in db['visits'] if v['pid']==pid and v['date']==day
            for f in v.get('documents',[]) if f['category']=='Laboratory results'}


def confirm_lab_order(db,data):
    pid,day,ids=data.get('pid'),data.get('day'),data.get('ids')
    require(data.get('confirmed') is True and isinstance(ids,list) and len(ids)>1 and
            all(isinstance(k,str) for k in ids) and len(ids)==len(set(ids)) and
            set(ids)==daily_lab_ids(db,pid,day),'Confirm each report for this patient and date exactly once.')
    orders=db.setdefault('labOrders',{}).setdefault(pid,{})
    db['log'].append(dict(at=datetime.datetime.now().isoformat(),pid=pid,day=day,
                          previousLabOrder=orders.get(day,[]),labOrder=ids))
    previous=orders.get(day)
    orders[day]=ids
    return previous
