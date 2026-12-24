import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch
from cryptography.fernet import InvalidToken
import access, app, recovery

class Clinic(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path=Path(tmp.name)/'register.sqlite'
        self.crypt=lambda data,protect:data[::-1]
        mock=patch.object(app,'crypt',self.crypt)
        mock.start()
        self.addCleanup(mock.stop)
        gate=access.Gate()
        _,admin=gate.check(self.path,self.crypt,'Clinic','bootstrap','',json.dumps(dict(name='Tester',pin='4312')))
        self.actor,_=gate.check(self.path,self.crypt,'Clinic','save',admin['session'],b'')
        self.fields=dict(firstName='Alex',lastName='Example',country='Test',company='Test',date='2026-01-01',kind='Medical',
                         complaint='Test',allergies='Example allergy',labPending='1',sickDays='3')
        self.update('save',self.fields,0)
        self.v=self.db['visits'][0]
        self.pid=self.v['pid']

    def update(self,action,data,version=None):
        self.db=app.update(self.path,action,data if isinstance(data,bytes) else json.dumps(data),
                           str(self.db['version'] if version is None else version),actor=self.actor)

    def attach(self,body):
        self.update('attach',(self.v['id']+'|Laboratory results\n').encode()+body)
        return self.db['visits'][0]['documents'][-1]['id']

    def test_allergy(self):
        req=dict(self.fields,pid=self.pid,allergies='Corrected')
        with self.assertRaisesRegex(ValueError,'Explain'):
            self.update('save',req)
        self.update('save',dict(req,editReason='New information'))
        self.assertEqual(self.db['patients'][self.pid]['allergies'],'Corrected')
        with closing(sqlite3.connect(self.path)) as con:
            record=access.decode(con.execute('SELECT content FROM activity ORDER BY id DESC').fetchone()[0],self.crypt)
            self.assertEqual(record['changes'][0]['field'],'Allergies')
            with self.assertRaises(sqlite3.IntegrityError):con.execute('DELETE FROM activity')

    def test_counts(self):
        count=dict(name='Test medication 2 mg tablets',quantity='3',minimum='5')
        with self.assertRaises(ValueError):
            app.update(self.path,'stock-count',json.dumps(count),str(self.db['version']),actor=dict(self.actor,role='Staff'))
        self.update('stock-count',count)
        self.update('stock-count',dict(count,quantity='7'))
        self.assertEqual([s['quantity'] for s in self.db['stockCounts']],[7])

    def test_files(self):
        doc=self.attach(b'%PDF- first')
        with self.assertRaisesRegex(ValueError,'Identical'):self.attach(b'%PDF- first')
        target=dict(visit=self.v['id'],document=doc,pid=self.pid)
        self.update('confirm-labs',dict(target,confirmed=True,rows=[dict(test='Hb',value='12',unit='g/dL',range='11-15')],collected='2026-01-01T10:00'))
        self.assertEqual(self.db['visits'][0]['documents'][0]['labs']['reviewer'],'Tester')
        doc2=self.attach(b'%PDF- second')
        self.update('revision-link',dict(target,document=doc2,prior=doc,editReason='Revised copy'))
        self.update('sent-record',dict(target,recipient='test@example.com',sent='2020-01-01T10:00'))
        docs=self.db['visits'][0]['documents']
        self.assertEqual(docs[1]['prior'],doc)
        self.assertEqual(docs[0]['sent'][0]['by'],'Tester')

    def test_recovery(self):
        doc=self.attach(b'%PDF- example')
        archive=self.path.with_suffix('.mss')
        key='test only - not a real key'
        recovery.export(self.path,archive,key,self.crypt)
        self.assertNotIn(b'Example allergy',archive.read_bytes())
        def recover(password):
            return recovery.stage(recovery.portable_rows(archive,password),self.path.parent,self.crypt)
        with self.assertRaises(InvalidToken):recover(key+'!')
        for dest in [recover(key),recovery.stage(recovery.validated_rows(self.path,self.crypt),self.path.parent,self.crypt)]:
            self.assertNotEqual(dest,self.path.parent)
            self.assertEqual(app.update(dest/'register.sqlite','document',doc.encode(),None),b'%PDF- example')
        archive.write_bytes(archive.read_bytes()[:-25])
        with self.assertRaises((InvalidToken,ValueError)):recover(key)
