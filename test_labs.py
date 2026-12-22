import unittest
from documents import confirm_labs,confirm_lab_order

class LabTest(unittest.TestCase):
    def setUp(self):
        self.doc={'id':'report','category':'Laboratory results'}
        self.db={'visits':[dict(pid='p',id='v',date='2026-01-02',documents=[self.doc])],'log':[]}
        self.row=dict(test='WBC',value='7.50',unit='10³/µL',range='4-11')
        self.data=dict(pid='p',visit='v',document='report',rows=[self.row],confirmed=True)

    def test_review(self):
        for change in (dict(pid='other'),dict(visit='other'),dict(document='other'),
                       dict(confirmed=False),dict(rows=[]),dict(rows=[dict(self.row,value='')])):
            with self.assertRaises(ValueError):
                confirm_labs(self.db,{**self.data,**change})
        self.assertNotIn('labs',self.doc)
        self.doc['category']='Other'
        with self.assertRaises(ValueError):
            confirm_labs(self.db,self.data)

    def test_correction(self):
        confirm_labs(self.db,self.data)
        confirm_labs(self.db,dict(self.data,rows=[dict(self.row,value='7.51')]))
        self.assertEqual(self.doc['labs']['rows'][0]['value'],'7.51')
        self.assertEqual(self.db['log'][0]['previousLabs']['rows'][0]['value'],'7.50')

    def test_same_day_order(self):
        day='2026-01-02'
        def add(key,pid='p',date=day):
            self.db['visits'].append(dict(id=key,pid=pid,date=date,
                documents=[dict(id=key,category='Laboratory results')]))
        add('other',pid='q')
        add('tomorrow',date='2026-01-03')
        confirm_labs(self.db,self.data)
        add('second')
        def order(ids):
            confirm_lab_order(self.db,dict(pid='p',day=day,ids=ids,confirmed=True))
        for bad in (['report'],['report','report'],['report','other'],['second','tomorrow']):
            with self.assertRaises(ValueError):
                order(bad)
        with self.assertRaises(ValueError):
            confirm_labs(self.db,self.data)
        order(['second','report'])
        confirm_labs(self.db,self.data)
        add('third')
        with self.assertRaises(ValueError):
            confirm_labs(self.db,self.data)
        order(['second','third','report'])
        self.assertEqual(self.db['labOrders']['p'][day],['second','third','report'])
        self.assertEqual(self.db['log'][-1]['previousLabOrder'],['second','report'])
