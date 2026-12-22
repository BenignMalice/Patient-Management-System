import json
import tempfile
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch
from datetime import date
import app
import sitrep


class DailyTest(TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path=Path(tmp.name)/'register.sqlite'
        for mock in (patch.object(app,'crypt',lambda b,p:b[::-1]),patch.object(app,'PRACTICE',False)):
            mock.start()
            self.addCleanup(mock.stop)
        self.db=app.update(self.path,'load',b'',None)
        self.data=dict(name='Synthetic Patient',company='SLS',employee='A789',country='Somalia',
                       date='2025-01-01',kind='Medical',complaint='Headache',diagnosis='Confidential note')

    def run_action(self,action,**args):
        return app.update(self.path,action,json.dumps(args),str(self.db['version']))

    def add(self,**args):
        self.db=self.run_action('save',**{**self.data,**args})
        return self.db['visits'][-1]

    @patch('outlook.draft')
    def test_archive(self,draft):
        self.assertEqual(self.db['sitreps'][date.today().isoformat()],[])
        first=self.add()
        follow=self.add(pid=first['pid'],parent=first['id'],date='2025-01-02',complaint='Review')
        self.add(date='2025-01-02')
        self.db=self.run_action('load')
        self.assertEqual(len(self.db['sitreps']['2025-01-01']),1)
        self.run_action('email',sitrep='2025-01-02',recipient='other@example.org')
        recipient,files,subject,body=draft.call_args.args
        self.assertEqual((recipient,files,subject),(sitrep.MANAGER,[],'MSS SITREP - 02/01/2025'))
        for text in ('Total visits: 2','Follow-up visits: 1','1) Review | SLS | Somalia | Follow-up','2) Headache | SLS | Somalia'):
            self.assertIn(text,body)
        for text in ('Synthetic Patient','A789','Confidential note','PAT-',first['number']):
            self.assertNotIn(text,body)
        self.add(pid=first['pid'],id=follow['id'],date='2025-01-03',complaint='Recheck',editReason='Corrected visit date and complaint')
        self.assertEqual(len(self.db['sitreps']['2025-01-02']),1)
        self.assertEqual(self.db['sitreps']['2025-01-03'][0]['complaint'],'Recheck')
        self.assertNotIn(b'Headache',self.path.read_bytes())
        with self.assertRaises(ValueError):
            self.run_action('email',sitrep='1999-01-01')
        with patch.object(app,'PRACTICE',True),self.assertRaises(ValueError):
            self.run_action('email',sitrep='2025-01-02')
        draft.assert_called_once()

    def test_separate_numbering(self):
        self.add(kind='Dental',complaint='Toothache')
        self.add()
        self.add(kind='Dental',complaint='Filling')
        self.add(kind='Trauma',complaint='Sprain')
        _,body=sitrep.message(self.run_action('load'),'2025-01-01')
        self.assertIn('Total visits: 4',body)
        medical,dental=body.split('Dental visits: 2')
        self.assertIn('Medical visits: 2',medical)
        self.assertIn('1) Headache',medical)
        self.assertIn('2) Sprain',medical)
        self.assertIn('1) Toothache',dental)
        self.assertIn('2) Filling',dental)

    def test_temperatures(self):
        first=self.add()
        day=first['date']
        self.add(pid=first['pid'],parent=first['id'])
        for bad in [{'medFridgeAM':'NaN'},{'medLoggerPM':'1\n2'},{'unknown':'1'}]:
            with self.assertRaises(ValueError):
                self.run_action('temperatures',day=day,readings=bad)
        with self.assertRaises(ValueError):
            self.run_action('temperatures',day='1990-01-01',readings={})
        readings=dict(medFridgeAM='0',medFridgePM='2.0',medLoggerAM='-1.2',medLoggerPM='4',
                      bloodFridgeAM='5',bloodFridgePM='6',bloodLoggerAM='7',bloodLoggerPM='8')
        self.db=self.run_action('temperatures',day=day,readings=readings)
        self.add(date='2025-01-02')
        self.db=self.run_action('load')
        _,body=sitrep.message(self.db,day)
        for text in ('Medication fridge | 0 | 2.0','Medication logger | -1.2 | 4',
                     'Bloods fridge | 5 | 6','Bloods logger | 7 | 8','Medical follow-up visits: 1'):
            self.assertIn(text,body)
        self.assertEqual(sitrep.message(self.db,'2025-01-02')[1].count('Not recorded'),8)
        self.db=self.run_action('temperatures',day=day,readings={})
        self.assertEqual(sitrep.message(self.db,day)[1].count('Not recorded'),8)
