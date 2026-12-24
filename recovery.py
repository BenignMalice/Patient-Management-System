"""Offline restore to a new folder only. Portable copies require a separate passphrase."""
from contextlib import closing
from pathlib import Path
import base64
import getpass
import json
import os
import sqlite3
import tempfile
import uuid
import access
import medication_mail

# Only rebuild known tables. Never copy triggers, views or arbitrary SQL from a backup.
TABLES = {
    'register': 'id,content', 'work_items':'id,content', 'identities': 'id,content', 'activity': 'id,content',
    'documents': 'id,content', 'medication_mail': 'visit,state,updated,origin',
    'medication_updates': 'id,visit,state,updated,content'
}

def validated_rows(path,crypt):
    with closing(sqlite3.connect(path.resolve().as_uri()+'?mode=ro',uri=True)) as con:
        con.execute('PRAGMA trusted_schema=OFF')
        con.execute('BEGIN')
        if con.execute('PRAGMA integrity_check').fetchall()!=[('ok',)]:
            raise ValueError('Database check failed')
        present={r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        for table,cols in TABLES.items():
            if table not in present:continue
            for row in con.execute(f'SELECT {cols} FROM {table} ORDER BY 1'):
                yield table,list(row[:-1]),crypt(row[-1],False)

def cipher(password,salt):
    from cryptography.fernet import Fernet
    from cryptography.hazmat.primitives.kdf.scrypt import Scrypt
    if len(password)<16:raise ValueError('Use at least 16 characters.')
    return Fernet(base64.urlsafe_b64encode(Scrypt(salt=salt,length=32,n=2**16,r=8,p=1).derive(password.encode())))

def export(path,destination,password,crypt):
    salt=os.urandom(16)
    key=cipher(password,salt)
    with destination.open('xb') as out:
        out.write(b'MSS1'+salt)
        seq=0
        for table,fields,data in validated_rows(path,crypt):
            header=json.dumps([seq,table,fields]).encode()
            out.write(key.encrypt(header+b'\n'+data)+b'\n')
            seq+=1
        out.write(key.encrypt(str(seq).encode())+b'\n')

def portable_rows(path,password):
    with path.open('rb') as source:
        if source.read(4)!=b'MSS1':raise ValueError('Unknown archive')
        key=cipher(password,source.read(16))
        for seq,line in enumerate(source):
            value=key.decrypt(line.strip())
            if value==str(seq).encode() and not source.read(1):return
            header,data=value.split(b'\n',1)
            index,table,fields=json.loads(header)
            if index!=seq or table not in TABLES:raise ValueError('Archive out of sequence')
            yield table,fields,data
        raise ValueError('Incomplete archive')

def stage(rows,folder,crypt):
    folder.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory(dir=folder) as work:
        path=Path(work)/'register.sqlite'
        with closing(sqlite3.connect(path)) as con,con:
            medication_mail.setup(con)
            for name in ('register','activity','identities','documents','work_items'):
                kind='TEXT' if name in ('documents','work_items') else 'INTEGER'
                con.execute(f'CREATE TABLE {name}(id {kind} PRIMARY KEY,content BLOB NOT NULL)')
            con.execute('CREATE TABLE revision(id INTEGER PRIMARY KEY, version INTEGER)')
            for name,fields,data in rows:
                if name!='documents':json.loads(data)
                if name in ('medication_mail','medication_updates') and fields[-2] in ('sending','queued'):
                    fields[-2]='check'
                marks=','.join('?' for _ in TABLES[name].split(','))
                con.execute(f'INSERT INTO {name}({TABLES[name]}) VALUES({marks})',(*fields,crypt(data,True)))
            def load(name):
                return access.decode(con.execute(f'SELECT content FROM {name} WHERE id=1').fetchone()[0],crypt)
            db=load('register')
            if not any(u['active'] and u['role']=='Admin' for u in load('identities')['users']):
                raise ValueError('Missing active administrator')
            for v in db['visits']:
                if v['pid'] not in db['patients']:raise ValueError('Missing patient')
                for doc in v.get('documents',[]):
                    row=con.execute('SELECT content FROM documents WHERE id=?',(doc['id'],)).fetchone()
                    if not row or len(crypt(row[0],False))!=doc['size']:raise ValueError('Missing or damaged attachment')
            con.execute('INSERT INTO revision VALUES(1,?)',(db['version'],))
            access.record(con,crypt,dict(name='Recovery',role='System',desk='Clinic'),'Staged recovered register')
            if con.execute('PRAGMA integrity_check').fetchall()!=[('ok',)]:raise ValueError('Integrity check failed')
        destination=folder/('Recovered-'+uuid.uuid4().hex[:12])
        destination.mkdir()
        path.rename(destination/path.name)
        return destination

def main():
    from app import crypt
    folder=Path(os.environ['LOCALAPPDATA'])/'MSS Patient Register'
    live=folder/'register.sqlite'
    print('Close the register. 1 = create portable copy, 2 = restore a copy into a separate folder')
    choice=input('Choose 1 or 2 > ')
    if choice not in ('1','2'):return
    if live.exists():
        gate=access.Gate()
        _,info=gate.check(live,crypt,'Clinic','login','',json.dumps(dict(pin=getpass.getpass('Admin PIN > '))))
        if info['user']['role']!='Admin':raise ValueError('Admin only')
        with closing(sqlite3.connect(live)) as con,con:
            access.record(con,crypt,dict(name=info['user']['name'],role='Admin',desk='Clinic'),
                          'Requested portable copy' if choice=='1' else 'Requested recovery')
    if choice=='1':
        if not live.exists():raise ValueError('No live register')
        dest=Path(input('Approved secure destination folder > ').strip('"'))/('MSS-'+uuid.uuid4().hex[:12]+'.mss')
        password=getpass.getpass('New recovery passphrase, minimum 16 characters > ')
        if password!=getpass.getpass('Confirm passphrase > '):raise ValueError('Mismatch')
        export(live,dest,password,crypt)
        for _ in portable_rows(dest,password):pass
        print('Verified portable copy',dest)
    else:
        path=Path(input('Path of trusted .sqlite or .mss backup > ').strip('"'))
        rows=portable_rows(path,getpass.getpass('Recovery passphrase > ')) if path.suffix.lower()=='.mss' else validated_rows(path,crypt)
        print('Verified recovery folder',stage(rows,folder,crypt))
        print('Live register unchanged. Follow the recovery steps in README.md before switching files.')

if __name__=='__main__':
    try:main()
    except Exception:
        print('Operation failed. Check admin PIN, backup integrity, profile, passphrase and available space.')
        raise SystemExit(1)
