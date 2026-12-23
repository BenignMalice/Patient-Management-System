"""Durable clinic-side outbox for completed visits. Never accept client mail content."""
from contextlib import closing
import datetime
import sqlite3
import time
import access
import outlook
from register import require
from sitrep import MANAGER


def complete(person, visit):
    """Match the incomplete-record rules in missingDetails in app.js."""
    def filled(record, key):
        return bool(str(record.get(key) or '').strip())
    return (all(filled(person,k) for k in ('name','dob','gender','country'))
            and all(filled(visit,k) for k in ('company','date','arrival','discharge','kind',
                                             'priority','complaint','diagnosis'))
            and (visit['company'].strip().upper()!='SLS' or filled(visit,'employee'))
            and (filled(visit,'consultant') or filled(visit,'nurse'))
            and (filled(visit,'treatment') or filled(visit,'treatmentChoices')))


def message(person,visit):
    date=datetime.date.fromisoformat(visit['date']).strftime('%d/%m/%Y')
    name=' '.join(person['name'].split())
    subject=f"Medication summary - {name} - {person['patientNumber']} - {date}"
    lines=['Patient: '+name,'Patient number: '+person['patientNumber'],
           'MSS number: '+visit['number'],'Visit date: '+date,'','Medications used or prescribed']
    for index,item in enumerate(visit['medications'],1):
        lines.append(f"{index}. {item['name']}")
        for key in ('used','prescribed'):
            if item[key]:
                lines.append(f"   {key.title()}: {item[key]} {item['unit']}")
    return dict(recipient=MANAGER,subject=subject,body='\r\n'.join(lines))


def setup(con):
    con.execute('''CREATE TABLE IF NOT EXISTS medication_mail(
        visit TEXT PRIMARY KEY, state TEXT NOT NULL, updated REAL NOT NULL, origin BLOB NOT NULL)''')
    con.execute('CREATE INDEX IF NOT EXISTS mail_state ON medication_mail(state,updated)')


def statuses(con):
    return dict(con.execute('SELECT visit,state FROM medication_mail'))


def log(con,crypt,actor,event,p,v):
    access.record(con,crypt,actor,event,p['patientNumber']+' · '+v['number']+' · '+MANAGER,patientName=p['name'])


def schedule(con,crypt,db,actor,visit,old,previous):
    # Only enrol a new medication visit, newly entered medication, or a record just completed.
    # Previously completed visits must not be bulk-mailed after an upgrade.
    states=dict(con.execute("SELECT visit,state FROM medication_mail WHERE state IN ('waiting','queued')"))
    person=db['patients'][visit['pid']]
    if visit.get('medications') and (not old or not old.get('medications') or
                                     not complete(previous,old)):
        con.execute("INSERT OR IGNORE INTO medication_mail VALUES(?, 'waiting', ?, ?)",
                    (visit['id'],time.time(),access.encode(actor,crypt)))
        if con.execute('SELECT changes()').fetchone()[0]:
            states[visit['id']]='waiting'
    if not states:return
    for v in db['visits']:
        if v['pid']!=visit['pid'] or v['id'] not in states:continue
        if not v.get('medications'):
            con.execute('DELETE FROM medication_mail WHERE visit=?',(v['id'],))
            continue
        state='queued' if complete(person,v) else 'waiting'
        if state!=states[v['id']] or v is visit:
            con.execute('UPDATE medication_mail SET state=?,updated=?,origin=? WHERE visit=?',
                        (state,time.time(),access.encode(actor,crypt),v['id']))
            if state=='queued' and states[v['id']]!='queued':
                log(con,crypt,actor,'Queued medication email',person,v)


def resolve(con,crypt,db,actor,request):
    key=request.get('visit')
    v=next((v for v in db['visits'] if v['id']==key),None)
    require(v is not None,'Unknown visit.')
    p=db['patients'][v['pid']]
    action=request.get('action')
    require(action in ('retry','confirmed'),'Choose a valid action.')
    if action=='retry':
        require(complete(p,v) and v.get('medications'),'Complete this visit and medication list first.')
    state='queued' if action=='retry' else 'submitted'
    result=con.execute("UPDATE medication_mail SET state=?,updated=?,origin=? WHERE visit=? AND state='check'",
                       (state,time.time(),access.encode(actor,crypt),key))
    require(result.rowcount==1,'Email status changed. Refresh and check Outlook.')
    log(con,crypt,actor,'Requested medication email retry' if action=='retry' else
        'Manually confirmed Outlook submission',p,v)
    return statuses(con)


def dispatch(path,crypt):
    """Claim one job transactionally, then release the register before contacting Outlook."""
    with closing(sqlite3.connect(path,timeout=15)) as con,con:
        con.execute('BEGIN IMMEDIATE')
        # A terminated Outlook call might already have sent. Never retry it blindly.
        con.execute("UPDATE medication_mail SET state='check' WHERE state='sending' AND updated<?",
                    (time.time()-120,))
        job=con.execute("SELECT visit,origin FROM medication_mail WHERE state='queued' ORDER BY updated LIMIT 1").fetchone()
        if not job:return False
        key,origin=job
        actor=access.decode(origin,crypt)
        db=access.decode(con.execute('SELECT content FROM register WHERE id=1').fetchone()[0],crypt)
        v=next(v for v in db['visits'] if v['id']==key)
        p=db['patients'][v['pid']]
        if not complete(p,v) or not v.get('medications'):
            con.execute("UPDATE medication_mail SET state='waiting' WHERE visit=?",(key,))
            return True
        mail=message(p,v)
        started=time.time()
        con.execute("UPDATE medication_mail SET state='sending',updated=? WHERE visit=?",(started,key))
        log(con,crypt,actor,'Started Outlook medication submission',p,v)
    try:
        outlook.send_medication(mail)
        state,event='submitted','Medication email submitted to Outlook'
    except Exception:
        state,event='check','Medication email unconfirmed – check Outlook'
    with closing(sqlite3.connect(path,timeout=15)) as con,con:
        updated=con.execute("UPDATE medication_mail SET state=?,updated=? WHERE visit=? AND updated=? AND state='sending'",
                            (state,time.time(),key,started))
        if updated.rowcount:log(con,crypt,actor,event,p,v)
    return True


def monitor(path,crypt):
    while True:
        try:
            if path.is_file():
                with closing(sqlite3.connect(path)) as con:
                    ready=con.execute("SELECT 1 FROM medication_mail WHERE state='queued' OR (state='sending' AND updated<?) LIMIT 1",
                                      (time.time()-120,)).fetchone()
                if ready and dispatch(path,crypt):continue
        except (sqlite3.Error,OSError,ValueError):
            pass
        time.sleep(3)
