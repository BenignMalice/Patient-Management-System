"""Offline release verification and reversible side-by-side installation."""
from pathlib import Path
import hashlib
import json
import os
import re
import tempfile
import zipfile
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

VERSION='1.3.0'
SCHEMA=1
REQUIRED={'app.py','releases.py','app.js','medications.js','index.html','work.js','workspace_items.py','style.css','register.py','access.py','network.py','clinic.js','labs.js','documents.py','staff.js','backups.py','client_reports.js','client_reports.py','outlook.py','sitrep.py','medication_mail.py','recovery.py','ocr/pdf.min.mjs','ocr/eng.traineddata.gz'}
REQUIRED.update(['draft.ps1', 'medication.ps1', 'ocr/NOTICE.txt', 'ocr/browser.js', 'ocr/eng.traineddata.gz', 'ocr/libheif-bundle.mjs', 'ocr/pdf-lib-license.txt', 'ocr/pdf-lib.min.js', 'ocr/pdf.min.mjs', 'ocr/pdf.worker.min.mjs', 'ocr/tesseract-core-lstm.wasm.js', 'ocr/tesseract.min.js', 'ocr/worker.min.js', 'ocr/xlsx.mjs', 'outlook.ps1'])
from prepare_handwriting import FILES
REQUIRED.update({'examination.py','examination.js','handwriting.js','prepare_handwriting.py'})
REQUIRED.update('ocr/'+name for name in FILES)
NOTES='Searchable medication strengths, shared new medication entries, allergy checkbox and consolidated examination uploads.'

def home():
    return Path(os.environ['LOCALAPPDATA'])/'MSS Patient Register'

def number(value):
    if not re.fullmatch(r'\d{1,5}\.\d{1,5}\.\d{1,5}',value):raise ValueError('Invalid version')
    return tuple(map(int,value.split('.')))

def manifest(raw,sig,key):
    Ed25519PublicKey.from_public_bytes(key).verify(sig,raw)
    data=json.loads(raw)
    number(data['version'])
    files=data['files']
    if data['schema']!=SCHEMA or not REQUIRED.issubset(files):raise ValueError('Incompatible or incomplete update')
    for name in files:
        if not re.fullmatch(r'(?:ocr/)?[A-Za-z0-9_@.-]+',name) or name.startswith('.') or '/.' in name or name.endswith('.'):
            raise ValueError('Invalid package filename')
    if len({k.lower() for k in files})!=len(files):raise ValueError('Duplicate filename')
    return data

def inspect(package,key,dest=None):
    with zipfile.ZipFile(package) as z:
        if sum(f.file_size for f in z.infolist())>200*1024*1024:raise ValueError('Package too large')
        raw,sig=z.read('release.json'),z.read('release.sig')
        data=manifest(raw,sig,key)
        if len(z.namelist())!=len(data['files'])+2:raise ValueError('Unexpected files')
        for name,digest in data['files'].items():
            body=z.read(name)
            if hashlib.sha256(body).hexdigest()!=digest:raise ValueError('Damaged update')
            if dest:
                (dest/name).parent.mkdir(exist_ok=True)
                (dest/name).write_bytes(body)
        if dest:
            (dest/'release.json').write_bytes(raw)
            (dest/'release.sig').write_bytes(sig)
        return data

def status(root):
    info=dict(version=VERSION,notes=NOTES)
    if 'LOCALAPPDATA' not in os.environ:return info
    folder=home()/'Updates'
    info.update(folder=str(folder),trusted=(folder/'trusted.pub').is_file())
    if not info['trusted']:return info
    try:
        for package in folder.glob('*.mssupdate'):
            data=inspect(package,(folder/'trusted.pub').read_bytes())
            if number(data['version'])>number(info.get('available',VERSION)):
                info.update(available=data['version'],releaseNotes=data['notes'],package=package.name)
    except Exception:info['error']='Unverified or incompatible update. Ask IT to check the update folder.'
    return info

def active(base):
    pointer=base/'active-release.json'
    state=json.loads(pointer.read_text()) if pointer.exists() else {'current':'base','previous':''}
    if state['current']=='base':return base,state
    number(state['current'])
    folder=base/'versions'/state['current']
    validate_folder(folder)
    return folder,state

def validate_folder(folder):
    data=manifest((folder/'release.json').read_bytes(),(folder/'release.sig').read_bytes(),(home()/'Updates'/'trusted.pub').read_bytes())
    allowed=set(data['files'])|{'release.json','release.sig'}
    if any(p.relative_to(folder).as_posix() not in allowed for p in folder.rglob('*') if p.is_file()):
        raise ValueError('Unexpected files in release directory')
    if data['version']!=folder.name:raise ValueError('Wrong update folder')
    for name,digest in data['files'].items():
        if hashlib.sha256((folder/name).read_bytes()).hexdigest()!=digest:raise ValueError('Installed version changed')
    return data

def switch(base,package=None,rollback=False):
    import backups
    pointer=base/'active-release.json'
    state=json.loads(pointer.read_text()) if pointer.exists() else {'current':'base','previous':''}
    folder=base/'versions'
    folder.mkdir(exist_ok=True)
    if rollback:
        version=state['previous']
        if not version:raise ValueError('No previous version')
        if version!='base':
            number(version)
            validate_folder(folder/version)
    else:
        key=(home()/'Updates'/'trusted.pub').read_bytes()
        with tempfile.TemporaryDirectory(dir=folder) as tmp:
            stage=Path(tmp)/'package'
            stage.mkdir()
            data=inspect(package,key,stage)
            version=data['version']
            current=VERSION if state['current']=='base' else state['current']
            if number(version)<=number(current):raise ValueError('Choose a newer signed version')
            if (folder/version).exists():
                if validate_folder(folder/version)!=data:raise ValueError('This version already exists with different contents')
            else:stage.rename(folder/version)
    live=home()/'register.sqlite'
    if live.exists():
        import sqlite3
        from contextlib import closing
        with closing(sqlite3.connect(live)) as con:
            saved=con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name IN ('identities','register')").fetchone()
        if saved:backups.snapshot(live,home()/'Before update',__import__('time').time(),allow_empty=True)
    temp=pointer.with_suffix('.new')
    temp.write_text(json.dumps(dict(current=version,previous=state['current'])))
    temp.replace(pointer)
    return version

def main():
    import getpass
    import access,app
    base=Path(__file__).resolve().parent
    folder=home()/'Updates'
    folder.mkdir(parents=True,exist_ok=True)
    live=home()/'register.sqlite'
    if live.exists():
        gate=access.Gate()
        if not gate.check(live,app.crypt,'Clinic','access','',b'')[1]['setup']:
            _,result=gate.check(live,app.crypt,'Clinic','login','',json.dumps(dict(pin=getpass.getpass('Administrator PIN > '))))
            if result['user']['role']!='Admin':raise ValueError('Administrator required')
    print('Close all MSS windows and stop both PCs before switching. Update folder',folder)
    key=folder/'trusted.pub'
    if not key.exists():
        print('Initial setup. Use only the publisher key and independent SHA-256 fingerprint supplied by your IT administrator.')
        value=Path(input('Path to public key > ').strip('"')).read_bytes()
        if len(value)!=32 or input('Trusted fingerprint > ').replace(' ','').lower()!=hashlib.sha256(value).hexdigest():
            raise ValueError('Wrong publisher key')
        with key.open('xb') as f:f.write(value)
    choice=input('1 = install approved release, 2 = roll back, Enter = exit > ')
    if choice not in ('1','2'):return
    package=None
    if choice=='1':
        options=list(folder.glob('*.mssupdate'))
        if not options:raise ValueError('No update packages found')
        for i,path in enumerate(options):
            data=inspect(path,key.read_bytes())
            print(i+1,data['version'],data['notes'])
        n=int(input('Package number > '))
        if not 1<=n<=len(options):raise ValueError('Unknown package')
        package=options[n-1]
    if input('Type APPLY to back up and switch > ')=='APPLY':
        print('Selected release',switch(base,package,choice=='2'))
        print('Use the normal launchers. Check the version on both PCs before continuing.')

if __name__=='__main__':
    try:main()
    except Exception as e:
        print('Update stopped.',str(e) or 'Package signature invalid.')
        raise SystemExit(1)
