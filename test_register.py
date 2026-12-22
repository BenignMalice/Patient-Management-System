import unittest
from register import empty, save, merge

class RegisterTest(unittest.TestCase):
    def setUp(self):
        self.db=empty()
    def add(self,**kwargs):
        data=dict(name='Example',company='ABC',country='',kind='Medical',date='2026-12-22',complaint='Example')
        save(self.db,{**data,**kwargs})
        return self.db['visits'][-1]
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

    def test_separate_names(self):
        v=self.add(firstName=' Mary Anne ',lastName=' de Silva ')
        p=self.db['patients'][v['pid']]
        self.assertEqual((p['firstName'],p['lastName'],p['name']),('Mary Anne','de Silva','Mary Anne de Silva'))
        self.add(pid=v['pid'],id=v['id'],firstName='Kim',lastName='')
        self.assertEqual(self.db['patients'][v['pid']]['name'],'Kim')
        with self.assertRaises(ValueError):
            self.add(firstName=' ',lastName='Smith')

    def test_link(self):
        a,b=self.add(),self.add()
        merge(self.db,dict(source=b['pid'],target=a['pid']))
        self.assertEqual(a['pid'],b['pid'])
        self.assertNotEqual(a['number'],b['number'])
