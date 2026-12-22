from pathlib import Path
from unittest import TestCase
from unittest.mock import patch
import tempfile
import json
import app
import backups
import documents

class DocumentTest(TestCase):
    def test_roundtrip(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(app,'crypt',lambda b,encrypt:b[::-1]):
            root=Path(tmp).resolve()
            path=root/'register.sqlite'
            data=dict(name='Example',company='SLS',kind='Medical',date='2026-10-10',complaint='Check',country='')
            d=app.update(path,'save',json.dumps(data),'0')
            v=d['visits'][0]
            raw=b'%PDF-1.7 synthetic report'
            header=(v['id']+'|Doctor report\n').encode()
            with self.assertRaises(ValueError):
                app.update(path,'attach',header+b'broken','1')
            d=app.update(path,'attach',header+raw,'1')
            key=d['visits'][0]['documents'][0]['id'].encode()
            self.assertNotIn(raw,path.read_bytes())
            with self.assertRaises(ValueError):
                app.update(path,'attach',header+raw,'1')
            data.update(pid=v['pid'],id=v['id'],complaint='Corrected')
            app.update(path,'save',json.dumps(data),'2')
            data.update(id='',parent=v['id'])
            d=app.update(path,'save',json.dumps(data),'3')
            self.assertNotIn('documents',d['visits'][1])
            self.assertEqual(app.update(path,'document',key,None),raw)
            name=backups.snapshot(path,root/'copies',3600)
            self.assertEqual(app.update(root/'copies'/name,'document',key,None),raw)
            with self.assertRaises(ValueError):
                app.update(path,'document',b'unknown',None)
