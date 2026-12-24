import json
import os
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch
import zipfile

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
import publish_release
import releases
import workspace_items as work


class UpdateTests(unittest.TestCase):
    def test_install_and_roll_back(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ,LOCALAPPDATA=tmp):
            base=Path(tmp)
            folder=releases.home()/'Updates'
            folder.mkdir(parents=True)
            key=Ed25519PrivateKey.generate()
            (folder/'trusted.pub').write_bytes(publish_release.public(key))
            package=folder/'test.mssupdate'
            publish_release.publish(package,key,Path(__file__).parent,'1.4.0','Test')
            self.assertEqual(releases.status(base)['available'],'1.4.0')
            live=sqlite3.connect(releases.home()/'register.sqlite')
            live.execute('CREATE TABLE register(id, content)')
            live.close()
            broken=base/'broken.zip'
            with zipfile.ZipFile(package) as src, zipfile.ZipFile(broken,'w') as dst:
                for name in src.namelist():
                    dst.writestr(name,b'changed' if name=='app.js' else src.read(name))
            with self.assertRaises(ValueError):releases.switch(base,broken)
            self.assertEqual(releases.active(base)[0],base)
            releases.switch(base,package)
            current=releases.active(base)[0]
            self.assertEqual(current.name,'1.4.0')
            with self.assertRaises(ValueError):releases.switch(base,package)
            (current/'app.js').write_bytes(b'changed')
            with self.assertRaises(ValueError):releases.active(base)
            releases.switch(base,rollback=True)
            self.assertEqual(releases.active(base)[0],base)
            self.assertEqual(len(list((releases.home()/'Before update').glob('*.sqlite'))),2)


class WorkTests(unittest.TestCase):
    def setUp(self):
        self.con=sqlite3.connect(':memory:')
        self.addCleanup(self.con.close)
        self.con.execute('CREATE TABLE activity(id INTEGER PRIMARY KEY,content BLOB)')
        self.db={'patients':{'p':{'name':'Example'}},'visits':[],'version':1}
        self.actor=dict(role='Staff',name='Example staff')
        self.crypt=lambda data,protect:data[::-1]
        self.values=dict(pid='p',id='',parent='',firstName='Example')

    def call(self,op,kind='draft',**kwargs):
        return work.handle(self.con,self.crypt,self.db,self.actor,
                           json.dumps(dict(op=op,type=kind,key=kind+'-1',**kwargs)),'1')

    def test_shared_conflict(self):
        self.call('write',values=self.values)
        self.actor['name']='Another user'
        with self.assertRaises(ValueError):self.call('write',values=self.values)
        self.call('write',values=self.values,rev=1)
        self.assertEqual(self.db['visits'],[])
        self.assertNotIn('values',self.call('list')['items'][0])
        self.db['patients']['p']['phone']='123'
        self.assertTrue(self.call('read')['stale'])
        with self.assertRaises(ValueError):
            work.consume(self.con,self.crypt,dict(self.values,workId='draft-1',workRev=2),self.db,self.actor)
        with self.assertRaises(ValueError):self.call('delete',rev=2)
        self.call('delete',rev=2,editReason='Duplicate')
        self.assertFalse(self.call('list')['items'])

    def test_permissions_and_reasons(self):
        with self.assertRaises(ValueError):self.call('list','quality')
        with self.assertRaises(ValueError):self.call('write','template')
        self.actor['role']='Manager'
        with self.assertRaises(ValueError):self.call('write','quality',title='Example')
        self.call('write','quality',title='Example',editReason='Overnight visit')
        self.assertEqual(self.call('list','quality')['items'][0]['reason'],'Overnight visit')

    def test_contact_fields(self):
        p={}
        work.contacts(p,dict(kinPhone=' 0123 ',emergencyEmail='TEST@example.org'))
        self.assertEqual(p,dict(kinPhone='0123',emergencyEmail='test@example.org'))
        with self.assertRaises(ValueError):work.contacts(p,dict(kinEmail='test'))
