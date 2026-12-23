"""Only synthetic visits and a mocked Outlook adapter. No external messages."""
import json
import tempfile
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch
import access
import app
import medication_mail as mail


class MedicationMail(TestCase):
    def setUp(self):
        self.path=Path(self.enterContext(tempfile.TemporaryDirectory()))/'register.sqlite'
        self.enterContext(patch.object(app,'crypt',lambda b,p:b[::-1]))
        self.enterContext(patch.object(app,'PRACTICE',False))
        self.send=self.enterContext(patch.object(app.outlook,'send_medication'))
        gate=access.Gate()
        _,owner=gate.check(self.path,app.crypt,'Standalone','bootstrap','',b'{"name":"Test","pin":"0101"}')
        self.actor,_=gate.check(self.path,app.crypt,'Standalone','save',owner['session'],b'')
        self.visit=dict(name='Synthetic Example',dob='1990-10-10',gender='Female',country='Kenya',
            company='SLS',employee='123',kind='Medical',date='2026-12-22',arrival='10:10',discharge='10:40',
            priority='2',complaint='Private complaint',diagnosis='Private diagnosis',consultant='Test',
            treatmentChoices='Medications',medications=[
                dict(name='Paracetamol',used='1',prescribed='5',unit='tablets'),
                dict(name='Unlisted example',used='',prescribed='2.5',unit='mL')])

    def submit(self,version,**changes):
        return app.update(self.path,'save',json.dumps({**self.visit,**changes}),str(version),actor=self.actor)

    def dispatch(self):
        return mail.dispatch(self.path,app.crypt)

    def test_complete_and_edit(self):
        saved=self.submit(0,recipient='other@example.org')
        v=saved['visits'][0]
        self.assertEqual(saved['medMail'][v['id']],'queued')
        self.assertTrue(self.dispatch())
        self.send.assert_called_once()
        msg=self.send.call_args.args[0]
        self.assertEqual(msg['recipient'],'dms.mia.somalia@mssteam.net')
        self.assertEqual(msg['subject'],'Medication summary - Synthetic Example - MSS20261222.01R - 22/12/2026')
        for value in ('Synthetic Example','PAT-000001','MSS20261222.01R','22/12/2026','Paracetamol',
                      'Used: 1 tablets','Prescribed: 5 tablets','Unlisted example','Prescribed: 2.5 mL'):
            self.assertIn(value,msg['body'])
        self.assertNotIn('Private',msg['body'])
        self.assertNotIn(b'Synthetic Example',self.path.read_bytes())
        saved=self.submit(1,id=v['id'],pid=v['pid'],comments='Another detail',editReason='Added note')
        self.assertEqual(saved['medMail'][v['id']],'submitted')
        self.assertFalse(self.dispatch())
        self.submit(2,pid=v['pid'],parent=v['id'])
        self.assertTrue(self.dispatch())
        self.assertEqual(self.send.call_count,2)

    def test_incomplete_and_cancelled(self):
        saved=self.submit(0,employee='')
        v=saved['visits'][0]
        self.assertEqual(saved['medMail'][v['id']],'waiting')
        self.assertFalse(self.dispatch())
        edit=dict(id=v['id'],pid=v['pid'],editReason='Completed record')
        self.submit(1,**edit)
        self.submit(2,**edit,medications=[],treatmentChoices='Consult')
        self.assertFalse(self.dispatch())
        self.send.assert_not_called()

    def test_completed_by_second_desk(self):
        saved=self.submit(0,discharge='')
        v=saved['visits'][0]
        self.actor['desk']='Manager'
        self.submit(1,id=v['id'],pid=v['pid'],editReason='Discharged')
        self.send.side_effect=lambda job:self.assertFalse(self.dispatch())
        self.assertTrue(self.dispatch())
        self.send.assert_called_once()

    def test_uncertain_outcome_requires_review(self):
        key=self.submit(0)['visits'][0]['id']
        self.send.side_effect=TimeoutError
        self.dispatch()
        self.assertFalse(self.dispatch())
        self.assertEqual(app.update(self.path,'revision',b'',None)['medMail'][key],'check')
        self.send.side_effect=None
        req=json.dumps(dict(visit=key,action='retry'))
        app.update(self.path,'medication-status',req,'1',actor=self.actor)
        with self.assertRaises(ValueError):
            app.update(self.path,'medication-status',req,'1',actor=self.actor)
        self.dispatch()
        self.assertEqual(self.send.call_count,2)

    def test_practice_and_no_meds(self):
        self.assertFalse(self.submit(0,treatmentChoices='Consult',medications=[])['medMail'])
        with patch.object(app,'PRACTICE',True):
            self.assertFalse(self.submit(1)['medMail'])
        self.assertFalse(self.dispatch())
        self.send.assert_not_called()
