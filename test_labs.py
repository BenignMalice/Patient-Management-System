import unittest
from documents import confirm_labs

class LabTest(unittest.TestCase):
    def setUp(self):
        self.doc={'id':'report','category':'Laboratory results'}
        self.db={'visits':[dict(pid='p',id='v',documents=[self.doc])],'log':[]}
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
