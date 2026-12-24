"""Hourly snapshots of the encrypted live register. No patient data in metadata."""
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
import json
import os
import sqlite3
import time
import uuid


def accounts():
    roots = set()
    if os.name == 'nt':
        import winreg
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r'Software\Microsoft\OneDrive\Accounts') as key:
                for i in range(winreg.QueryInfoKey(key)[0]):
                    try:
                        with winreg.OpenKey(key, winreg.EnumKey(key, i)) as account:
                            roots.add(Path(winreg.QueryValueEx(account, 'UserFolder')[0]))
                    except OSError:
                        continue
        except OSError:
            pass
    if not roots:
        roots.update(Path(os.environ[k]) for k in ('OneDriveCommercial','OneDriveConsumer','OneDrive') if os.environ.get(k))
    return sorted(str(p) for p in roots if p.is_absolute())


def snapshot(source, folder, now,allow_empty=False):
    folder.mkdir(exist_ok=True)
    label = datetime.fromtimestamp(now, timezone.utc).strftime('%d %m %Y-%H%M%SZ')
    final = folder / f'MSS-{label}-{uuid.uuid4().hex[:8]}.sqlite'
    temp = final.with_suffix('.partial')
    try:
        with closing(sqlite3.connect(source.as_uri()+'?mode=ro', uri=True)) as src:
            with closing(sqlite3.connect(temp)) as dst:
                src.backup(dst)
                if dst.execute('PRAGMA integrity_check').fetchall() != [('ok',)]:
                    raise sqlite3.DatabaseError('Invalid snapshot')
                if not allow_empty and not dst.execute('SELECT 1 FROM register WHERE id=1 AND length(content)>0').fetchone():
                    raise sqlite3.DatabaseError('No saved register')
        temp.replace(final)
    finally:
        temp.unlink(missing_ok=True)
    return final.name


def backup(source, action='auto', selection=None, now=None):
    if source.name != 'register.sqlite':
        return dict(message='Practice data stays local.', roots=[])
    now = time.time() if now is None else now
    result = dict(roots=[], message='Backup unavailable. Check local storage.', error=True)
    try:
        roots = accounts()
        result['roots'] = roots
        # Serialize attempts from separate app windows and the scheduled task.
        with closing(sqlite3.connect(source.with_name('backup-state.sqlite'),timeout=15)) as state, state:
            state.execute('CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY, value TEXT)')
            state.execute('BEGIN IMMEDIATE')
            row = state.execute('SELECT value FROM settings WHERE id=1').fetchone()
            info = json.loads(row[0]) if row else {}
            if action == 'select':
                if selection not in roots:
                    raise ValueError('Choose an available OneDrive account.')
                info = dict(root=selection)
            if not info.get('root') and len(roots)==1:
                info = dict(root=roots[0])
            root = info.get('root')
            if root:
                result['folder'] = str(Path(root)/'MSS Register Backups')
            last = info.get('last',0)
            if last:
                result.update(last=last, filename=info['filename'])
            if not root:
                info['error'] = 'Choose a OneDrive folder.' if roots else 'Sign in to OneDrive and reopen the app.'
            elif root not in roots or not Path(root).is_dir():
                info['error'] = 'Selected OneDrive folder unavailable. Check OneDrive.'
            elif action != 'status' and (action!='auto' or info.get('error') or now//3600 != last//3600):
                try:
                    ready = False
                    if source.exists():
                        with closing(sqlite3.connect(source.as_uri()+'?mode=ro',uri=True)) as db:
                            ready = db.execute("SELECT 1 FROM sqlite_master WHERE name='register'").fetchone() and db.execute('SELECT 1 FROM register WHERE id=1').fetchone()
                        if ready:
                            filename = snapshot(source, Path(result['folder']), now)
                            info.update(last=now, filename=filename)
                            result.update(last=now,filename=filename)
                    if not ready and last:
                        info['error']='No saved register found. Check the original database before continuing.'
                    else:
                        info.pop('error',None)
                except (sqlite3.Error,OSError):
                    info['error']='Backup failed. Check disk space, folder permissions and register availability.'
            encoded=json.dumps(info)
            if not row or row[0]!=encoded:
                state.execute('INSERT OR REPLACE INTO settings VALUES(1,?)',(encoded,))
        if info.get('error'):
            result['message']=info['error']
        elif result.get('last') and (now-result['last']>5400 or not (Path(result['folder'])/result['filename']).is_file()):
            result.update(message='Latest backup missing or overdue. Check OneDrive and run Back up now.',error=True)
        elif result.get('last'):
            result.update(message='Encrypted copy saved locally. Check OneDrive for sync status.',error=False)
        else:
            result.update(message='Waiting for the first saved register entry.',error=False)
    except (sqlite3.Error, OSError, ValueError, KeyError):
        result.update(message='Backup unavailable. Check OneDrive and local storage.',error=True)
    return result


def monitor(source):
    while True:
        backup(source)
        time.sleep(60)
