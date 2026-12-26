import datetime, base64, network, http.client
import threading
import examination, workspace_items, releases, prepare_handwriting
import access, medication_mail, client_reports
import backups, documents, outlook, sitrep
from register import import_medications, aliases, assign_patient_numbers, procedure_lists, edit_procedure_list
import os, sys, json, sqlite3, secrets, ctypes, time, subprocess
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from contextlib import closing
from register import empty, save, merge, parse, require, company_edit, company_names, company_key, appointment_change

SLS_GUIDE='After the visit, scan the visit documents and send them to the project manager. The project manager forwards them to the client.\n\nIf the patient needs a referral, prepare a medical report and send it to the client.'
ROOT=Path(__file__).resolve().parent
TOKEN=secrets.token_urlsafe(32)
ACTIVE=time.monotonic()
PRACTICE='--practice' in sys.argv

class Blob(ctypes.Structure):
    _fields_=[('size',ctypes.c_uint32),('data',ctypes.c_void_p)]

def crypt(data, protect):
    buf=ctypes.create_string_buffer(data)
    source=Blob(len(data),ctypes.addressof(buf))
    dest=Blob()
    dll=ctypes.windll.crypt32
    fn=dll.CryptProtectData if protect else dll.CryptUnprotectData
    if not fn(ctypes.byref(source),None,None,None,None,1,ctypes.byref(dest)):
        raise ctypes.WinError()
    try:
        return ctypes.string_at(dest.data,dest.size)
    finally:
        ctypes.windll.kernel32.LocalFree(ctypes.c_void_p(dest.data))

def calendar_update(path,visit_id,version,actor=None):
    require(not PRACTICE and path.name=='register.sqlite','Unavailable in practice.')
    # Serialize Outlook calls across windows without locking out clinical saves.
    with closing(sqlite3.connect(path.with_name('calendar-lock.sqlite'))) as guard, guard:
        guard.execute('BEGIN IMMEDIATE')
        with closing(sqlite3.connect(path)) as con, con:
            def read():
                row=con.execute('SELECT content FROM register WHERE id=1').fetchone()
                return json.loads(crypt(row[0],False))
            snapshot=read()
            require(version==str(snapshot['version']),'Refresh before syncing.')
            sent=next(v for v in snapshot['visits'] if v['id']==visit_id)
            if not sent.get('calendarPending'):
                return dict(ok=True)
            outlook.sync(snapshot,visit_id)
            con.execute('BEGIN IMMEDIATE')
            latest=read()
            current=next(v for v in latest['visits'] if v['id']==visit_id)
            current.update(calendarStore=sent['calendarStore'],calendarSaved=sent['calendarSaved'])
            current.pop('calendarPending',None)
            outlook.schedule(latest)
            if actor:
                access.record(con,crypt,actor,'Synced Outlook appointment',current['number'],patientName=latest['patients'][current['pid']]['name'])
            con.execute('UPDATE register SET content=? WHERE id=1',(crypt(json.dumps(latest).encode(),True),))
            return dict(ok=not current.get('calendarPending'))

def prepare_email(path,payload,version,remote=False,actor=None):
    require(not PRACTICE and path.name=='register.sqlite','Email is disabled in practice mode.')
    with closing(sqlite3.connect(path)) as con:
        con.execute('BEGIN IMMEDIATE')
        row=con.execute('SELECT content FROM register WHERE id=1').fetchone()
        db=json.loads(crypt(row[0],False))
        require(str(db['version'])==version,'Register changed. Reopen the register and review the latest information.')
        request=json.loads(payload)
        if 'client' in request:
            recipient,files,subject,body=client_reports.draft(db,request)
            if actor:
                access.record(con,crypt,actor,'Requested client report draft',client_reports.key(request)+' · '+recipient)
        elif 'sitrep' in request:
            subject,body=sitrep.message(db,request['sitrep'])
            recipient,files=sitrep.MANAGER,[]
            if actor:
                access.record(con,crypt,actor,'Requested SITREP draft','/'.join(request['sitrep'].split('-')[::-1]),patientName='')
        else:
            recipient,files=documents.mail_selection(con,db,request,crypt)
            name=' '.join(db['patients'][request['pid']]['name'].split())
            subject=f"Medical Records - {name} - {datetime.date.today():%d/%m/%Y}"
            body='Please review the attached documents in confidence.'
            if actor:
                target=db['patients'][request['pid']]['patientNumber']+' · '+str(len(files))+' documents'
                access.record(con,crypt,actor,'Requested medical records draft',target+' · '+recipient+' · '+', '.join(n for n,_ in files),patientName=name)
        con.commit()
    if remote:
        return dict(recipient=recipient,subject=subject,body=body,
                    files=[(name,base64.b64encode(data).decode('ascii')) for name,data in files])
    try:
        if 'client' in request or 'sitrep' in request:
            outlook.draft(recipient,files,subject,body)
        else:
            outlook.draft(recipient,files,subject)
    except Exception as exc:
        raise ValueError('Could not confirm the Outlook draft. Check classic Outlook and Drafts before retrying.') from exc
    return dict(ok=True)

def upgrade_company_alerts(con,db):
    """Recover staff additions from versions that only recorded them in the audit."""
    db['companyAlertsInitialized']=True
    if not db['visits'] or not con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='activity'").fetchone():
        return
    names=company_names(db)
    for (blob,) in con.execute('SELECT content FROM activity ORDER BY id DESC'):
        event=access.decode(blob,crypt)
        if event['action']!='Added company during visit':
            continue
        name=names.pop(company_key(event['target']),None)
        if name and event['role']=='Staff':
            db.setdefault('companyProfiles',{}).setdefault(name,{})['addedByStaff']=event['name']

def update(path, action, payload, version,remote=False,actor=None):
    if action=='email':
        return prepare_email(path,payload,version,remote,actor)
    if action=='calendar':
        return calendar_update(path,payload.decode('ascii'),version,actor)
    with closing(sqlite3.connect(path)) as con, con:
        con.execute('CREATE TABLE IF NOT EXISTS register(id INTEGER PRIMARY KEY, content BLOB)')
        con.execute('CREATE TABLE IF NOT EXISTS revision(id INTEGER PRIMARY KEY, version INTEGER)')
        live=not PRACTICE and path.name=='register.sqlite'
        if live:medication_mail.setup(con)
        if action=='revision':
            row=con.execute('SELECT version FROM revision WHERE id=1').fetchone()
            return dict(version=row[0] if row else -1,medMail=medication_mail.statuses(con) if live else {})
        con.execute('BEGIN IMMEDIATE')
        row=con.execute('SELECT content FROM register WHERE id=1').fetchone()
        db=json.loads(crypt(row[0],False)) if row else empty()
        if action=='work':
            result=workspace_items.handle(con,crypt,db,actor,payload,version)
            if not row and 'rev' in result:
                # Allow a backup before the first visit is completed.
                con.execute('INSERT INTO register VALUES(1,?)',(crypt(json.dumps(db).encode(),True),))
            return result
        if action=='medication-status':
            require(live and actor and str(db['version'])==version,'Reload the register before checking this email.')
            return medication_mail.resolve(con,crypt,db,actor,json.loads(payload))
        # Upgrade older encrypted registers inside the existing write transaction.
        upgraded=assign_patient_numbers(db)
        if not db.get('companyAlertsInitialized'):
            upgrade_company_alerts(con,db)
            upgraded=upgraded or bool(row and db['visits'])
        if action=='document':
            key=payload.decode('ascii')
            blob=documents.retrieve(con,db,key,crypt)
            if actor:
                v,d=next((v,d) for v in db['visits'] for d in v.get('documents',[]) if d['id']==key)
                access.record(con,crypt,actor,'Opened '+d['category'],db['patients'][v['pid']]['patientNumber']+' · '+v['number'],patientName=db['patients'][v['pid']]['name'])
            return blob
        details={}
        if action!='load':
            require(version==str(db['version']),'Another window saved changes. Reload before continuing.')
            if action=='client-word':
                data=json.loads(payload)
                content=client_reports.report(db,data)[2]
                if actor:access.record(con,crypt,actor,'Downloaded client report',client_reports.key(data))
                return content
            elif action=='client-report':
                data=json.loads(payload)
                target,changes=client_reports.save(db,data)
                if actor:access.record(con,crypt,actor,'Edited client report',target,**changes)
            elif action=='requirements':
                data=json.loads(payload)
                require(actor and isinstance(data,dict) and set(data)=={'company','text'},'Check the document requirements.')
                name=data['company']
                require(isinstance(name,str) and name and company_names(db).get(company_key(name))==name,'Select an existing company.')
                text=data['text']
                require(isinstance(text,str) and len(text)<=6000,'Use up to 6000 characters.')
                profile=db.setdefault('companyProfiles',{}).setdefault(name,{})
                before=profile.get('requirements',SLS_GUIDE if name.upper()=='SLS' else '')
                profile['requirements']=text.strip()
                access.record(con,crypt,actor,'Updated document requirements',name,
                              fields='Document requirements',changes=[access.change('Document requirements',before,text.strip())])
            elif action=='appointment':
                data=json.loads(payload)
                before,visit=appointment_change(db,data)
                changes=[]
                if visit['followDate']!=before['followDate']:
                    changes.append(access.change('Follow-up date',before['followDate'],visit['followDate']))
                if bool(before.get('missed'))!=bool(visit.get('missed')):
                    changes.append(access.change('Attendance','Did not attend' if before.get('missed') else 'Scheduled',
                                                 'Did not attend' if visit.get('missed') else 'Scheduled'))
                details=access.explanation(data,changes)
                if not PRACTICE and data['op']=='move':
                    outlook.schedule(db)
            elif action=='stock-count':
                require(actor and actor['role'] in ('Manager','Admin'),'Manager access required.')
                data=json.loads(payload)
                name=data.get('name','').strip()
                require(name and len(name)<=160 and name.isprintable(),'Enter medication, strength and unit.')
                def count(k):
                    n=data.get(k,'')
                    require(isinstance(n,str) and n.isdecimal() and len(n)<=9,'Enter whole numbers for counts.')
                    return int(n)
                stock=db.setdefault('stockCounts',[])
                previous=next((s for s in stock if s['name'].casefold()==name.casefold()),None)
                new=dict(name=name,quantity=count('quantity'),minimum=count('minimum'),date=datetime.date.today().isoformat())
                if previous:stock.remove(previous)
                stock.append(new)
                access.record(con,crypt,actor,'Recorded stock count',name,changes=[access.change(k,str(previous[k]) if previous else '',str(new[k])) for k in ('quantity','minimum')])
            elif action=='medication-list':
                require(actor and actor['role'] in ('Manager','Admin'),'Only managers and admins can import medication lists.')
                added=import_medications(db,json.loads(payload))
                require(added,'These medications and strengths are already listed.')
                access.record(con,crypt,actor,'Imported medications',str(len(added))+' new entries',
                              changes=[access.change('Medication','',access.medication_label(r)) for r in added])
            elif action=='procedure-list':
                require(actor and actor['role'] in ('Admin','Manager'),'Test and exam list changes are restricted.')
                group,op,name=edit_procedure_list(db,json.loads(payload))
                event='Added list option' if op=='add' else 'Removed list option'
                change=access.change(group,name if op=='remove' else '',name if op=='add' else '')
                access.record(con,crypt,actor,event,group+' · '+name,changes=[change])
            elif action=='company':
                require(actor and actor['role'] in ('Admin','Manager'),'Company changes are restricted.')
                data=json.loads(payload)
                old_profile=db.get('companyProfiles',{}).get(data.get('original'),{})
                name=company_edit(db,data)
                event={'create':'Added company','edit':'Edited company','delete':'Deleted company',
                       'archive':'Archived company','restore':'Restored company'}[data['op']]
                original=data.get('original')
                target=original+' → '+name if original and original!=name else name
                profile=db['companyProfiles'].get(name,{})
                changes=[]
                if data['op']=='edit':
                    for key,label in [('displayName','Company name'),('fullName','Full company name')]:
                        before=old_profile.get(key) or (original if key=='displayName' else '')
                        after=profile.get(key) or (name if key=='displayName' else '')
                        if before!=after:changes.append(access.change(label,before,after))
                access.record(con,crypt,actor,event,target,changes=changes)
            elif action in ('preview','import','masked','lists'):
                data=parse(payload,action=='lists')
                if action=='preview':
                    if actor:access.record(con,crypt,actor,'Previewed workbook')
                    return dict(count=len(data['visits']),follow=sum(x['follow'] for x in data['visits']),
                                review=sum(x['review'] for x in data['visits']))
                if action=='lists':
                    db['lists']=data['lists']
                else:
                    require(not db['visits'],'Full import requires an empty register.')
                    data['version']=db['version']
                    data['sitreps']=db.get('sitreps',{})
                    data['temperatures']=db.get('temperatures',{})
                    for key in ('companies','companyProfiles','procedureLists'):
                        if key in db:data[key]=db[key]
                    db=aliases(data) if action=='masked' else data
            elif action=='lab-order':
                data=json.loads(payload)
                previous=documents.confirm_lab_order(db,data)
                if previous:
                    names={d['id']:d.get('filename',d['id']) for v in db['visits'] if v['pid']==data['pid']
                           for d in v.get('documents',[])}
                    def order(ids):
                        return '\n'.join(f'{i}. {names.get(key,key)}' for i,key in enumerate(ids,1))
                    details=access.explanation(data,[access.change('Lab report order',order(previous),order(data['ids']))])
            elif action=='record-allergies':
                data=json.loads(payload)
                person=db['patients'].get(data.get('pid'))
                require(actor and person,'Reopen the patient record.')
                require(not (person.get('allergies') or '').strip(),'Allergies already recorded. Reopen the patient file.')
                value=data.get('allergies')
                require(isinstance(value,str) and 0<len(value.strip())<=2000,'Enter the allergy status in up to 2000 characters.')
                value=value.strip()
                details=access.explanation(data,[access.change('Allergies',person.get('allergies') or '',value)])
                person['allergies']=value
                access.record(con,crypt,actor,'Recorded allergies',person['patientNumber'],patientName=person['name'],**details)
            elif action=='confirm-exam':
                details=examination.confirm(db,json.loads(payload),actor)
            elif action=='confirm-labs':
                data=json.loads(payload)
                previous=documents.confirm_labs(db,data)
                v=next(v for v in db['visits'] if v['id']==data['visit'])
                doc=next(d for d in v['documents'] if d['id']==data['document'])
                doc['labs']['reviewer']=actor['name'] if actor else ''
                if previous is not None:
                    changes=access.lab_changes(previous['rows'],data['rows'])
                    if previous.get('collected','')!=doc['labs']['collected']:
                        changes.append(access.change('Collection time',previous.get('collected',''),doc['labs']['collected']))
                    details=access.explanation(data,changes)
            elif action in ('sent-record','revision-link'):
                require(actor,'Sign in first.')
                data=json.loads(payload)
                v=next((v for v in db['visits'] if v['id']==data.get('visit')),None)
                require(v,'Check visit.')
                doc=next((d for d in v.get('documents',[]) if d['id']==data.get('document')),None)
                require(doc,'Check document.')
                person=db['patients'][v['pid']]
                target=person['patientNumber']+' · '+v['number']+' · '+doc['filename']
                if action=='sent-record':
                    recipient=data.get('recipient','').strip().lower()
                    import re
                    require(len(recipient)<=254 and re.fullmatch(r'[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+',recipient),'Check recipient.')
                    require(isinstance(data.get('sent'),str) and re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}',data['sent']),'Check send date and time.')
                    sent=datetime.datetime.fromisoformat(data['sent'])
                    require(sent<=datetime.datetime.now() and len(data['sent'])==16,'Check send date and time.')
                    doc.setdefault('sent',[]).append(dict(recipient=recipient,at=data['sent'],by=actor['name']))
                    access.record(con,crypt,actor,'Staff confirmed document sent',target+' · '+recipient+' · '+data['sent'],patientName=person['name'])
                else:
                    prior=next((d for d in v['documents'] if d['id']==data.get('prior')),None)
                    require(prior and prior['category']==doc['category'] and v['documents'].index(prior)<v['documents'].index(doc)
                            and not doc.get('prior') and not any(d.get('prior')==prior['id'] for d in v['documents']),'Choose an earlier version in this visit and category.')
                    changes=access.explanation(data,[access.change('Document version',prior['filename'],doc['filename'])])
                    doc['prior']=prior['id']
                    access.record(con,crypt,actor,'Linked document revision',target,patientName=person['name'],**changes)
            elif action=='temperatures':
                data=json.loads(payload)
                sitrep.save_readings(db,data['day'],data['readings'])
            elif action=='remove-document':
                require(actor,'Sign in before removing a document.')
                data=json.loads(payload)
                visit,doc=documents.detach(db,data)
                db.get('reviewStats',{}).pop(doc['id'],None)
                changes=[access.change('Document',doc['filename'],'Removed from visit',doc['category'])]
                if doc.get('labs'):
                    changes.append(access.change('Reviewed lab results',str(len(doc['labs']['rows']))+' rows','Removed with document'))
                details=access.explanation(data,changes)
                details.update(documentId=doc['id'],visitId=visit['id'],uploadedAt=doc['created'])
            elif action=='attach':
                documents.attach(con,db,payload,crypt)
            elif action in ('save','save-files','merge'):
                data,files=documents.unpack_visit(payload) if action=='save-files' else (json.loads(payload),[])
                if action=='merge':
                    def file_label(key):
                        person=db['patients'][data[key]]
                        return person['name']+' · '+person['patientNumber']
                    details=access.explanation(data,[access.change('Linked patient files',file_label('source'),file_label('target'),'Visit ownership')])
                    before_alert=db['patients'][data['target']].get('allergies','')
                    before=dict(db['patients'][data['target']])
                    merge(db,data)
                    for key,label in workspace_items.CONTACTS.items():
                        current=db['patients'][data['target']].get(key,'')
                        if current!=before.get(key,''):
                            details['changes'].append(access.change(label,before.get(key,''),current))
                            details['fields']+=', '+label
                    after_alert=db['patients'][data['target']].get('allergies','')
                    if before_alert!=after_alert:
                        details['changes'].append(access.change('Allergies',before_alert,after_alert))
                        details['fields']+=', Allergies'
                else:
                    workspace_items.consume(con,crypt,data,db,actor)
                    previous=db['patients'].get(data.get('pid'))
                    existing_companies=company_names(db)
                    old,visit=save(db,data)
                    if actor and company_key(visit['company']) not in existing_companies:
                        if actor['role']=='Staff':
                            db.setdefault('companyProfiles',{}).setdefault(visit['company'],{})['addedByStaff']=actor['name']
                        access.record(con,crypt,actor,'Added company during visit',visit['company'])
                    details=access.visit_edit(data,previous,db['patients'][visit['pid']],old,visit,files)
                if files:
                    visit_id=data.get('id') or db['visits'][-1]['id']
                    for category,content,ext in files:
                        documents.store(con,db,visit_id,category,bytes(content),crypt,ext)
                if not PRACTICE:
                    outlook.schedule(db)
                    if live and actor and action!='merge':
                        medication_mail.schedule(con,crypt,db,actor,visit,old,previous,details)
            else:
                raise ValueError('Unknown action')
        if actor:
            if action=='load':
                access.record(con,crypt,actor,'Loaded register')
            else:
                access.log_change(con,crypt,actor,action,payload,db,details)
        renamed=documents.name_documents(db)
        reports_changed=sitrep.refresh(db)
        if action!='load' or upgraded or renamed or reports_changed:
            db['version']+=1
            con.execute('INSERT OR REPLACE INTO register VALUES(1,?)',(crypt(json.dumps(db).encode(),True),))
        con.execute('INSERT OR REPLACE INTO revision VALUES(1,?)',(db['version'],))
        db['medMail']=medication_mail.statuses(con) if live else {}
        db['practice']=PRACTICE
        db['changes']=len(db.pop('log'))
        # Filter only the response, after the full register has been persisted.
        db['procedureLists']=procedure_lists(db)
        db['slsGuide']=SLS_GUIDE
        if not actor or actor['role'] not in ('Manager','Admin'):
            db.pop('reviewStats',None)
        if actor and actor['role']=='Staff':
            db['companyProfiles']={name:{k:v for k,v in profile.items() if k in ('archived','requirements','displayName','fullName')}
                                   for name,profile in db.get('companyProfiles',{}).items()}
        return db

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass
    def reply(self,code,content,mime='application/json'):
        self.send_response(code)
        self.send_header('Content-Type',mime if mime=='application/wasm' else mime+'; charset=utf-8')
        self.send_header('Cache-Control','no-store')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Security-Policy',"default-src 'none'; img-src blob:; frame-src blob:; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'")
        self.end_headers()
        self.wfile.write(content)
    def do_GET(self):
        if getattr(self.server,'lan',False):return self.reply(403,b'{}')
        files={'/':('index.html','text/html'),'/app.js':('app.js','text/javascript'),'/style.css':('style.css','text/css')}
        files['/client_reports.js']=('client_reports.js','text/javascript')
        files['/staff.js']=('staff.js','text/javascript')
        files['/medications.js']=('medications.js','text/javascript')
        files['/work.js']=('work.js','text/javascript')
        files['/clinic.js']=('clinic.js','text/javascript')
        files['/ocr/pdf-lib.min.js']=('ocr/pdf-lib.min.js','text/javascript')
        files['/examination.js']=('examination.js','text/javascript')
        files['/handwriting.js']=('handwriting.js','text/javascript')
        for name in prepare_handwriting.FILES:
            if (ROOT/'ocr'/name).is_file():
                mime='text/javascript' if name.endswith('.mjs') else 'application/wasm' if name.endswith('.wasm') else 'application/octet-stream'
                files['/ocr/'+name]=('ocr/'+name,mime)
        files['/labs.js']=('labs.js','text/javascript')
        for asset in ('tesseract.min.js','worker.min.js','tesseract-core-lstm.wasm.js','xlsx.mjs','browser.js','libheif-bundle.mjs','pdf.min.mjs','pdf.worker.min.mjs','eng.traineddata.gz'):
            if (ROOT/'ocr'/asset).is_file():
                files['/ocr/'+asset]=('ocr/'+asset,'application/octet-stream' if asset.endswith('.gz') else 'text/javascript')
        if self.path not in files:
            return self.reply(404,b'')
        file,mime=files[self.path]
        self.reply(200,(ROOT/file).read_bytes(),mime)
    def do_POST(self):
        global ACTIVE
        remote=getattr(self.server,'lan',False)
        manager=getattr(self.server,'manager',None)
        if remote:
            # Host.process_request_thread verifies the paired manager certificate and IP first.
            if self.headers.get('X-MSS-Client')!='manager-v1' or self.headers.get('Origin'):
                return self.reply(403,b'{}')
            if self.headers.get('X-MSS-Version')!=releases.VERSION:
                return self.reply(409,b'{"error":"Clinic and manager versions must match."}')
        elif self.headers.get('Origin')!=self.server.origin or not secrets.compare_digest(self.headers.get('X-Session',''),TOKEN):
            return self.reply(403,b'{}')
        try:
            size=int(self.headers.get('Content-Length',0))
            maximum={'/work':86000000,'/attach':documents.BATCH_LIMIT+1000000,'/save-files':documents.BATCH_LIMIT+1000000}
            require(0<=size<=maximum.get(self.path,10000000),'File exceeds size limit.')
            ACTIVE=time.monotonic()
            version=self.headers.get('X-Version')
            session=self.headers.get('X-Staff','')
            payload=self.rfile.read(size)
            require(len(payload)==size,'Incomplete request.')
            if self.path=='/build' and not remote:
                return self.reply(200,json.dumps(releases.status(ROOT)).encode())
            if manager:
                try:
                    code,data=manager.request(self.path,payload,version,session)
                except (OSError,http.client.HTTPException):
                    return self.reply(503,b'{"error":"Clinic connection lost. Check the register before retrying any save."}')
                if code==200 and self.path=='/email':
                    try:
                        network.draft_locally(data)
                    except Exception:
                        return self.reply(400,b'{"error":"Check classic Outlook and Drafts on this PC before retrying."}')
                    data=b'{"ok":true}'
                return self.reply(code,data,'application/octet-stream' if self.path in ('/document','/client-word') else 'application/json')
            if self.path=='/ping':
                return self.reply(200,b'{}')
            if self.path=='/compatibility':
                return self.reply(200,json.dumps(dict(version=releases.VERSION)).encode())
            mode='Manager' if remote else self.server.mode
            action=self.path[1:]
            actor,response=self.server.gate.check(self.server.path,crypt,mode,action,session,payload)
            if response is not None:
                return self.reply(200,json.dumps(response).encode())
            if self.path in ('/backup-status','/backup-now','/backup-select'):
                action={'/backup-status':'status','/backup-now':'manual','/backup-select':'select'}[self.path]
                selection=payload.decode() if action=='select' else None
                result=backups.backup(self.server.path, action, selection)
                if action!='status':
                    with closing(sqlite3.connect(self.server.path)) as con,con:
                        access.record(con,crypt,actor,'Backup '+action,'Failed' if result.get('error') else 'Completed')
                return self.reply(200,json.dumps(result).encode())
            if PRACTICE and self.path in ('/preview','/import','/masked'):
                return self.reply(400,b'{"error":"Use the main register for import."}')
            result=update(self.server.path,action,payload,version,remote,actor)
            if isinstance(result,dict) and 'patients' in result:
                result['mode']='Manager' if remote else self.server.mode
        except access.SessionExpired:
            return self.reply(401,b'{"error":"Please enter your PIN again."}')
        except access.Denied as e:
            return self.reply(403,json.dumps(dict(error=str(e))).encode())
        except Exception as e:
            msg=str(e) if type(e)==ValueError and self.path in ('/medication-list','/record-allergies','/confirm-exam','/work','/stock-count','/sent-record','/revision-link','/client-word','/client-report','/appointment','/requirements','/procedure-list','/company','/medication-status','/save','/save-files','/merge','/import','/masked','/lists','/preview','/attach','/remove-document','/document','/email','/temperatures','/confirm-labs','/lab-order') else 'Operation failed. Check the register format, Windows account and storage.'
            return self.reply(400,json.dumps(dict(error=msg)).encode())
        if isinstance(result,bytes):
            return self.reply(200,result,'application/octet-stream')
        self.reply(200,json.dumps(result).encode())

def server(path):
    s=ThreadingHTTPServer(('127.0.0.1',0),Handler)
    s.origin='http://127.0.0.1:'+str(s.server_port)
    s.path=path
    s.timeout=2
    s.mode='Standalone'
    s.gate=access.Gate()
    return s

def run():
    folder=Path(os.environ['LOCALAPPDATA'])/'MSS Patient Register'
    folder.mkdir(exist_ok=True)
    if '--pair' in sys.argv:
        role=sys.argv[sys.argv.index('--pair')+1]
        if role not in ('clinic','manager'):raise ValueError('Choose clinic or manager.')
        network.setup(folder/role,role,crypt)
        return
    if '--backup' in sys.argv:
        status=backups.backup(folder/'register.sqlite')
        sys.exit(1 if status.get('error') else 0)
    edge=next((Path(os.environ[k])/'Microsoft/Edge/Application/msedge.exe' for k in ('ProgramFiles(x86)','ProgramFiles','LOCALAPPDATA') if k in os.environ and (Path(os.environ[k])/'Microsoft/Edge/Application/msedge.exe').exists()),None)
    if not edge:
        raise RuntimeError('Install Microsoft Edge to open the register.')
    from contextlib import ExitStack
    host='--host' in sys.argv
    manager='--manager' in sys.argv
    if sum((host,manager,PRACTICE))>1:raise ValueError('Choose one operating mode.')
    with ExitStack() as stack:
        s=stack.enter_context(server(folder/('practice.sqlite' if PRACTICE else 'register.sqlite')))
        if host:
            config=network.settings(folder/'clinic','clinic',crypt)
            update(s.path,'load',b'',None)
            lan=stack.enter_context(network.Host(s.path,Handler,config))
            threading.Thread(target=lan.serve_forever,daemon=True).start()
            stack.callback(lan.shutdown)
            s.mode='Clinic host'
            print('Network mode active on',config[0],'for the paired manager PC at',config[1])
            print('Minimise this window to keep sharing. Close it to stop sharing.')
        if manager:
            s.manager=network.Manager(network.settings(folder/'manager','manager',crypt))
            code,info=s.manager.request('/compatibility',b'',None)
            if code!=200 or json.loads(info).get('version')!=releases.VERSION:
                raise ValueError('Clinic and manager builds must match. Check both versions and install the same approved package.')
            print('Connected to clinic. Close this console to end manager access.')
        if not PRACTICE and not manager:
            threading.Thread(target=medication_mail.monitor,args=(s.path,crypt),daemon=True).start()
            threading.Thread(target=backups.monitor,args=(s.path,),daemon=True).start()
        subprocess.Popen([str(edge),'--app='+s.origin+'/#'+TOKEN,'--no-first-run','--disable-sync','--disable-extensions','--user-data-dir='+str(folder/'Browser')])
        while host or time.monotonic()-ACTIVE<1200:
            s.handle_request()

if __name__=='__main__':
    try:
        run()
    except Exception as e:
        ctypes.windll.user32.MessageBoxW(None,str(e),'MSS startup error',16)
        sys.exit(1)
