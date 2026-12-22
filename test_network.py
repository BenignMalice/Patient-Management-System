"""Network pilot integration checks on loopback only, with temporary identities."""
from contextlib import ExitStack
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from unittest import TestCase
from unittest.mock import patch
import json
import app
import network

def identity(root,role):
    root.mkdir()
    cert,key=network.generate(role,'127.0.0.1',b'fictional test password')
    (root/(role+'.pem')).write_bytes(cert)
    (root/'local.key').write_bytes(key)
    return cert

def connection(root,role,peer):
    return ('127.0.0.1','127.0.0.1',
            network.context(root,role,b'fictional test password',peer.decode()),network.fingerprint(peer))

class TwoPC(TestCase):
    def setUp(self):
        stack=ExitStack()
        self.addCleanup(stack.close)
        self.root=Path(stack.enter_context(TemporaryDirectory()))
        stack.enter_context(patch.object(app,'crypt',lambda b,p:b[::-1]))
        self.path=self.root/'register.sqlite'
        self.clinic=identity(self.root/'clinic','clinic')
        manager=identity(self.root/'manager','manager')
        self.host=stack.enter_context(network.Host(self.path,app.Handler,
            connection(self.root/'clinic','clinic',manager),0))
        Thread(target=self.host.serve_forever,daemon=True).start()
        stack.callback(self.host.shutdown)
        self.client=network.Manager(connection(self.root/'manager','manager',self.clinic),self.host.server_port)

    def test_manager(self):
        self.assertEqual(self.client.request('/load',b'',None)[0],401)
        gate=app.access.Gate()
        _,owner=gate.check(self.path,app.crypt,'Standalone','bootstrap','',b'{"name":"Owner","pin":"0102"}')
        gate.check(self.path,app.crypt,'Standalone','account',owner['session'],
                   b'{"op":"create","name":"Manager","role":"Manager","pin":"3290"}')
        code,data=self.client.request('/login',b'{"pin":"3290"}',None)
        self.assertEqual(code,200,data)
        sid=json.loads(data)['session']
        def request(path,payload,version):
            return self.client.request(path,payload,version,sid)
        db=app.update(self.path,'load',b'',None)
        version=str(db['version'])
        visit=dict(name='Example',company='ABC',country='',kind='Medical',date='2026-12-22',complaint='Check')
        code,data=request('/save',json.dumps(visit).encode(),version)
        self.assertEqual(code,200,data)
        manager=json.loads(data)
        self.assertEqual(manager['mode'],'Manager')
        self.assertEqual(manager['visits'][0]['number'],'MSS20261222.01')
        with self.assertRaisesRegex(ValueError,'Another window'):
            app.update(self.path,'save',json.dumps(visit),version)
        latest=app.update(self.path,'save',json.dumps(visit),str(manager['version']))
        self.assertEqual(request('/save',json.dumps(visit).encode(),str(manager['version']))[0],400)
        self.assertEqual(json.loads(request('/revision',b'',None)[1])['version'],latest['version'])
        code,data=request('/load',b'',None)
        self.assertEqual(json.loads(data)['visits'][-1]['number'],'MSS20261222.02')
        header=(latest['visits'][0]['id']+'|Medical Report\n').encode()
        raw=b'%PDF-1.7 synthetic'
        code,data=request('/attach',header+raw,str(latest['version']))
        self.assertEqual(code,200)
        doc=json.loads(data)['visits'][0]['documents'][0]
        self.assertEqual(request('/document',doc['id'].encode(),None),(200,raw))
        with patch.object(app.outlook,'draft') as draft:
            status,data=request('/email',b'{"sitrep":"2026-12-22"}',str(json.loads(data)['version']))
            self.assertEqual(status,200)
            draft.assert_not_called()
            network.draft_locally(data)
            draft.assert_called_once()

    def test_unpaired(self):
        identity(self.root/'other','manager')
        client=network.Manager(connection(self.root/'other','manager',self.clinic),self.host.server_port)
        with self.assertRaises(OSError):
            client.request('/load',b'',None)

    def test_address(self):
        for bad in ['0.0.0.0','127.0.0.1','8.8.8.8','::']:
            with self.assertRaises(ValueError):
                network.private_ip(bad)

    def test_pairing(self):
        clinic=self.root/'a'
        manager=self.root/'b'
        protect=lambda b,p:b[::-1]
        with patch('builtins.print'),patch('builtins.input',side_effect=['192.168.3.10','']):
            network.setup(clinic,'clinic',protect)
        with patch('builtins.print'),patch('builtins.input',side_effect=['192.168.3.11',str(clinic/'clinic.pem'),'MATCH']),patch('network.getpass',return_value='Test passphrase for setup'):
            network.setup(manager,'manager',protect)
        with patch('builtins.print'),patch('builtins.input',side_effect=[str(manager/'manager.pem'),'MATCH']):
            network.setup(clinic,'clinic',protect)
        with patch('network.getpass',return_value='Test passphrase for setup'):
            self.assertEqual(network.settings(manager,'manager',protect)[:2],('192.168.3.11','192.168.3.10'))
        self.assertEqual(network.settings(clinic,'clinic',protect)[:2],('192.168.3.10','192.168.3.11'))
        with patch('network.getpass',return_value='wrong'),self.assertRaises(network.ssl.SSLError):
            network.settings(manager,'manager',protect)
