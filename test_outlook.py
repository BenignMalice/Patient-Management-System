import json
import tempfile
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch
import app

class CalendarTest(TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path=Path(tmp.name)/'register.sqlite'
        for mock in (patch.object(app,'crypt',lambda b,p:b),patch.object(app,'PRACTICE',False)):
            mock.start()
            self.addCleanup(mock.stop)
        self.data=dict(firstName='Ali',lastName='Example',company='SLS',kind='Medical',date='2026-03-10',
                       country='',complaint='Private detail',dob='1980-03-09',gender='Male',
                       followRequired='Yes',followDate='2026-03-17')

    def save(self,version):
        return app.update(self.path,'save',json.dumps(self.data),str(version))

    def test_validate(self):
        for k,bad in [('dob','2035-09-10'),('followDate',''),('followDate','2026-03-09')]:
            with patch.dict(self.data,{k:bad}),self.assertRaises(ValueError):
                self.save(0)

    @patch('outlook.send',return_value='work')
    def test_sync(self,send):
        d=self.save(0)
        v=d['visits'][0]
        self.assertTrue(v['calendarPending'])
        self.assertEqual(d['patients'][v['pid']]['gender'],'Male')
        self.data.update(editReason='Appointment changed',pid=v['pid'],id=v['id'])
        def sync(version):
            return app.update(self.path,'calendar',v['id'].encode(),str(version))
        send.side_effect=OSError()
        with self.assertRaises(OSError):
            sync(1)
        self.assertTrue(app.update(self.path,'load',b'',None)['visits'][0]['calendarPending'])
        send.side_effect=None
        sync(1)
        job=send.call_args.args[0]
        self.assertEqual(job['event'],dict(date='2026-03-17',name='Ali Example',number='MSS20260310.01R'))
        sync(1)
        self.assertEqual(send.call_count,2)
        self.data.update(followDate='2026-03-19',lastName='Corrected')
        self.save(1)
        sync(2)
        revised=send.call_args.args[0]
        self.assertEqual(job['id'],revised['id'])
        self.assertEqual(revised['store'],'work')
        self.assertEqual(revised['event']['date'],'2026-03-19')
        self.assertEqual(revised['event']['name'],'Ali Corrected')
        self.data['followRequired']='No'
        self.save(2)
        sync(3)
        self.assertIsNone(send.call_args.args[0]['event'])
        self.assertFalse(app.update(self.path,'load',b'',None)['visits'][0]['followDate'])

    def test_edit_while_syncing(self):
        v=self.save(0)['visits'][0]
        def edit(job):
            self.data.update(editReason='Appointment changed',pid=v['pid'],id=v['id'],followDate='2026-03-20')
            self.save(1)
            return 'work'
        with patch('outlook.send',side_effect=edit):
            self.assertFalse(app.update(self.path,'calendar',v['id'].encode(),'1')['ok'])
        current=app.update(self.path,'load',b'',None)['visits'][0]
        self.assertEqual(current['followDate'],'2026-03-20')
        self.assertTrue(current['calendarPending'])

    def test_practice(self):
        with patch.object(app,'PRACTICE',True):
            self.assertNotIn('calendarPending',self.save(0)['visits'][0])
