"""Synchronise a single saved visit with the default classic Outlook calendar."""
import json
import os
from pathlib import Path
import subprocess

def appointment(db,v):
    if not v.get('followDate'):
        return None
    return dict(date=v['followDate'],name=db['patients'][v['pid']]['name'],number=v['number'])

def schedule(db):
    for v in db['visits']:
        desired=appointment(db,v)
        if desired!=v.get('calendarSaved') or v.get('calendarPending'):
            v['calendarPending']=True

def send(job):
    ps=Path(os.environ['SystemRoot'])/'System32/WindowsPowerShell/v1.0/powershell.exe'
    proc=subprocess.run([str(ps),'-NoProfile','-NonInteractive','-STA','-File',
                         str(Path(__file__).with_name('outlook.ps1'))],
                        input=json.dumps(job,ensure_ascii=True).encode('ascii'),
                        stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=40,
                        creationflags=subprocess.CREATE_NO_WINDOW,check=True)
    result=json.loads(proc.stdout)
    if not result.get('store'):
        raise ValueError('Calendar not confirmed.')
    return result['store']

def sync(db,visit_id):
    visit=next(v for v in db['visits'] if v['id']==visit_id)
    if not visit.get('calendarPending'):
        return
    desired=appointment(db,visit)
    store=send(dict(id=visit_id,event=desired,store=visit.get('calendarStore','')))
    visit['calendarStore']=store
    visit['calendarSaved']=desired
    visit.pop('calendarPending',None)


def draft(recipient,files,subject,body='Please review the attached documents in confidence.'):
    """Attach copies by value and present a draft. Never invoke Outlook.Send."""
    import tempfile
    ps=Path(os.environ['SystemRoot'])/'System32/WindowsPowerShell/v1.0/powershell.exe'
    with tempfile.TemporaryDirectory(prefix='mss-',dir=os.environ['LOCALAPPDATA']) as folder:
        paths=[]
        for name,data in files:
            path=Path(folder)/name
            if path.parent!=Path(folder) or path.name!=name:
                raise ValueError('Invalid document filename.')
            with path.open('xb') as output:
                output.write(data)
            paths.append(str(path))
        job=dict(recipient=recipient,paths=paths,subject=subject,body=body)
        subprocess.run([str(ps),'-NoProfile','-NonInteractive','-STA','-File',
                        str(Path(__file__).with_name('draft.ps1'))],
                       input=json.dumps(job,ensure_ascii=True).encode('ascii'),
                       stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=60,
                       creationflags=subprocess.CREATE_NO_WINDOW,check=True)


def send_medication(mail):
    """Submit a medication summary via the clinic PC's classic Outlook profile."""
    ps=Path(os.environ['SystemRoot'])/'System32/WindowsPowerShell/v1.0/powershell.exe'
    subprocess.run([str(ps),'-NoProfile','-NonInteractive','-STA','-File',
                    str(Path(__file__).with_name('medication.ps1'))],
                   input=json.dumps(mail,ensure_ascii=True).encode('ascii'),
                   stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=60,
                   creationflags=subprocess.CREATE_NO_WINDOW,check=True)
