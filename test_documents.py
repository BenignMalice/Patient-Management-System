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
    def test_mixed_attachments_are_atomic(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(app,'crypt',lambda b,encrypt:b[::-1]):
            path=Path(tmp)/'register.sqlite'
            visit=app.update(path,'save',json.dumps(dict(name='Example',company='SLS',kind='Medical',
                             date='2026-10-10',complaint='Check',country='')),'0')['visits'][0]
            def batch(files):
                meta=dict(visit={'id':visit['id']},files=[dict(ext=ext,size=len(data),category='Other') for ext,data in files])
                return json.dumps(meta).encode()+b'\n'+b''.join(data for ext,data in files)
            files=[('txt',b'Visit notes'),('csv',b'Name,Value\nExample,23'),('pdf',b'%PDF-1.7 synthetic')]
            with self.assertRaises(ValueError):
                app.update(path,'attach',batch(files+[('xlsx',b'%PDF- wrong extension')]),'1')
            saved=app.update(path,'attach',batch(files),'1')['visits'][0]['documents']
            self.assertEqual([doc['ext'] for doc in saved],['txt','csv','pdf'])
            for doc,(ext,data) in zip(saved,files):
                self.assertTrue(doc['filename'].endswith('.'+ext))
                self.assertEqual(app.update(path,'document',doc['id'].encode(),None),data)

    def test_excel_containers(self):
        import io,zipfile
        for ext,part in [('xlsx','xml'),('xlsb','bin')]:
            data=io.BytesIO()
            with zipfile.ZipFile(data,'w') as archive:
                archive.writestr('xl/workbook.'+part,b'workbook')
                archive.writestr('xl/worksheets/sheet1.'+part,b'sheet')
            self.assertEqual(documents.identify(data.getvalue()),ext)
            with zipfile.ZipFile(data,'a') as archive:
                archive.writestr('xl/vbaProject.bin',b'placeholder')
            with self.assertRaises(ValueError):
                documents.identify(data.getvalue())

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
            data.update(pid=v['pid'],id=v['id'],complaint='Corrected',editReason='Corrected complaint')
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
            for ack in (None,False,'false'):
                with self.assertRaisesRegex(ValueError,'ROMIF'):
                    app.update(path,'email',json.dumps(dict(req,acknowledgeNoRomif=ack)),'3')
            req['acknowledgeNoRomif']=True
            draft.assert_not_called()
            app.update(path,'email',json.dumps(req),'3')
            draft.assert_called_once_with(req['recipient'],[(base+' (2).pdf',second)],
                                          f'Medical Records - Darryl Test - {datetime.date.today():%d/%m/%Y}')
            data.update(name='Darryl / Test',editReason='Spelling correction',id=v['id'],pid=v['pid'])
            updated=app.update(path,'save',json.dumps(data),'3')
            self.assertTrue(updated['visits'][0]['documents'][0]['filename'].startswith('Darryl _ Test - '))
            with self.assertRaises(ValueError):
                app.update(path,'email',json.dumps(req),'3')
            self.assertEqual(draft.call_count,1)
            db=app.update(path,'attach',(v['id']+'|ROMIF\n').encode()+first,'4')
            romif=db['visits'][0]['documents'][-1]
            self.assertTrue(romif['filename'].endswith(' - ROMIF.pdf'))
            del req['acknowledgeNoRomif']
            with self.assertRaisesRegex(ValueError,'ROMIF'):
                app.update(path,'email',json.dumps(req),'5')
            req['ids'].append(romif['id'])
            app.update(path,'email',json.dumps(req),'5')
            self.assertEqual(draft.call_args.args[1][-1],(romif['filename'],first))

    def test_section_uploads_atomic(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(app,'crypt',lambda b,p:b[::-1]):
            path=Path(tmp)/'register.sqlite'
            data=dict(name='Test Case',company='ABC',kind='Medical',date='2026-12-22',complaint='Check',country='')
            def save_batch(version,files):
                meta=dict(visit=data,files=[dict(category=k,size=len(b)) for k,b in files])
                payload=json.dumps(meta).encode()+b'\n'+b''.join(b for k,b in files)
                return app.update(path,'save-files',payload,str(version))
            labs=[('Laboratory results',b'%PDF- first'),('Laboratory results',b'%PDF- second')]
            with self.assertRaises(ValueError):
                save_batch(0,labs+[('Radiology report',b'bad')])
            self.assertNotIn(b'%PDF- first',path.read_bytes())
            d=save_batch(0,labs)
            v=d['visits'][0]
            self.assertEqual(v['number'],'MSS20261222.01')
            self.assertEqual(len(v['documents']),2)
            self.assertIn('(2).pdf',v['documents'][1]['filename'])
            data.update(pid=v['pid'],parent=v['id'])
            with self.assertRaises(ValueError):
                save_batch(1,[('Follow-up',b'%PDF- follow')])
            d=save_batch(1,[('Examination notes',b'%PDF- follow')])
            data.update(id=v['id'],parent='')
            with self.assertRaisesRegex(ValueError,'Explain why'):
                save_batch(2,[('Radiology report',b'%PDF- image')])
            data['editReason']='Added radiology report'
            d=save_batch(2,[('Radiology report',b'%PDF- image')])
            original,follow=d['visits']
            self.assertEqual(len(original['documents']),3)
            self.assertEqual(len(follow['documents']),1)
            self.assertEqual(follow['number'],original['number'])
            self.assertEqual(app.update(path,'document',original['documents'][2]['id'].encode(),None),b'%PDF- image')
