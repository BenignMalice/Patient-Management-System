from pathlib import Path
from unittest import TestCase
from unittest.mock import patch
import datetime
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

    @patch('app.PRACTICE',False)
    @patch('app.outlook.draft')
    def test_named_draft(self,draft):
        with tempfile.TemporaryDirectory() as tmp, patch.object(app,'crypt',lambda b,p:b[::-1]):
            path=Path(tmp)/'register.sqlite'
            data=dict(name='Darryl Test',company='ABC',kind='Medical',date='2026-12-22',complaint='Check',country='')
            v=app.update(path,'save',json.dumps(data),'0')['visits'][0]
            first=b'%PDF-1.7 first'
            second=b'%PDF-1.7 second'
            header=(v['id']+'|Medical Report\n').encode()
            app.update(path,'attach',header+first,'1')
            db=app.update(path,'attach',header+second,'2')
            a,b=db['visits'][0]['documents']
            base='Darryl Test - MSS20261222.01 - Medical Report'
            self.assertEqual(a['filename'],base+'.pdf')
            self.assertEqual(b['filename'],base+' (2).pdf')
            req=dict(pid=v['pid'],ids=[b['id']],recipient='manager@example.org')
            for change in [dict(pid='wrong'),dict(ids=[]),dict(recipient='a@example.org;b@example.org')]:
                with self.assertRaises(ValueError):
                    app.update(path,'email',json.dumps({**req,**change}),'3')
            with patch.object(app,'PRACTICE',True),self.assertRaises(ValueError):
                app.update(path,'email',json.dumps(req),'3')
            draft.assert_not_called()
            app.update(path,'email',json.dumps(req),'3')
            draft.assert_called_once_with(req['recipient'],[(base+' (2).pdf',second)],
                                          f'Medical Records - Darryl Test - {datetime.date.today().isoformat()}')
            data.update(name='Darryl / Test',id=v['id'],pid=v['pid'])
            updated=app.update(path,'save',json.dumps(data),'3')
            self.assertTrue(updated['visits'][0]['documents'][0]['filename'].startswith('Darryl _ Test - '))
            with self.assertRaises(ValueError):
                app.update(path,'email',json.dumps(req),'3')
            self.assertEqual(draft.call_count,1)
