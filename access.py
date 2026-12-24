"""Shared Windows register identities. Only the clinic host reads credentials and audit records."""
from contextlib import closing
from datetime import datetime
from register import fields, capitalise_words
import examination
from workspace_items import CONTACTS
import hashlib
import json
import re
import secrets
import sqlite3
import threading
import time

PRIVILEGED={'procedure-list','company','import','masked','lists','preview','backup-status','backup-now','backup-select','merge'}
VIEWS={'Viewed vital signs history','Opened examination review','Viewed patient timeline','Generated visit document','Viewed quality control','Viewed client report','Requested client report print','Opened patient','Opened visit editor','Searched register','Viewed companies','Viewed user manual','Viewed calendar',
       'Viewed statistics','Viewed monthly comparison','Viewed SITREP','Viewed SITREP archive',
       'Viewed daily register','Viewed incomplete files','Opened register','Viewed visit details','Exported patient PDF','Searched patient documents','Downloaded document','Requested document print'}
ACCOUNT_ACTIONS={'accounts','account','audit','view','logout','change-pin'}
AUDIT_ROLES={'Manager','Admin'}

class SessionExpired(Exception):
    pass

class Denied(Exception):
    pass

def require(ok,message):
    if not ok:
        raise Denied(message)

def encode(obj,crypt):
    return crypt(json.dumps(obj).encode(),True)

def decode(data,crypt):
    return json.loads(crypt(data,False))

def record(con,crypt,actor,action,target='',**details):
    entry=dict(at=datetime.now().isoformat(timespec='seconds'),**actor,action=action,target=target,**details)
    for op in ('UPDATE','DELETE'):
        con.execute(f"""CREATE TRIGGER IF NOT EXISTS immutable_activity_{op}
                    BEFORE {op} ON activity BEGIN SELECT RAISE(ABORT,'Audit records are append-only'); END""")
    con.execute('INSERT INTO activity(content) VALUES(?)',(encode(entry,crypt),))

def digest(pin,state):
    require(isinstance(pin,str) and re.fullmatch('[0-9]{4}',pin),'Enter four digits.')
    return hashlib.pbkdf2_hmac('sha256',pin.encode(),bytes.fromhex(state['salt']),600000).hex()

def set_pin(state,user,pin):
    key=digest(pin,state)
    require(not any(secrets.compare_digest(key,u['key']) for u in state['users'] if 'key' in u),
            'Choose a different PIN.')
    user.update(key=key,revision=secrets.token_hex(16))

def new_user(state,data,role):
    name=capitalise_words(' '.join(data.get('name','').split()))
    require(0<len(name)<=60 and name.isprintable(),'Enter a display name up to 60 characters.')
    require(not any(u['name'].casefold()==name.casefold() for u in state['users']),'Choose a unique display name.')
    user=dict(id=secrets.token_hex(16),name=name,role=role,active=True)
    set_pin(state,user,data.get('pin'))
    state['users'].append(user)
    return user

def public(user):
    return {k:user[k] for k in ('id','name','role','active')}

def write_state(con,state,crypt):
    con.execute('INSERT OR REPLACE INTO identities VALUES(1,?)',(encode(state,crypt),))

def verify(con,state,crypt,mode,pin,expected=None):
    require(time.time()>=state['wait'],'Too many attempts. Wait before trying again.')
    key=digest(pin,state)
    user=next((u for u in state['users'] if u['active'] and secrets.compare_digest(key,u['key'])),None)
    if not user or (expected and expected!=user):
        now=time.time()
        if now-state.get('lastMiss',0)>900:
            state['fails']=0
        state['lastMiss']=now
        state['fails']+=1
        if state['fails']>=5:
            state['wait']=time.time()+min(900,60*2**min(4,state['fails']-5))
        write_state(con,state,crypt)
        record(con,crypt,dict(name='Unknown',role='',desk=mode),'Failed PIN')
        con.commit()
        raise Denied('PIN not recognised.' if state['fails']<5 else 'Too many attempts. Wait at least one minute.')
    # A known staff PIN must not clear the guess limit for other accounts.
    if state['wait'] or time.time()-state.get('lastMiss',0)>900:
        state.update(fails=0,wait=0)
        write_state(con,state,crypt)
    return user

class Gate:
    def __init__(self):
        self.sessions={}
        self.lock=threading.Lock()

    def check(self,path,crypt,mode,action,session,payload):
        with self.lock,closing(sqlite3.connect(path,timeout=15)) as con,con:
            con.execute('CREATE TABLE IF NOT EXISTS identities(id INTEGER PRIMARY KEY,content BLOB NOT NULL)')
            con.execute('CREATE TABLE IF NOT EXISTS activity(id INTEGER PRIMARY KEY,content BLOB NOT NULL)')
            if action in ACCOUNT_ACTIONS|{'bootstrap','login'}:
                con.execute('BEGIN IMMEDIATE')
            saved=con.execute('SELECT content FROM identities WHERE id=1').fetchone()
            if action=='access':
                return None,dict(setup=not saved,local=mode!='Manager')
            state=decode(saved[0],crypt) if saved else None
            if action=='bootstrap':
                require(not state and mode!='Manager','Initial setup is only available on the clinic PC.')
                state=dict(users=[],salt=secrets.token_hex(32),fails=0,wait=0)
                user=new_user(state,json.loads(payload),'Admin')
                write_state(con,state,crypt)
                record(con,crypt,dict(name=user['name'],role=user['role'],desk=mode),'Created administrator')
            elif action=='login':
                require(state,'Complete setup on the clinic PC first.')
                user=verify(con,state,crypt,mode,json.loads(payload).get('pin'))
            else:
                identity=self.sessions.get(session)
                user=next((u for u in state['users'] if u['active'] and identity==(u['id'],u['revision'],mode)),None) if state else None
                if not user:
                    self.sessions.pop(session,None)
                    raise SessionExpired('Enter your PIN to continue.')
            actor=dict(name=user['name'],role=user['role'],desk=mode)
            if action in ('bootstrap','login'):
                sid=secrets.token_urlsafe(32)
                record(con,crypt,actor,'Signed in')
                self.sessions[sid]=(user['id'],user['revision'],mode)
                return None,dict(user=public(user),session=sid,audit=user['role'] in AUDIT_ROLES)
            if action=='logout':
                self.sessions.pop(session,None)
                record(con,crypt,actor,'Signed out')
                return None,dict(ok=True)
            role=user['role']
            if ((action in PRIVILEGED and role=='Staff') or
                (action in ('accounts','account') and role=='Staff') or
                (action=='audit' and role not in AUDIT_ROLES)):
                record(con,crypt,actor,'Access denied',action)
                con.commit()
                raise Denied('This feature is restricted.')
            if action=='accounts':
                record(con,crypt,actor,'Viewed staff accounts')
                return None,dict(users=[public(u) for u in state['users'] if role=='Admin' or u['role']=='Staff'])
            if action=='account':
                data=json.loads(payload)
                op=data.get('op')
                if op=='create':
                    require(data.get('role') in ('Staff','Manager'),'Choose Staff or Manager.')
                    require(role=='Admin' or data['role']=='Staff','Only the administrator can create managers.')
                    target=new_user(state,data,data['role'])
                else:
                    target=next((u for u in state['users'] if u['id']==data.get('id')),None)
                    require(target and target['role']!='Admin','Select a staff member or manager.')
                    require(role=='Admin' or target['role']=='Staff','Managers can only manage staff accounts.')
                    if op=='disable':
                        target.update(active=False,revision=secrets.token_hex(16))
                    elif op=='reset':
                        set_pin(state,target,data.get('pin'))
                        target['active']=True
                    else:
                        raise Denied('Unknown account action.')
                write_state(con,state,crypt)
                record(con,crypt,actor,{'create':'Created account','reset':'Reset PIN and enabled account','disable':'Disabled account'}[op],target['name'])
                return None,dict(ok=True)
            if action=='change-pin':
                data=json.loads(payload)
                verify(con,state,crypt,mode,data.get('current'),user)
                set_pin(state,user,data.get('pin'))
                write_state(con,state,crypt)
                self.sessions[session]=(user['id'],user['revision'],mode)
                record(con,crypt,actor,'Changed own PIN')
                return None,dict(ok=True)
            if action=='audit':
                query=json.loads(payload)
                before=int(query.get('before') or 2**62)
                term=query.get('term','').casefold().strip()
                rows=[]
                names=None
                for i,blob in con.execute('SELECT id,content FROM activity WHERE id<? ORDER BY id DESC',(before,)):
                    entry=decode(blob,crypt)
                    # Legacy activity can identify a file, but cannot prove its name at that time.
                    number=entry['target'].split(' · ')[0]
                    if 'patientName' not in entry and re.fullmatch(r'PAT-\d+',number):
                        if names is None:names=patient_names(con,crypt)
                        if number in names:entry['currentName']=names[number]
                    if not term or term in search_text(entry):
                        rows.append(dict(entry,id=i))
                        if len(rows)>50:break
                if not query.get('before'):record(con,crypt,actor,'Viewed audit')
                return None,dict(rows=rows[:50],more=len(rows)>50)
            if action=='view':
                data=json.loads(payload)
                require(data.get('event') in VIEWS,'Unknown view.')
                target=str(data.get('target',''))[:100]
                person=patient_names(con,crypt).get(target,'') if target.startswith('PAT-') else ''
                record(con,crypt,actor,data['event'],target,patientName=person)
                return None,dict(ok=True)
            return actor,None


def search_text(entry):
    values=[v for v in entry.values() if isinstance(v,str)]
    for item in entry.get('changes',[]):
        values.extend(item.values())
        if item['field'] in ('Visit date','Date of birth','Age recorded on','Follow-up date'):
            values.extend('/'.join(item[k].split('-')[::-1]) for k in ('before','after'))
    return ' '.join(values).casefold()

def patient_names(con,crypt):
    row=con.execute('SELECT content FROM register WHERE id=1').fetchone()
    if not row:return {}
    return {p['patientNumber']:p['name'] for p in decode(row[0],crypt)['patients'].values() if 'patientNumber' in p}

# Keep original values in the encrypted activity table, separate from the clinical API.
FIELD_NAMES={**CONTACTS,**examination.LABELS,
    'allergies':'Allergies','sickDays':'Sick leave days','labPending':'Laboratory results pending',
    'firstName': 'First name',
    'lastName': 'Last name',
    'country': 'Country',
    'company': 'Company',
    'employee': 'Company number',
    'date': 'Visit date',
    'arrival': 'Time in',
    'discharge': 'Time discharged',
    'kind': 'Visit type',
    'priority': 'Priority',
    'complaint': 'Chief complaint',
    'diagnosis': 'Differential diagnosis',
    'treatmentChoices': 'Treatment selections',
    'treatment': 'Treatment, medications & advice',
    'consultant': 'Consultant',
    'nurse': 'RN / ALS / ILS',
    'lab': 'Laboratory tests',
    'imaging': 'Radiology exams',
    'admission': 'Admission',
    'surgery': 'Surgery',
    'medevac': 'Medevac',
    'stock': 'Stock captured',
    'comments': 'Additional comments',
    'dob': 'Date of birth',
    'reportedAge': 'Reported age',
    'ageRecordedOn': 'Age recorded on',
    'gender': 'Gender',
    'email': 'Email address',
    'phone': 'Phone number',
    'followDate': 'Follow-up date',
}

def change(field,before,after,context=''):
    return dict(field=field,before=before,after=after,context=context)

def lab_changes(old,new):
    changes=[]
    for index in range(max(len(old),len(new))):
        a=old[index] if index<len(old) else {}
        b=new[index] if index<len(new) else {}
        context=f"Row {index+1} · {a.get('test') or b.get('test')}"
        for key,label in [('test','Lab test'),('value','Lab result'),('unit','Lab unit'),('range','Lab reference range')]:
            if a.get(key,'')!=b.get(key,''):
                changes.append(change(label,a.get(key,''),b.get(key,''),context))
    return changes

def explanation(data,changed):
    reason=data.get('editReason')
    if not isinstance(reason,str) or len(reason)>500 or not any(c.isalnum() for c in reason):
        raise ValueError('Explain why you are editing this record (up to 500 characters).')
    labels=dict.fromkeys(item['field'] for item in changed)
    return dict(reason=' '.join(reason.split()),fields=', '.join(labels) or 'No field values changed',changes=changed)

def medication_label(row):
    return row['name']+' · '+(row.get('strength') or 'Strength not recorded')

def medication_text(rows):
    lines=[]
    for r in rows:
        amounts=[key.title()+': '+r[key]+' '+r['unit'] for key in ('used','prescribed') if r[key]]
        lines.append(medication_label(r)+' — '+' · '.join(amounts))
    return '\n'.join(lines)

def visit_edit(data,previous,patient,old,new,attached):
    changed=[]
    if previous:
        if 'firstName' not in previous:
            parts=previous['name'].split()
            previous=dict(previous,firstName=parts[0] if parts else '',lastName=' '.join(parts[1:]))
        for key in ('firstName','lastName','dob','reportedAge','ageRecordedOn','gender','country','email','phone','allergies',*CONTACTS):
            if (previous.get(key) or '')!=(patient.get(key) or ''):
                changed.append(change(FIELD_NAMES[key],previous.get(key) or '',patient.get(key) or ''))
        if previous['name']!=patient['name'] and not any(x['field'] in ('First name','Last name') for x in changed):
            changed.append(change('Patient name',previous['name'],patient['name']))
    if data.get('id'):
        for key in (*fields,*examination.LABELS,'treatmentChoices','followDate','sickDays','labPending'):
            if (old.get(key) or '')!=(new.get(key) or ''):
                if key=='followDate' and bool(old.get(key))!=bool(new.get(key)):
                    changed.append(change('Follow-up required','Yes' if old.get(key) else 'No','Yes' if new.get(key) else 'No'))
                changed.append(change(FIELD_NAMES[key],old.get(key) or '',new.get(key) or ''))
        if old.get('medications',[])!=new.get('medications',[]):
            changed.append(change('Medications',medication_text(old.get('medications',[])),
                                  medication_text(new.get('medications',[]))))
        if attached:
            changed.append(change('Documents',str(len(old.get('documents',[]))),str(len(old.get('documents',[]))+len(attached)),'File count'))
    return explanation(data,changed) if changed or data.get('id') else {}

def log_change(con,crypt,actor,action,payload,db,details):
    target=''
    event={'confirm-exam':'Reviewed examination notes','import':'Imported register','masked':'Imported aliases','lists':'Imported lists',
           'lab-order':'Confirmed lab order','confirm-labs':'Saved reviewed lab results',
           'temperatures':'Saved temperatures','merge':'Linked patient files'}.get(action)
    def reference(v):
        details['patientName']=db['patients'][v['pid']]['name']
        return db['patients'][v['pid']]['patientNumber']+' · '+v['number']+' · '+'/'.join(v['date'].split('-')[::-1])
    if action in ('save','save-files'):
        if action=='save-files':
            meta=json.loads(payload.partition(b'\n')[0])
            data=meta['visit']
        else:
            data=json.loads(payload)
        v=next(v for v in db['visits'] if v['id']==data['id']) if data.get('id') else db['visits'][-1]
        if not data.get('id') and v.get('appointmentId'):
            booked=next(x for x in db['visits'] if x['id']==v['appointmentId'])
            record(con,crypt,actor,'Follow-up attended',reference(booked)+' · Due '+ '/'.join(booked['followDate'].split('-')[::-1]),
                   patientName=db['patients'][v['pid']]['name'],changes=[change('Attendance','Scheduled','Attended')])
        event='Edited visit' if data.get('id') else 'Recorded follow-up' if v['follow'] else 'Registered patient' if not data.get('pid') else 'Recorded visit'
        target=reference(v)
        if action=='save-files':
            target+=' · Attached '+', '.join(x['category'] for x in meta['files'])
    elif action=='appointment':
        data=json.loads(payload)
        visit=next(x for x in db['visits'] if x['id']==data['id'])
        event={'move':'Rescheduled follow-up','miss':'Did not attend','reopen':'Reopened follow-up'}[data['op']]
        target=reference(visit)+' · Due '+'/'.join(visit['followDate'].split('-')[::-1])
    elif action=='remove-document':
        event='Removed document'
        target=reference(next(v for v in db['visits'] if v['id']==details['visitId']))
    elif action=='attach':
        header=payload.partition(b'\n')[0]
        if header.startswith(b'{'):
            meta=json.loads(header)
            vid=meta['visit']['id']
            category=', '.join(f['category'] for f in meta['files'])
        else:
            vid,category=header.decode().split('|')
        event='Attached '+category
        target=reference(next(v for v in db['visits'] if v['id']==vid))
    elif action in ('confirm-exam','confirm-labs','merge','lab-order','temperatures'):
        data=json.loads(payload)
        if action in ('confirm-labs','confirm-exam'):
            visit=next(v for v in db['visits'] if v['id']==data['visit'])
            report=next(d for d in visit['documents'] if d['id']==data['document'])
            target=reference(visit)+' · '+report['filename']
        elif action=='merge':
            details['patientName']=db['patients'][data['target']]['name']
            target=db['patients'][data['target']]['patientNumber']
        else:
            if action=='lab-order':details['patientName']=db['patients'][data['pid']]['name']
            target=(db['patients'][data['pid']]['patientNumber']+' · ' if 'pid' in data else '')+'/'.join(data['day'].split('-')[::-1])
    if event:
        record(con,crypt,actor,event,target,**details)
