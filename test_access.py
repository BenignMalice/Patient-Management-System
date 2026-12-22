"""Role, attribution and session tests against a temporary register."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
import access
import app

class Access(TestCase):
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
        for action,sid in [('audit',self.owner),('audit',staff),('accounts',manager),('account',staff),
                           ('merge',staff),('backup-now',staff),('import',staff),('bootstrap','')]:
            with self.assertRaises(access.Denied):
                self.call(action,sid)
        actor=self.call('save',staff)
        db=app.update(self.path,'load',b'',None)
        visit=dict(name='Fictional',company='Example',country='',kind='Medical',date='2026-12-22',complaint='Private')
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
