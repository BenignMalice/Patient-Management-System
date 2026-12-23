"""Durable clinic-side outbox for completed visits. Never accept client mail content."""
from collections import Counter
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
    return (all(filled(person,k) for k in ('name','gender','country'))
            and (filled(person,'dob') or (filled(person,'reportedAge') and filled(person,'ageRecordedOn')))
            and all(filled(visit,k) for k in ('company','date','arrival','discharge','kind',
                                             'priority','complaint','diagnosis'))
            and (visit['company'].strip().upper()!='SLS' or filled(visit,'employee'))
            and (filled(visit,'consultant') or filled(visit,'nurse'))
            and (filled(visit,'treatment') or filled(visit,'treatmentChoices')))


def message(person,visit):
    date=datetime.date.fromisoformat(visit['date']).strftime('%d/%m/%Y')
    name=' '.join(person['name'].split())
    subject=f"Medication summary - {name} - {visit['number']} - {date}"
    lines=['Patient: '+name,'Patient number: '+person['patientNumber'],
           'MSS number: '+visit['number'],'Visit date: '+date,'','Medications used or prescribed']
    for index,item in enumerate(visit['medications'],1):
        lines.append(f"{index}. {access.medication_label(item)}")
        for key in ('used','prescribed'):
            if item[key]:
                lines.append(f"   {key.title()}: {item[key]} {item['unit']}")
    return dict(recipient=MANAGER,subject=subject,body='\r\n'.join(lines))


def correction(person,visit,old,reason):
    """Retain just the medication change, never other clinical changes from the same save."""
    before=access.medication_text(old.get('medications',[]))
    after=access.medication_text(visit['medications'])
    details=dict(reason=reason,fields='Medications',
                 changes=[access.change('Medications',before,after)])
    return dict(name=person['name'],patientNumber=person['patientNumber'],number=visit['number'],
                date=visit['date'],details=details)


def update_message(job,seq):
    date=datetime.date.fromisoformat(job['date']).strftime('%d/%m/%Y')
    name=' '.join(job['name'].split())
    subject=f"Medication summary - {name} - {job['number']} - {date} - UPDATE #{seq}"
    change=job['details']['changes'][0]
    def mark(value,other,marker):
        # Compare whole entries, preserving repeated medications and their units.
        unchanged=Counter(other.splitlines())
        lines=[]
        for item in value.splitlines():
            if unchanged[item]:
                unchanged[item]-=1
                lines.append(item)
            else:
                lines.append(marker+' '+item)
        return '\n'.join(lines)
    previous=mark(change['before'],change['after'],'[Removed or replaced]')
    revised=mark(change['after'],change['before'],'[Added or revised]')
    lines=[f'Updated medication summary #{seq}', 'Patient: '+name,
           'Patient number: '+job['patientNumber'],'MSS number: '+job['number'],'Visit date: '+date,
           '', 'Reason for edit: '+job['details']['reason'],'',
           'Previous medications:',previous or 'None','',
           'Revised medications:',revised or 'None — all medications removed.']
    return dict(recipient=MANAGER,subject=subject,body='\n'.join(lines).replace('\n','\r\n'))


def setup(con):
    con.execute('''CREATE TABLE IF NOT EXISTS medication_mail(
        visit TEXT PRIMARY KEY, state TEXT NOT NULL, updated REAL NOT NULL, origin BLOB NOT NULL)''')
    con.execute('''CREATE TABLE IF NOT EXISTS medication_updates(
        id INTEGER PRIMARY KEY AUTOINCREMENT, visit TEXT NOT NULL, state TEXT NOT NULL,
        updated REAL NOT NULL, content BLOB NOT NULL)''')
    con.execute('CREATE INDEX IF NOT EXISTS update_visit ON medication_updates(visit,id)')
    con.execute('CREATE INDEX IF NOT EXISTS mail_state ON medication_mail(state,updated)')


def statuses(con):
    result=dict(con.execute('SELECT visit,state FROM medication_mail'))
    for key,state,seq in con.execute('SELECT visit,state,id FROM medication_updates ORDER BY id'):
        if result.get(key)=='submitted':
            result[key]=f'{state}-update-{seq}'
    return result


def log(con,crypt,actor,event,p,v):
    access.record(con,crypt,actor,event,p['patientNumber']+' · '+v['number']+' · '+MANAGER,patientName=p['name'])


def update_log(con,crypt,actor,event,job,seq):
    target=f"{job['patientNumber']} · {job['number']} · Update #{seq} · {MANAGER}"
    access.record(con,crypt,actor,event,target,patientName=job['name'],**job['details'])


def schedule(con,crypt,db,actor,visit,old,previous,details):
    # Once Outlook may have received the original, keep every subsequent correction in order.
    if old and old.get('medications',[])!=visit.get('medications',[]):
        original=con.execute('SELECT state,origin FROM medication_mail WHERE visit=?',(visit['id'],)).fetchone()
        if original and (original[0] in ('submitted','sending','check') or
                         'snapshot' in access.decode(original[1],crypt)):
            if original[0]=='check' and 'snapshot' not in access.decode(original[1],crypt):
                # Pre-upgrade uncertainty: preserve the pre-edit summary for manual review.
                origin=dict(actor=access.decode(original[1],crypt),snapshot=[
                    {k:previous[k] for k in ('name','patientNumber')},
                    {k:old[k] for k in ('number','date','medications')}])
                con.execute("UPDATE medication_mail SET origin=? WHERE visit=?",(access.encode(origin,crypt),visit['id']))
            job=correction(db['patients'][visit['pid']],visit,old,details['reason'])
            job['actor']=actor
            seq=con.execute("INSERT INTO medication_updates(visit,state,updated,content) VALUES(?,'queued',?,?)",
                            (visit['id'],time.time(),access.encode(job,crypt))).lastrowid
            update_log(con,crypt,actor,'Queued medication update email',job,seq)

    # Only enrol a new medication visit, newly entered medication, or a record just completed.
    # Previously completed visits must not be bulk-mailed after an upgrade.
    states={key:state for key,state,origin in con.execute(
        "SELECT visit,state,origin FROM medication_mail WHERE state IN ('waiting','queued')")
        if state=='waiting' or 'snapshot' not in access.decode(origin,crypt)}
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
    status=statuses(con).get(key,'')
    require(request.get('status','check')==status,'Email status changed. Refresh and check Outlook.')
    if status.startswith('check-update-'):
        seq=int(status.split('-')[-1])
        job=access.decode(con.execute('SELECT content FROM medication_updates WHERE id=?',(seq,)).fetchone()[0],crypt)
        if action=='retry':
            con.execute("UPDATE medication_updates SET state='queued',updated=? WHERE id=?",(time.time(),seq))
        else:
            con.execute('DELETE FROM medication_updates WHERE id=?',(seq,))
        update_log(con,crypt,actor,'Requested medication update retry' if action=='retry' else
                   'Manually confirmed medication update submission',job,seq)
        return statuses(con)
    require(status=='check','Email status changed. Refresh and check Outlook.')
    original=access.decode(con.execute('SELECT origin FROM medication_mail WHERE visit=?',(key,)).fetchone()[0],crypt)
    if action=='retry' and 'snapshot' not in original:
        require(complete(p,v) and v.get('medications'),'Complete this visit and medication list first.')
    state='queued' if action=='retry' else 'submitted'
    result=con.execute("UPDATE medication_mail SET state=?,updated=?,origin=? WHERE visit=? AND state='check'",
                       (state,time.time(),access.encode(original if 'snapshot' in original else actor,crypt),key))
    require(result.rowcount==1,'Email status changed. Refresh and check Outlook.')
    log(con,crypt,actor,'Requested medication email retry' if action=='retry' else
        'Manually confirmed Outlook submission',p,v)
    return statuses(con)


# Only the oldest outstanding update for a submitted visit may run.
NEXT_UPDATE="""SELECT u.id,u.visit,u.content FROM medication_updates u
    JOIN medication_mail m ON m.visit=u.visit
    WHERE m.state='submitted' AND u.state='queued'
      AND NOT EXISTS (SELECT 1 FROM medication_updates prior WHERE prior.visit=u.visit AND prior.id<u.id)
    ORDER BY u.id LIMIT 1"""


def dispatch(path,crypt):
    """Claim one job transactionally, then release the register before contacting Outlook."""
    with closing(sqlite3.connect(path,timeout=15)) as con,con:
        con.execute('BEGIN IMMEDIATE')
        # Never automatically replay an uncertain send, even after a crash.
        for table in ('medication_mail','medication_updates'):
            con.execute(f"UPDATE {table} SET state='check' WHERE state='sending' AND updated<?",(time.time()-120,))
        update=con.execute(NEXT_UPDATE).fetchone()
        started=time.time()
        if update:
            seq,key,content=update
            job=access.decode(content,crypt)
            actor=job['actor']
            mail=update_message(job,seq)
            con.execute("UPDATE medication_updates SET state='sending',updated=? WHERE id=?",(started,seq))
            update_log(con,crypt,actor,'Started medication update submission',job,seq)
        else:
            row=con.execute("SELECT visit,origin FROM medication_mail WHERE state='queued' ORDER BY updated LIMIT 1").fetchone()
            if not row:return False
            key,origin=row
            original=access.decode(origin,crypt)
            if 'snapshot' in original:
                actor=original['actor']
                p,v=original['snapshot']
            else:
                actor=original
                db=access.decode(con.execute('SELECT content FROM register WHERE id=1').fetchone()[0],crypt)
                v=next(v for v in db['visits'] if v['id']==key)
                p=db['patients'][v['pid']]
                if not complete(p,v) or not v.get('medications'):
                    con.execute("UPDATE medication_mail SET state='waiting' WHERE visit=?",(key,))
                    return True
                # Freeze the exact original for retries, even if the visit is edited during submission.
                snapshot=[{k:p[k] for k in ('name','patientNumber')},{k:v[k] for k in ('number','date','medications')}]
                origin=access.encode(dict(actor=actor,snapshot=snapshot),crypt)
            mail=message(p,v)
            con.execute("UPDATE medication_mail SET state='sending',updated=?,origin=? WHERE visit=?",(started,origin,key))
            log(con,crypt,actor,'Started Outlook medication submission',p,v)
    try:
        outlook.send_medication(mail)
        state='submitted'
    except Exception:
        state='check'
    with closing(sqlite3.connect(path,timeout=15)) as con,con:
        if update:
            sql=("DELETE FROM medication_updates" if state=='submitted' else
                 "UPDATE medication_updates SET state='check'")
            changed=con.execute(sql+" WHERE id=? AND updated=? AND state='sending'",(seq,started))
            if changed.rowcount:
                event='Medication update submitted to Outlook' if state=='submitted' else 'Medication update unconfirmed – check Outlook'
                update_log(con,crypt,actor,event,job,seq)
        else:
            changed=con.execute("UPDATE medication_mail SET state=?,updated=?,origin=? WHERE visit=? AND updated=? AND state='sending'",
                                (state,time.time(),access.encode(actor,crypt) if state=='submitted' else origin,key,started))
            if changed.rowcount:
                event='Medication email submitted to Outlook' if state=='submitted' else 'Medication email unconfirmed – check Outlook'
                log(con,crypt,actor,event,p,v)
    return True


def monitor(path,crypt):
    while True:
        try:
            if path.is_file():
                with closing(sqlite3.connect(path)) as con:
                    ready=con.execute("SELECT 1 FROM medication_mail WHERE state='queued' OR (state='sending' AND updated<?) LIMIT 1",
                                      (time.time()-120,)).fetchone()
                    if not ready:ready=con.execute(NEXT_UPDATE).fetchone()
                    if not ready:ready=con.execute("SELECT 1 FROM medication_updates WHERE state='sending' AND updated<? LIMIT 1",
                                                   (time.time()-120,)).fetchone()
                if ready and dispatch(path,crypt):continue
        except (sqlite3.Error,OSError,ValueError):
            pass
        time.sleep(3)
