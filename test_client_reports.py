"""Monthly client report isolation and register integration with simulated encryption."""
import base64
from io import BytesIO
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import access
import app


def contents(data):
    with ZipFile(BytesIO(data)) as package:
        assert package.testzip() is None
        return ' '.join(ET.fromstring(package.read('word/document.xml')).itertext())


class Reports(TestCase):
    def setUp(self):
        self.path=Path(self.enterContext(TemporaryDirectory()))/'register.sqlite'
        self.enterContext(patch.object(app,'crypt',lambda b,p:b[::-1]))
        self.enterContext(patch.object(app,'PRACTICE',False))
        gate=access.Gate()
        _,owner=gate.check(self.path,app.crypt,'Standalone','bootstrap','',b'{"name":"Test","pin":"0101"}')
        self.actor,_=gate.check(self.path,app.crypt,'Standalone','save',owner['session'],b'')
        self.version=None
        self.call('load')
        self.report=dict(month='2026-12',client='SLS')
        self.first=self.add()
        self.values=dict(name='Report alias',employee='E01',kind='Medical',follow='No',notes='Review & verify <details>')

    def call(self,action,remote=False,**data):
        result=app.update(self.path,action,json.dumps(data).encode(),self.version,remote,self.actor)
        if isinstance(result,dict) and 'visits' in result:self.version=str(result['version'])
        return result

    def add(self,**kwargs):
        fields=dict(company='SLS',name='Fictional Smith',employee='E01',country='Kenya',
                    complaint='Private symptom',diagnosis='Private assessment',date='2026-12-03',kind='Medical')
        return self.call('save',**{**fields,**kwargs})['visits'][-1]

    def test_client_and_month(self):
        self.add(company='DOS',name='Other Client',employee='private code')
        self.add(name='Other Month',date='2026-11-30')
        self.add(company='CTG',name='Excluded')
        self.add(parent=self.first['id'],pid=self.first['pid'],date='2026-12-18')
        result=contents(self.call('client-word',**self.report))
        self.assertEqual(result.count(self.first['number']),2)
        for hidden in ['Other Client','Other Month','Excluded','Private']:self.assertNotIn(hidden,result)
        dos=contents(self.call('client-word',client='DOS',month='2026-12'))
        self.assertIn('Other Client',dos)
        for hidden in ['Fictional Smith','Employee no.','private code']:self.assertNotIn(hidden,dos)
        for client,month in [('DOS','2026-10'),('CTG','2026-12'),('SLS','2026-13')]:
            with self.assertRaises(ValueError):self.call('client-word',client=client,month=month)

    def test_override_and_refresh(self):
        req=dict(self.report,visit=self.first['id'],values=self.values)
        with self.assertRaises(ValueError):self.call('client-report',**req)
        with self.assertRaises(ValueError):self.call('client-report',**dict(req,client='DOS'),editReason='Test')
        self.call('client-report',**req,editReason='Spelling correction')
        self.call('client-report',**self.report,values={'notes':'Monthly review'},editReason='Review')
        original=self.call('load')
        self.assertEqual(original['patients'][self.first['pid']]['name'],'Fictional Smith')
        self.add(name='Later Entry')
        data=contents(self.call('client-word',**self.report))
        for value in ['Later Entry','Report alias','Monthly review','Review & verify <details>']:self.assertIn(value,data)
        self.add(id=self.first['id'],pid=self.first['pid'],company='DOS',editReason='Correct company')
        self.assertNotIn('Report alias',contents(self.call('client-word',**self.report)))
        self.assertNotIn('Report alias',contents(self.call('client-word',client='DOS',month='2026-12')))

    @patch('outlook.draft')
    def test_draft(self,draft):
        for bad in ['','bad','one@example.test;two@example.test']:
            with self.assertRaises(ValueError):self.call('email',recipient=bad,**self.report)
        args=dict(self.report,recipient='review@example.test')
        self.call('email',**args)
        recipient,files,subject,body=draft.call_args.args
        self.assertEqual(recipient,args['recipient'])
        self.assertEqual(files[0][0],'SLS-2026-12.docx')
        self.assertIn('Fictional Smith',contents(files[0][1]))
        remote=self.call('email',remote=True,**args)
        self.assertEqual(contents(base64.b64decode(remote['files'][0][1])),contents(files[0][1]))
        self.assertEqual(draft.call_count,1)
        with patch.object(app,'PRACTICE',True),self.assertRaises(ValueError):self.call('email',**args)
        self.version='0'
        with self.assertRaises(ValueError):self.call('email',**args)
