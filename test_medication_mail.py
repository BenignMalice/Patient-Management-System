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
                dict(name='Paracetamol',strength='500 mg',used='1',prescribed='5',unit='tablets'),
                dict(name='Unlisted example',strength='1%',used='',prescribed='2.5',unit='mL')])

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
        for value in ('Synthetic Example','PAT-000001','MSS20261222.01R','22/12/2026','Paracetamol · 500 mg',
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

    def start_visit(self):
        v=self.submit(0)['visits'][0]
        self.visit.update(id=v['id'],pid=v['pid'])
        return v['id']

    def test_strength_correction(self):
        self.start_visit()
        self.assertTrue(self.dispatch())
        first,second=self.visit['medications']
        revised=[dict(first,strength='250 mg'),second]
        self.submit(1,medications=revised,editReason='Corrected package strength')
        self.assertTrue(self.dispatch())
        body=self.send.call_args.args[0]['body']
        for text in ('Corrected package strength','[Removed or replaced] Paracetamol · 500 mg',
                     '[Added or revised] Paracetamol · 250 mg'):
            self.assertIn(text,body)

    def test_corrections_sent_in_order_and_audited(self):
        key=self.start_visit()
        self.dispatch()
        changed=[dict(self.visit['medications'][0],prescribed='10')]
        with self.assertRaisesRegex(ValueError,'Explain why'):
            self.submit(1,medications=changed,editReason='   ')
        self.assertFalse(self.dispatch())
        self.actor['desk']='Manager'
        result=self.submit(1,medications=changed,editReason='Corrected prescription',comments='Never email',
                           recipient='other@example.org')
        self.assertTrue(result['medMail'][key].startswith('queued-update-'))
        self.assertNotIn('Corrected prescription',json.dumps(result))
        self.assertNotIn(b'Corrected prescription',self.path.read_bytes())
        self.submit(2,medications=[],treatmentChoices='Consult',editReason='Entry withdrawn')
        self.assertTrue(self.dispatch())
        first=self.send.call_args.args[0]
        self.assertEqual(first['recipient'],mail.MANAGER)
        self.assertEqual(first['subject'],'Medication summary - Synthetic Example - MSS20261222.01R - 22/12/2026 - UPDATE #1')
        for text in ('Corrected prescription','Previous medications:', 'Prescribed: 5 tablets',
                     'Revised medications:', 'Prescribed: 10 tablets','Unlisted example','PAT-000001'):
            self.assertIn(text,first['body'])
        self.assertIn('[Removed or replaced] Unlisted example',first['body'])
        self.assertIn('[Added or revised] Paracetamol',first['body'])
        for text in ('Never email','Private','Entry withdrawn'):
            self.assertNotIn(text,first['body'])
        self.assertTrue(self.dispatch())
        second=self.send.call_args.args[0]
        self.assertIn('Entry withdrawn',second['body'])
        self.assertIn('all medications removed',second['body'])
        self.assertNotIn('Unlisted example',second['body'])
        self.assertFalse(self.dispatch())
        self.assertEqual(self.send.call_count,3)
        import sqlite3
        from contextlib import closing
        with closing(sqlite3.connect(self.path)) as con:
            audit=[access.decode(r[0],app.crypt) for r in con.execute('SELECT content FROM activity')]
        sent=[r for r in audit if r['action']=='Medication update submitted to Outlook']
        self.assertEqual([r['reason'] for r in sent],['Corrected prescription','Entry withdrawn'])
        self.assertEqual(sent[0]['desk'],'Manager')
        self.assertEqual(sent[0]['patientName'],'Synthetic Example')
        self.assertIn('Prescribed: 5 tablets',sent[0]['changes'][0]['before'])
        self.assertIn('Prescribed: 10 tablets',sent[0]['changes'][0]['after'])
        self.assertIn(mail.MANAGER,sent[0]['target'])
        self.assertEqual(sent[1]['changes'][0]['after'],'')
        self.submit(3,editReason='Reinstated after review')
        self.assertTrue(self.dispatch())
        self.assertIn('Reinstated after review',self.send.call_args.args[0]['body'])

    def test_change_before_original_send(self):
        self.start_visit()
        self.submit(1,medications=[dict(self.visit['medications'][0],used='3')],editReason='Fixed early')
        self.dispatch()
        self.assertIn('Used: 3 tablets',self.send.call_args.args[0]['body'])
        self.assertFalse(self.dispatch())

    def test_update_waits_for_original_retry(self):
        key=self.start_visit()
        def edit_during_send(message):
            self.submit(1,medications=[],treatmentChoices='Consult',editReason='Removed during submission')
            self.assertFalse(self.dispatch())
            raise TimeoutError()
        self.send.side_effect=edit_during_send
        self.dispatch()
        self.assertFalse(self.dispatch())
        self.send.side_effect=None
        app.update(self.path,'medication-status',json.dumps(dict(visit=key,action='retry')),'2',actor=self.actor)
        self.dispatch()
        self.assertEqual(self.send.call_args_list[0],self.send.call_args_list[1])
        self.assertTrue(self.dispatch())
        self.assertIn('Removed during submission',self.send.call_args.args[0]['body'])
        self.assertFalse(self.dispatch())

    def test_uncertain_correction_blocks_later_edits(self):
        key=self.start_visit()
        self.dispatch()
        self.submit(1,medications=[dict(self.visit['medications'][0],unit='capsules')],editReason='Unit correction')
        self.send.side_effect=TimeoutError()
        self.dispatch()
        self.send.side_effect=None
        state=self.submit(2,editReason='Second correction')['medMail'][key]
        self.assertTrue(state.startswith('check-update-'))
        self.assertFalse(self.dispatch())
        request=dict(visit=key,status=state,action='retry')
        app.update(self.path,'medication-status',json.dumps(request),'3',actor=self.actor)
        self.dispatch()
        self.assertEqual(self.send.call_args_list[1],self.send.call_args_list[2])
        self.dispatch()
        self.assertIn('Second correction',self.send.call_args.args[0]['body'])
        self.assertFalse(self.dispatch())

    def test_reported_age_counts_toward_completion(self):
        result=self.submit(0,dob='',reportedAge='28')
        visit=result['visits'][0]
        self.assertTrue(mail.complete(result['patients'][visit['pid']],visit))
        self.assertTrue(self.dispatch())
