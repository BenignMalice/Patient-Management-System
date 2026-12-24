import unittest
from register import empty, save, merge, company_edit, aliases

class RegisterTest(unittest.TestCase):
    def setUp(self):
        self.db=empty()
    def add(self,**kwargs):
        data=dict(name='Example',company='ABC',country='',kind='Medical',date='2026-12-22',complaint='Example')
        save(self.db,{**data,**kwargs})
        return self.db['visits'][-1]
    def test_legacy_stock_survives_edit(self):
        visit=self.add()
        self.assertNotIn('stock',visit)
        visit['stock']='Yes'
        updated=self.add(pid=visit['pid'],id=visit['id'],comments='Updated')
        self.assertEqual(updated['stock'],'Yes')

    def test_none_investigations(self):
        visit=self.add(lab='None',imaging='X-ray · Chest')
        self.assertEqual(visit['lab'],'None')
        self.assertEqual(visit['imaging'],'X-ray · Chest')
        visit=self.add(lab='',imaging='none')
        self.assertEqual(visit['lab'],'')
        self.assertEqual(visit['imaging'],'None')
        for field in ('lab','imaging'):
            with self.assertRaisesRegex(ValueError,'None cannot'):
                self.add(**{field:'None; Example'})

    def test_contacts(self):
        v=self.add(email=' test@example.org ',phone=' +44 0123 ')
        pid=v['pid']
        self.add(pid=pid,parent=v['id'])
        self.assertEqual(self.db['patients'][pid]['phone'],'+44 0123')
        self.assertEqual(self.db['patients'][pid]['email'],'test@example.org')
        with self.assertRaises(ValueError):
            self.add(pid=pid,email='invalid')
        self.add(pid=pid,id=v['id'],phone='00123',email='')
        self.assertEqual(self.db['patients'][pid]['phone'],'00123')
        self.assertEqual(self.db['patients'][pid]['email'],'')
    def test_renamed_company_keeps_numbering(self):
        prior=self.add(company='SLS')
        company_edit(self.db,dict(op='edit',original='SLS',name='SLS',displayName='Sample',
                                  fullName='Sample Logistics Services'))
        dental=self.add(company='sample logistics services',kind='Dental')
        medical=self.add(company='Sample')
        self.assertEqual([v['company'] for v in (prior,dental,medical)],['SLS']*3)
        self.assertEqual(dental['number'],'MSS20261222.02RD')
        self.assertEqual(medical['number'],'MSS20261222.03R')

    def test_aliases_without_numbers(self):
        people={i:dict(name='Example '+str(i)) for i in range(300)}
        people[300]=dict(name='Example 8')
        aliases(dict(patients=people,visits=[]))
        self.assertEqual(people[8]['name'],'Mateo Alder')
        self.assertEqual(people[8],people[300])
        self.assertEqual(len({p['name'] for p in people.values()}),300)
        for p in people.values():
            self.assertEqual(p['name'],p['firstName']+' '+p['lastName'])
            self.assertNotRegex(p['name'],r'\d')

    def test_shared_medication_catalogue(self):
        def med(strength):
            return dict(name='Example',strength=strength,used='1',prescribed='',unit='tablet')
        v=self.add(treatmentChoices='Medications',medications=[med('20 mg'),med('10 mg')])
        self.add(pid=v['pid'],id=v['id'],treatmentChoices='Medications',medications=[med('20mg')])
        self.assertEqual(self.db['medicationCatalogue'],[dict(name='Example',strength='20 mg'),dict(name='Example',strength='10 mg')])
        with self.assertRaises(ValueError):
            self.add(treatmentChoices='Medications',medications=[med('')])
        self.assertEqual(len(self.db['medicationCatalogue']),2)

    def test_historical_medication_strength(self):
        old=self.add()
        old.update(treatmentChoices='Medications',medications=[dict(name='Example',used='2',prescribed='',unit='tablets')])
        updated=self.add(pid=old['pid'],id=old['id'],comments='Corrected')
        self.assertNotIn('strength',updated['medications'][0])
        with self.assertRaises(ValueError):
            self.add(pid=old['pid'],id=old['id'],medications=[dict(old['medications'][0],used='3')])

    def test_numbers(self):
        for i,(company,kind,suffix) in enumerate([('ABC','Medical',''),('sls','Medical','R'),(' SLS ','Dental','RD'),('DOS','Trauma','E'),('DOS','Dental','ED'),('ABC','Dental','')],1):
            v=self.add(company=company,kind=kind)
            self.assertEqual(v['number'],f'MSS20261222.0{i}'+suffix)
        for i in range(94):
            v=self.add()
        self.assertEqual(v['number'],'MSS20261222.100')
    def test_follow(self):
        v=self.add(company='DOS')
        for day in ('2026-12-22','2026-12-23'):
            f=self.add(pid=v['pid'],parent=v['id'],date=day)
            self.assertEqual(f['number'],v['number'])
        self.assertEqual(self.add(pid=v['pid'],complaint='Other')['number'],'MSS20261222.02')
        self.assertEqual(self.add(date='2026-12-23')['number'],'MSS20261223.01')
        self.add(id=v['id'],pid=v['pid'],name='Correction')
        self.assertEqual(v['number'],'MSS20261222.01E')
        self.assertEqual(self.db['patients'][v['pid']]['name'],'Correction')
        self.assertEqual(len(self.db['visits']),5)
    def test_companies(self):
        v=self.add(company='  North   Star ')
        self.assertEqual(self.add(company='NORTH STAR')['company'],'North Star')
        self.add(company='Other',pid=v['pid'],id=v['id'])
        self.assertEqual(self.db['companies'],['CTG','DOS','North Star','Other','SLS'])
        with self.assertRaises(ValueError):
            self.add(company='   ')

    def test_entry_formatting(self):
        visit=self.add(firstName='éva-marie',lastName="o’neill McDonald",company='north MSS services',
                       email='Eva+Work@EXAMPLE.org',complaint='left arm')
        patient=self.db['patients'][visit['pid']]
        self.assertEqual(patient['name'],'Éva-Marie O’Neill McDonald')
        self.assertEqual(patient['email'],'eva+work@example.org')
        self.assertEqual(visit['company'],'North MSS Services')
        self.assertEqual(visit['complaint'],'left arm')
        patient.update(name='Éva-Marie de Silva',lastName='de Silva',email='Legacy@Example.org')
        self.add(pid=visit['pid'],firstName='Éva-Marie',lastName='de Silva',email=patient['email'])
        saved=self.db['patients'][visit['pid']]
        self.assertEqual((saved['name'],saved['email']),('Éva-Marie de Silva','Legacy@Example.org'))

    def test_separate_names(self):
        v=self.add(firstName=' Mary Anne ',lastName=' de Silva ')
        p=self.db['patients'][v['pid']]
        self.assertEqual((p['firstName'],p['lastName'],p['name']),('Mary Anne','De Silva','Mary Anne De Silva'))
        self.add(pid=v['pid'],id=v['id'],firstName='Kim',lastName='')
        self.assertEqual(self.db['patients'][v['pid']]['name'],'Kim')
        with self.assertRaises(ValueError):
            self.add(firstName=' ',lastName='Smith')

    def test_link(self):
        a,b=self.add(),self.add()
        merge(self.db,dict(source=b['pid'],target=a['pid']))
        self.assertEqual(a['pid'],b['pid'])
        self.assertNotEqual(a['number'],b['number'])

    def test_permanent_numbers(self):
        a=self.add()
        pid=a['pid']
        self.add(pid=pid,parent=a['id'],date='2026-12-23')
        self.add(pid=pid,complaint='Another problem')
        self.add(pid=pid,id=a['id'],name='New name',patientNumber='PAT-999999')
        self.assertEqual(self.db['patients'][pid]['patientNumber'],'PAT-000001')
        self.assertEqual(len(set(v['number'] for v in self.db['visits'])),2)
        b=self.add(date='2026-12-24')['pid']
        c=self.add()['pid']
        merge(self.db,dict(source=c,target=b))
        merge(self.db,dict(source=b,target=pid))
        self.add(pid=pid,name='Correction')
        self.assertEqual(self.db['patients'][pid]['formerNumbers'],['PAT-000002','PAT-000003'])
        d=self.add()['pid']
        self.assertEqual(self.db['patients'][d]['patientNumber'],'PAT-000004')

    def test_existing_register_upgrade(self):
        import json,sqlite3,tempfile
        from pathlib import Path
        from unittest.mock import patch
        from contextlib import closing
        import app
        self.add()
        self.add()
        original=self.db['visits'].copy()
        self.db.pop('lastPatientNumber')
        for person in self.db['patients'].values():
            person.pop('patientNumber')
        with tempfile.TemporaryDirectory() as tmp, patch.object(app,'crypt',lambda b,p:b):
            path=Path(tmp)/'register.sqlite'
            with closing(sqlite3.connect(path)) as con,con:
                con.execute('CREATE TABLE register(id INTEGER PRIMARY KEY, content BLOB)')
                con.execute('INSERT INTO register VALUES(1,?)',(json.dumps(self.db).encode(),))
            first=app.update(path,'load',b'',None)
            self.assertEqual(first['visits'],original)
            self.assertEqual(first['lastPatientNumber'],2)
            self.assertEqual(first,app.update(path,'load',b'',None))

    def test_shared_diagnosis_terms(self):
        visit=self.add(diagnosis='Example  syndrome\nPrivate text',newDiagnosisTerms=['Example syndrome'])
        self.assertEqual(self.db['diagnosisTerms'],['Example syndrome'])
        self.add(diagnosis='EXAMPLE SYNDROME',newDiagnosisTerms=['EXAMPLE SYNDROME'])
        self.add(pid=visit['pid'],id=visit['id'],diagnosis='New term',newDiagnosisTerms=['New term'])
        self.assertEqual(self.db['diagnosisTerms'],['Example syndrome','New term'])
        for extra in [dict(complaint='',diagnosis='Rejected'),dict(diagnosis='Different')]:
            with self.assertRaises(ValueError):
                self.add(**extra,newDiagnosisTerms=['Rejected'])
        self.assertNotIn('Rejected',self.db['diagnosisTerms'])

    def test_shared_symptom_in_middle_of_list(self):
        self.add(complaint='Fever, dry mouth and headache',newSymptomTerms=['Dry mouth'])
        self.assertEqual(self.db['symptomTerms'],['Dry mouth'])

    def test_shared_symptoms_exclude_visit_details(self):
        self.add(complaint='Headache; Dry mouth for two days',newSymptomTerms=['Dry mouth'])
        self.add(complaint='dry mouth, mild',newSymptomTerms=['dry mouth'])
        self.add(complaint='Private symptom')
        self.assertEqual(self.db['symptomTerms'],['Dry mouth'])
        for term in ['Unrelated','Dry','Dry mouth; Fever','']:
            with self.assertRaises(ValueError):
                self.add(complaint='Dryness',newSymptomTerms=[term])
        with self.assertRaises(ValueError):
            self.add(complaint='Flushing',newSymptomTerms=['Flushing'],date='bad')
        self.assertEqual(self.db['symptomTerms'],['Dry mouth'])

    def test_follow_up_links_selected_visit_only(self):
        root=self.add(complaint='Cough',diagnosis='First assessment')
        pid=root['pid']
        other=self.add(pid=pid,complaint='Toothache')
        second=self.add(pid=pid,parent=root['id'],complaint='Improving',date='2026-12-24')
        third=self.add(pid=pid,parent=second['id'],complaint='Resolved',date='2026-12-25')
        self.assertEqual(second['previousVisitId'],root['id'])
        self.assertEqual(third['previousVisitId'],second['id'])
        self.assertEqual(third['number'],root['number'])
        self.assertNotIn('previousVisitId',other)
        self.assertEqual(third['diagnosis'],'')
        self.assertEqual(third['complaint'],'Resolved')
        with self.assertRaises(ValueError):
            self.add(pid=pid,id=third['id'],date='2026-12-23')
        with self.assertRaises(ValueError):
            self.add(pid=pid,id=second['id'],date='2026-12-26')
