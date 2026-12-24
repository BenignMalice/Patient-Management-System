"""Role, attribution and session tests against a temporary register."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
import access
import app

class Access(TestCase):
    def test_procedure_permissions_and_history(self):
        manager=self.create('Manager','4171')
        staff=self.create('Staff','4172')
        command=dict(group='Laboratory',op='add',name='Test marker')
        with self.assertRaises(access.Denied):
            self.call('procedure-list',staff,**command)
        def edit(sid,version,**changes):
            return app.update(self.path,'procedure-list',json.dumps({**command,**changes}),
                              str(version),actor=self.call('save',sid))
        with self.assertRaises(ValueError):
            edit(staff,0)
        for bad in ['   ','None','a;b','DENGUE','--']:
            with self.assertRaises(ValueError):
                edit(manager,0,name=bad)
        added=edit(manager,0)
        self.assertIn('Test marker',added['procedureLists']['Laboratory'])
        with self.assertRaises(ValueError):
            edit(manager,0,op='remove')
        visit=dict(name='Example',company='CTG',country='',kind='Medical',date='2026-04-01',
                   complaint='Check',lab='Test marker',imaging='X-ray · Chest')
        app.update(self.path,'save',json.dumps(visit),'1',actor=self.call('save',staff))
        edit(self.owner,2,op='remove')
        edit(manager,3,group='X-ray',op='remove',name='Chest')
        edit(self.owner,4,group='Ultrasound',name='Chest')
        db=app.update(self.path,'load',b'',None,actor=self.call('load',staff))
        lists=db['procedureLists']
        self.assertNotIn('Test marker',lists['Laboratory'])
        self.assertNotIn('Chest',lists['X-ray'])
        self.assertIn('Chest',lists['Ultrasound'])
        self.assertEqual(db['visits'][0]['lab'],'Test marker')
        self.assertEqual(db['visits'][0]['imaging'],'X-ray · Chest')
        audit=self.call('audit',manager,term='Test marker')['rows']
        self.assertEqual([(r['action'],r['role']) for r in audit],
                         [('Removed list option','Admin'),('Added list option','Manager')])

    def test_staff_document_removal(self):
        staff=self.create('Staff','4701')
        manager=self.create('Manager','4702')
        actor=self.call('remove-document',staff)
        def update(action,version,data):
            payload=data if isinstance(data,bytes) else json.dumps(data)
            return app.update(self.path,action,payload,str(version),actor=actor)
        v=update('save',0,dict(name='Sample Person',company='CTG',country='',kind='Medical',
                               date='2026-04-01',complaint='Check'))['visits'][0]
        for n in range(1,4):
            db=update('attach',n,(v['id']+'|Laboratory results\n%PDF- synthetic '+str(n)).encode())
        docs=db['visits'][0]['documents']
        ids=[d['id'] for d in docs]
        update('lab-order',4,dict(pid=v['pid'],day=v['date'],ids=ids[::-1],confirmed=True))
        req=dict(pid=v['pid'],visit=v['id'],document=ids[1],editReason='Wrong visit')
        for change in (dict(pid='other'),dict(visit='other'),dict(document='missing'),dict(editReason='   '),dict(editReason='...'),dict(editReason=None)):
            with self.assertRaises(ValueError):
                update('remove-document',5,{**req,**change})
        with self.assertRaises(ValueError):
            update('remove-document',4,req)
        with patch.object(access,'record',side_effect=RuntimeError('Cannot write audit')):
            with self.assertRaises(RuntimeError):
                update('remove-document',5,req)
        self.assertIn(b'synthetic 2',update('document',5,ids[1].encode()))
        db=update('remove-document',5,req)
        self.assertEqual(db['labOrders'][v['pid']][v['date']],[ids[2],ids[0]])
        self.assertEqual([x['id'] for x in db['visits'][0]['documents']],[ids[0],ids[2]])
        with self.assertRaises(ValueError):
            update('document',6,ids[1].encode())
        with self.assertRaises(ValueError):
            update('remove-document',6,req)
        self.assertNotIn(ids[1],json.dumps(db))
        with self.assertRaises(access.Denied):
            self.call('audit',staff)
        for viewer in (manager,self.owner):
            entry,=self.call('audit',viewer,term='Removed document')['rows']
            self.assertEqual(entry['name'],'Staff')
            self.assertEqual(entry['reason'],'Wrong visit')
            self.assertEqual(entry['patientName'],'Sample Person')
            self.assertIn(v['number'],entry['target'])
            self.assertIn('01/04/2026',entry['target'])
            self.assertEqual(entry['changes'][0]['before'],docs[1]['filename'])
            self.assertEqual(entry['documentId'],ids[1])

    def setUp(self):
        tmp=TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path=Path(tmp.name)/'register.sqlite'
        self.gate=access.Gate()
        crypt=patch.object(app,'crypt',lambda b,protect:b[::-1])
        crypt.start()
        self.addCleanup(crypt.stop)
        self.owner=self.call('bootstrap',name='Owner',pin='0101')['session']

    def call(self,action,sid='',**data):
        actor,response=self.gate.check(self.path,app.crypt,'Standalone',action,sid,json.dumps(data))
        return response if actor is None else actor

    def create(self,role,pin):
        self.call('account',self.owner,op='create',name=role,role=role,pin=pin)
        return self.call('login',pin=pin)['session']

    def test_roles_and_records(self):
        staff=self.create('Staff','9876')
        manager=self.create('Manager','4532')
        with self.assertRaises(access.SessionExpired):
            self.call('load')
        for action,sid in [('audit',staff),('accounts',staff),('account',staff),
                           ('merge',staff),('backup-now',staff),('import',staff),('bootstrap','')]:
            with self.assertRaises(access.Denied):
                self.call(action,sid)
        actor=self.call('save',staff)
        db=app.update(self.path,'load',b'',None)
        visit=dict(name='Fictional',company='CTG',country='',kind='Medical',date='2026-12-22',complaint='Private')
        result=app.update(self.path,'save',json.dumps(visit).encode(),str(db['version']),actor=actor)
        self.assertNotIn('Staff',json.dumps(result))
        audit=self.call('audit',manager,term='MSS20261222')['rows']
        self.assertEqual([(r['name'],r['action']) for r in audit],[('Staff','Registered patient')])
        self.assertNotIn('Private',json.dumps(audit))
        self.assertNotIn('key',json.dumps(self.call('accounts',self.owner)))

    def test_disable_reset_change_and_logout(self):
        staff=self.create('Staff','0392')
        uid=self.call('accounts',self.owner)['users'][-1]['id']
        with self.assertRaises(access.Denied):
            self.call('change-pin',staff,current='4567',pin='8393')
        self.call('change-pin',staff,current='0392',pin='8393')
        second=access.Gate()
        def remote(action,sid=''):
            return second.check(self.path,app.crypt,'Manager',action,sid,b'{"pin":"8393"}')
        _,info=remote('login')
        self.call('account',self.owner,op='disable',id=uid)
        with self.assertRaises(access.SessionExpired):
            remote('load',info['session'])
        with self.assertRaises(access.Denied):
            remote('login')
        self.call('account',self.owner,op='reset',id=uid,pin='5321')
        with self.assertRaises(access.SessionExpired):
            self.call('load',staff)
        fresh=self.call('login',pin='5321')['session']
        self.call('logout',fresh)
        with self.assertRaises(access.SessionExpired):
            self.call('load',fresh)

    def test_manager_scope(self):
        manager=self.create('Manager','4029')
        self.call('account',manager,op='create',name='Nurse',role='Staff',pin='3082')
        staff=self.call('login',pin='3082')['session']
        users=self.call('accounts',manager)['users']
        self.assertEqual([u['role'] for u in users],['Staff'])
        with self.assertRaises(access.Denied):
            self.call('account',manager,op='create',name='Other',role='Manager',pin='1990')
        for u in self.call('accounts',self.owner)['users']:
            if u['role']!='Staff':
                for op in ('disable','reset'):
                    with self.assertRaises(access.Denied):
                        self.call('account',manager,op=op,id=u['id'],pin='1990')
        self.call('account',manager,op='disable',id=users[0]['id'])
        with self.assertRaises(access.SessionExpired):
            self.call('load',staff)
        entry=self.call('audit',self.owner,term='Disabled account')['rows'][0]
        self.assertEqual((entry['role'],entry['target']),('Manager','Nurse'))
        self.call('account',manager,op='reset',id=users[0]['id'],pin='9190')
        self.assertFalse(self.call('login',pin='9190')['audit'])

    def test_pin_checks(self):
        for pin in ['0101','abc1','12345','123']:
            with self.assertRaises(access.Denied):
                self.create('Staff',pin)
        for _ in range(5):
            with self.assertRaises(access.Denied):
                self.call('login',pin='0506')
        self.gate=access.Gate()
        with self.assertRaisesRegex(access.Denied,'Wait'):
            self.call('login',pin='0101')
        with patch('access.time.time',return_value=10**10):
            self.assertEqual(self.call('login',pin='0101')['user']['role'],'Admin')

    def test_edits_require_explanation_for_all_roles(self):
        staff=self.create('Staff','3164')
        manager=self.create('Manager','9353')
        visit=dict(firstName='Demo',lastName='Example',company='CTG',country='Kenya',
                   date='2026-03-02',complaint='Original complaint',kind='Medical')
        def save(sid,version,**changes):
            return app.update(self.path,'save',json.dumps({**visit,**changes}),str(version),actor=self.call('save',sid))
        original=save(staff,0)['visits'][0]
        visit.update(pid=original['pid'],id=original['id'])
        for sid in [staff,manager,self.owner]:
            for reason in [None,'   ','...','x'*501,False]:
                with self.assertRaisesRegex(ValueError,'Explain why'):
                    save(sid,1,editReason=reason,complaint='Changed')
        with self.assertRaisesRegex(ValueError,'Explain why'):
            save(staff,1,id='',parent=original['id'],lastName='Changed')
        with self.assertRaisesRegex(ValueError,'Explain why'):
            save(manager,1,id='',phone='123')
        current=app.update(self.path,'load',b'',None)
        self.assertEqual(current['version'],1)
        self.assertEqual(current['visits'][0]['complaint'],'Original complaint')
        self.assertFalse(self.call('audit',manager,term='Edited visit')['rows'])
        result=save(manager,1,firstName='Revised',complaint='Private update',editReason='  Corrected transcription  ',fields='fake')
        self.assertNotIn('Corrected transcription',json.dumps(result))
        rows=self.call('audit',self.owner,term='chief complaint')['rows']
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0]['fields'],'First name, Chief complaint')
        self.assertEqual(rows[0]['reason'],'Corrected transcription')
        self.assertEqual(rows[0]['role'],'Manager')
        self.assertEqual(rows[0]['patientName'],'Revised Example')
        self.assertEqual(rows[0]['changes'],[
            dict(field='First name',before='Demo',after='Revised',context=''),
            dict(field='Chief complaint',before='Original complaint',after='Private update',context='')])
        self.assertEqual(self.call('audit',manager,term='Original complaint')['rows'][0]['id'],rows[0]['id'])
        self.assertNotIn('Original complaint',json.dumps(result))
        self.assertNotIn('changes',result['visits'][0])
        self.assertNotIn(b'Original complaint',self.path.read_bytes())
        original_event=self.call('audit',manager,term='Demo Example')['rows'][0]
        self.assertEqual(original_event['patientName'],'Demo Example')
        self.assertEqual(original_event['action'],'Registered patient')
        with self.assertRaises(access.Denied):
            self.call('audit',staff,term='Original complaint')
        self.assertIn(original['number'],rows[0]['target'])
        save(staff,2,id='',parent=original['id'],firstName='Revised',phone='123',editReason='Updated contact')
        entry=self.call('audit',manager,term='Updated contact')['rows'][0]
        self.assertEqual(entry['fields'],'Phone number')
        self.assertEqual(entry['changes'][0]['before'],'')
        self.assertEqual(entry['changes'][0]['after'],'123')
        self.assertEqual(entry['action'],'Recorded follow-up')
        self.assertEqual(entry['role'],'Staff')
        save(self.owner,3,id='',firstName='Revised',phone='123')

    def test_lab_revision(self):
        actor=self.call('save',self.owner)
        def update(action,version,data):
            payload=data if isinstance(data,bytes) else json.dumps(data)
            return app.update(self.path,action,payload,str(version),actor=actor)
        v=update('save',0,dict(name='Example',country='',company='CTG',kind='Medical',
                               date='2026-04-01',complaint='Check'))['visits'][0]
        payload=(v['id']+'|Laboratory results\n').encode()+b'%PDF- fictional'
        doc=update('attach',1,payload)['visits'][0]['documents'][0]
        req=dict(pid=v['pid'],visit=v['id'],document=doc['id'],confirmed=True,
                 rows=[dict(test='Example',value='1',unit='',range='')])
        update('confirm-labs',2,req)
        req['rows'][0]['value']='2'
        with self.assertRaisesRegex(ValueError,'Explain why'):
            update('confirm-labs',3,req)
        update('confirm-labs',3,dict(req,editReason='Report rechecked'))
        entry=self.call('audit',self.owner,term='Report rechecked')['rows'][0]
        self.assertEqual(entry['fields'],'Lab result')
        self.assertEqual(entry['patientName'],'Example')
        self.assertEqual(entry['changes'],[dict(field='Lab result',before='1',after='2',context='Row 1 · Example')])
        self.call('view',self.owner,event='Opened patient',target=entry['target'].split(' · ')[0])
        self.assertEqual(self.call('audit',self.owner,term='Opened patient')['rows'][0]['patientName'],'Example')

    def test_history_is_a_snapshot(self):
        actor=self.call('save',self.owner)
        data=dict(firstName='Jane',lastName='Demo',company='CTG',country='',date='2026-03-02',
                  complaint='Test',kind='Medical',dob='1980-04-01')
        def write(version):
            return app.update(self.path,'save',json.dumps(data),str(version),actor=actor)
        v=write(0)['visits'][0]
        data.update(pid=v['pid'],id=v['id'],editReason='Spelling',firstName='Janet',dob='1980-04-02')
        write(1)
        data.update(firstName='Jean',dob='',editReason='Verified particulars')
        write(2)
        newer,older=self.call('audit',self.owner,term='Edited visit')['rows']
        self.assertEqual(older['patientName'],'Janet Demo')
        self.assertEqual(newer['patientName'],'Jean Demo')
        self.assertEqual(newer['changes'][0]['before'],older['changes'][0]['after'])
        self.assertEqual(older['changes'][0]['before'],'Jane')
        self.assertEqual(newer['changes'][1]['after'],'')
        self.assertEqual(self.call('audit',self.owner,term='01/04/1980')['rows'][0]['id'],older['id'])

    def test_treatment_choices_and_free_text(self):
        actor=self.call('save',self.owner)
        data=dict(name='Test Example',company='CTG',country='',date='2026-03-02',
                  complaint='Test',kind='Medical',treatment='IV; additional advice')
        def write(version):
            return app.update(self.path,'save',json.dumps(data),str(version),actor=actor)['visits'][0]
        v=write(0)
        data.update(id=v['id'],pid=v['pid'],treatmentChoices='Consult; Wound care')
        with self.assertRaisesRegex(ValueError,'Explain why'):
            write(1)
        data.update(editReason='Added treatment categories')
        revised=write(1)
        self.assertEqual(revised['treatment'],data['treatment'])
        self.assertEqual(revised['treatmentChoices'],'Consult; Wound care')
        data.update(treatmentChoices='IV; Dressings',treatment='Updated advice')
        write(2)
        entry=self.call('audit',self.owner,term='Treatment selections')['rows'][0]
        self.assertEqual([(c['field'],c['before'],c['after']) for c in entry['changes']],[
            ('Treatment, medications & advice','IV; additional advice','Updated advice'),
            ('Treatment selections','Consult; Wound care','IV; Dressings')])
        data.update(treatmentChoices='',treatment='Free text only')
        self.assertEqual(write(3)['treatmentChoices'],'')

    def test_medication_amounts_and_audit(self):
        actor=self.call('save',self.owner)
        data=dict(name='Test Example',company='CTG',country='',date='2026-03-02',
                  complaint='Test',kind='Medical',treatmentChoices='Medications')
        def write(version,rows):
            return app.update(self.path,'save',json.dumps(dict(data,medications=rows)),str(version),actor=actor)['visits'][0]
        med=dict(name='Other medication',strength='250 mg/5 mL',unit='mL',used='1.5',prescribed='')
        for rows in ([],[{k:v for k,v in med.items() if k!='strength'}],[dict(med,strength='')],
                     [dict(med,strength='250')],[dict(med,strength='mg')],[dict(med,used='')],[dict(med,used='-1')],[dict(med,used='0')],
                     [dict(med,name='')],[dict(med,unit='')],[dict(med,prescribed='NaN')]):
            with self.assertRaises(ValueError):
                write(0,rows)
        visit=write(0,[med])
        self.assertEqual(visit['medications'],[med])
        data.update(id=visit['id'],pid=visit['pid'])
        with self.assertRaisesRegex(ValueError,'Explain why'):
            write(1,[dict(med,prescribed='10')])
        data.update(editReason='Corrected quantity')
        write(1,[dict(med,prescribed='10')])
        entry=self.call('audit',self.owner,term='Corrected quantity')['rows'][0]
        self.assertEqual(entry['fields'],'Medications')
        self.assertEqual(entry['changes'][0]['before'],'Other medication · 250 mg/5 mL — Used: 1.5 mL')
        self.assertIn('Prescribed: 10 mL',entry['changes'][0]['after'])
        data.update(treatmentChoices='')
        with self.assertRaises(ValueError):
            write(2,[med])
        self.assertEqual(write(2,[])['medications'],[])

    def test_company_permissions_and_history(self):
        staff=self.create('Staff','0392')
        manager=self.create('Manager','4251')
        with self.assertRaises(access.Denied):
            self.call('company',staff)
        def write(sid,action='company',**data):
            version=app.update(self.path,'load',b'',None)['version']
            actor=self.call('save',sid)
            return app.update(self.path,action,json.dumps(data).encode(),str(version),actor=actor)
        visit=dict(name='Example',company='Test Group',country='',kind='Medical',date='2026-12-22',complaint='Test')
        with self.assertRaises(ValueError):
            write(staff,op='create',name='Test Group')
        response=write(staff,'save',**dict(visit,company='Staff Added'))
        self.assertNotIn('addedByStaff',response['companyProfiles']['Staff Added'])
        db=app.update(self.path,'load',b'',None,actor=self.call('load',manager))
        self.assertEqual(db['companyProfiles']['Staff Added']['addedByStaff'],'Staff')
        contact=dict(name='Office',email='office@example.test',roles=['Manager','Reports','Invoices'])
        write(manager,op='create',name='Test Group',contacts=[contact])
        with self.assertRaises(ValueError):
            write(manager,op='create',name=' TEST   group ')
        with self.assertRaises(ValueError):
            write(manager,op='edit',original='Test Group',name='Test Group',email='broken')
        db=write(staff,'save',**visit)
        self.assertNotIn('contacts',db['companyProfiles']['Test Group'])
        v=db['visits'][-1]
        with self.assertRaises(ValueError):
            write(staff,'requirements',company='Test Group',text='Test',contacts=[])
        with self.assertRaises(ValueError):
            write(staff,'requirements',company='Missing',text='Test')
        write(staff,'requirements',company='Test Group',text='Scan forms')
        db=write(manager,op='edit',original='Test Group',name='Test Group',contacts=[contact])
        self.assertEqual(db['companyProfiles']['Test Group']['requirements'],'Scan forms')
        self.assertEqual(db['companyProfiles']['Test Group']['contacts'][0]['roles'],contact['roles'])
        write(manager,op='edit',original='Test Group',name='Test Group',displayName='New Group',
              fullName='New Group Limited',email='private@example.test',contacts=[contact])
        public=app.update(self.path,'load',b'',None,actor=self.call('load',staff))
        self.assertEqual(public['companyProfiles']['Test Group'],dict(requirements='Scan forms',
                         displayName='New Group',fullName='New Group Limited'))
        with self.assertRaises(ValueError):
            write(manager,op='create',name='New Group Limited')
        write(self.owner,op='archive',original='Test Group')
        with self.assertRaises(ValueError):
            write(staff,'save',**visit)
        with self.assertRaises(ValueError):
            write(manager,op='delete',original='Test Group')
        with self.assertRaises(ValueError):
            write(manager,op='edit',original='Test Group',name='Other')
        db=write(staff,'save',**dict(visit,id=v['id'],pid=v['pid'],complaint='Updated',editReason='Correction'))
        self.assertEqual(db['visits'][-1]['number'],v['number'])
        write(manager,op='restore',original='Test Group')
        write(staff,'save',**visit)
        audit=self.call('audit',manager,term='Test Group')['rows']
        self.assertIn('Archived company',[r['action'] for r in audit])
        entry=next(r for r in audit if r['action']=='Updated document requirements')
        self.assertEqual(entry['role'],'Staff')
        self.assertEqual(entry['changes'][0]['after'],'Scan forms')
        self.assertEqual(entry['changes'][0]['before'],'')
        write(manager,op='create',name='Unused')
        db=write(self.owner,op='delete',original='Unused')
        self.assertNotIn('Unused',db['companyProfiles'])
        self.assertNotIn('Unused',db['companies'])

    def test_existing_staff_company_recovered_from_audit(self):
        from contextlib import closing
        import sqlite3
        staff=self.create('Staff','0162')
        actor=self.call('save',staff)
        visit=dict(name='Example',company='Earlier Office',country='',kind='Medical',date='2026-12-22',complaint='Test')
        version=app.update(self.path,'load',b'',None)['version']
        app.update(self.path,'save',json.dumps(visit).encode(),str(version),actor=actor)
        with closing(sqlite3.connect(self.path)) as con,con:
            row=con.execute('SELECT content FROM register WHERE id=1').fetchone()
            legacy=access.decode(row[0],app.crypt)
            legacy.pop('companyAlertsInitialized')
            legacy['companyProfiles']={'Earlier Office':{'requirements':'Scan forms'}}
            con.execute('UPDATE register SET content=? WHERE id=1',(access.encode(legacy,app.crypt),))
        manager=self.call('load',self.owner)
        db=app.update(self.path,'load',b'',None,actor=manager)
        self.assertEqual(db['companyProfiles'],{'Earlier Office':{'requirements':'Scan forms','addedByStaff':'Staff'}})
        with patch.object(app,'upgrade_company_alerts',side_effect=AssertionError('Repeated upgrade')):
            app.update(self.path,'load',b'',None,actor=manager)

    def test_reported_age_on_file(self):
        import datetime
        actor=self.call('save',self.owner)
        visit=dict(name='Demo',company='CTG',country='Kenya',date='2024-01-03',
                   complaint='Test',kind='Medical')
        def write(version,**fields):
            return app.update(self.path,'save',json.dumps({**visit,**fields}),str(version),actor=actor)
        with self.assertRaises(ValueError):
            write(0,reportedAge='-1')
        first=write(0,reportedAge='28',ageRecordedOn='2000-01-01')['visits'][0]
        pid=first['pid']
        next_visit=write(1,pid=pid,parent=first['id'])
        person=next_visit['patients'][pid]
        self.assertEqual((person['reportedAge'],person['ageRecordedOn']),('28',datetime.date.today().isoformat()))
        self.assertFalse(person['dob'])
        with self.assertRaisesRegex(ValueError,'Explain why'):
            write(2,pid=pid,reportedAge='29')
        write(2,pid=pid,reportedAge='0',editReason='Correct age')
        person=write(3,pid=pid,dob='2023-12-01',editReason='Verified birth date')['patients'][pid]
        self.assertNotIn('ageRecordedOn',person)
        self.assertNotIn('reportedAge',person)
        changes=self.call('audit',self.owner,term='Correct age')['rows'][0]['changes']
        self.assertIn(dict(field='Reported age',before='28',after='0',context=''),changes)

    def test_follow_up_attendance_and_rescheduling(self):
        from datetime import date,timedelta
        staff=self.create('Staff','0482')
        today=date.today()
        day=today.isoformat()
        later=(today+timedelta(days=2)).isoformat()
        visit=dict(name='Example',company='CTG',country='',date=day,kind='Medical',complaint='Example')
        def write(version,action='save',**data):
            actor=self.call(action,staff)
            return app.update(self.path,action,json.dumps(data),str(version),actor=actor)
        booking=write(0,**visit,followRequired='Yes',followDate=day)['visits'][0]
        key=booking['id']
        visit['pid']=booking['pid']
        db=write(1,**visit)
        self.assertNotIn('attendedVisit',db['visits'][0])
        def update(version,op,reason='Contacted patient',**extra):
            return write(version,'appointment',op=op,id=key,editReason=reason,**extra)
        with self.assertRaisesRegex(ValueError,'Explain why'):
            update(2,'miss','')
        self.assertTrue(update(2,'miss')['visits'][0]['missed'])
        self.assertFalse(update(3,'reopen')['visits'][0].get('missed'))
        update(4,'miss')
        moved=update(5,'move',date=later)
        self.assertEqual(len(moved['visits']),2)
        self.assertEqual(moved['visits'][0]['missedDates'],[day])
        self.assertEqual(moved['visits'][0]['followDate'],later)
        self.assertTrue(moved['visits'][0]['calendarPending'])
        with self.assertRaises(ValueError):
            update(6,'miss')
        with self.assertRaises(ValueError):
            write(6,**visit,parent=key,bookingDate=day)
        visit['date']=later
        saved=write(6,**visit,parent=key,bookingDate=later,followRequired='Yes',followDate=later)
        original,other,follow=saved['visits']
        self.assertEqual(original['attendedVisit'],follow['id'])
        self.assertEqual(follow['appointmentId'],key)
        self.assertNotIn('attendedVisit',follow)
        self.assertEqual(original['number'],follow['number'])
        with self.assertRaises(ValueError):
            update(7,'move',date=day)
        self.assertEqual(len(self.call('audit',self.owner,term='Follow-up attended')['rows']),1)
