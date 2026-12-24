"""Opt-in two-PC mode. Only the clinic opens the live register."""
from contextlib import closing
from datetime import datetime, timedelta, timezone
from getpass import getpass
import access
import base64
import hashlib
import http.client
import ipaddress
import json
from pathlib import Path
import secrets
import ssl
from http.server import ThreadingHTTPServer

PORT=8443
SUBNETS=tuple(map(ipaddress.ip_network,['10.0.0.0/8','172.16.0.0/12','192.168.0.0/16']))


def private_ip(value):
    addr=ipaddress.IPv4Address(value)
    if not any(addr in subnet for subnet in SUBNETS):
        raise ValueError('Enter an assigned private IPv4 address.')
    return str(addr)


def generate(role,address,password):
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes,serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.x509.oid import NameOID,ExtendedKeyUsageOID
    key=ec.generate_private_key(ec.SECP256R1())
    name=x509.Name([x509.NameAttribute(NameOID.COMMON_NAME,'MSS '+role)])
    usage=ExtendedKeyUsageOID.SERVER_AUTH if role=='clinic' else ExtendedKeyUsageOID.CLIENT_AUTH
    now=datetime.now(timezone.utc)
    cert=(x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key())
          .serial_number(x509.random_serial_number()).not_valid_before(now-timedelta(minutes=5))
          .not_valid_after(now+timedelta(days=365))
          .add_extension(x509.BasicConstraints(ca=False,path_length=None),critical=True)
          .add_extension(x509.SubjectAlternativeName([x509.IPAddress(ipaddress.ip_address(address))]),critical=False)
          .add_extension(x509.ExtendedKeyUsage([usage]),critical=False)
          .sign(key,hashes.SHA256()))
    return (cert.public_bytes(serialization.Encoding.PEM),
            key.private_bytes(serialization.Encoding.PEM,serialization.PrivateFormat.PKCS8,
                              serialization.BestAvailableEncryption(password)))


def fingerprint(pem):
    der=ssl.PEM_cert_to_DER_cert(pem.decode('ascii'))
    return hashlib.sha256(der).hexdigest().upper()


def setup(folder,role,protect):
    from cryptography import x509
    folder.mkdir(parents=True,exist_ok=True)
    other='manager' if role=='clinic' else 'clinic'
    if (folder/'pair.json').exists():
        raise ValueError('Already paired. Stop network mode and follow the re-pairing instructions first.')
    public=folder/(role+'.pem')
    if not public.exists():
        address=private_ip(input('Reserved Wi-Fi IPv4 address of THIS PC: ').strip())
        if role=='manager':
            password=getpass('Create a manager passphrase (at least 15 characters): ')
            if len(password)<15 or password!=getpass('Repeat passphrase: '):
                raise ValueError('Passphrases must match and have at least 15 characters.')
            password=password.encode()
        else:
            password=secrets.token_urlsafe(32).encode()
            (folder/'secret.bin').write_bytes(protect(password,True))
        cert,key=generate(role,address,password)
        (folder/'local.key').write_bytes(key)
        (folder/'address.txt').write_text(address)
        public.write_bytes(cert)
    print('Copy ONLY this public certificate to the other PC using an approved method:')
    print(public)
    print('Local certificate SHA-256:', fingerprint(public.read_bytes()))
    print('You can close now and run setup again after exchanging both public files.')
    path=input('Path of the '+other+' public PEM file (Enter to finish later): ').strip().strip('"')
    if not path:
        return
    peer=Path(path).read_bytes()
    cert=x509.load_pem_x509_certificate(peer)
    from cryptography.hazmat.primitives.serialization import Encoding
    peer=cert.public_bytes(Encoding.PEM)
    addr=cert.extensions.get_extension_for_class(x509.SubjectAlternativeName).value.get_values_for_type(x509.IPAddress)[0]
    own=private_ip((folder/'address.txt').read_text())
    remote=private_ip(str(addr))
    if own==remote or cert.subject.get_attributes_for_oid(x509.oid.NameOID.COMMON_NAME)[0].value!='MSS '+other:
        raise ValueError('Choose the public certificate of the other PC.')
    print('Other PC:',remote,'SHA-256:',fingerprint(peer))
    if input('Compare with the other screen. Type MATCH only if identical: ')!='MATCH':
        raise ValueError('Pairing cancelled.')
    (folder/'pair.json').write_text(json.dumps(dict(local=own,remote=remote,peer=peer.decode('ascii'))))
    print('Pairing saved. Finish pairing on both computers before starting network mode.')


def context(folder,role,password,peer):
    host=role=='clinic'
    ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER if host else ssl.PROTOCOL_TLS_CLIENT)
    ctx.minimum_version=ssl.TLSVersion.TLSv1_3
    ctx.verify_mode=ssl.CERT_REQUIRED
    ctx.verify_flags|=ssl.VERIFY_X509_PARTIAL_CHAIN
    ctx.load_verify_locations(cadata=peer)
    ctx.load_cert_chain(folder/(role+'.pem'),folder/'local.key',password=password)
    return ctx


def settings(folder,role,protect):
    config=json.loads((folder/'pair.json').read_text())
    password=(getpass('Manager passphrase: ').encode() if role=='manager'
              else protect((folder/'secret.bin').read_bytes(),False))
    return (private_ip(config['local']),private_ip(config['remote']),
            context(folder,role,password,config['peer']),fingerprint(config['peer'].encode()))


class Host(ThreadingHTTPServer):
    lan=True

    def __init__(self,path,handler,settings,port=PORT):
        address,self.allowed,self.tls,self.pin=settings
        self.gate=access.Gate()
        self.path=path
        super().__init__((address,port),handler)

    def verify_request(self,request,address):
        return address[0]==self.allowed

    def process_request_thread(self,request,address):
        try:
            request.settimeout(10)
            with self.tls.wrap_socket(request,server_side=True) as conn:
                if hashlib.sha256(conn.getpeercert(binary_form=True)).hexdigest().upper()!=self.pin:
                    return
                conn.settimeout(90)
                self.finish_request(conn,address)
        except OSError:
            pass
        finally:
            request.close()


class Manager:
    def __init__(self,settings,port=PORT):
        self.local,self.host,self.tls,self.pin=settings
        self.port=port

    def request(self,path,payload,version,session=''):
        # One request per connection. Never replay a possibly committed write.
        with closing(http.client.HTTPSConnection(self.host,self.port,timeout=90,context=self.tls,
                                                source_address=(self.local,0))) as conn:
            conn.connect()
            if hashlib.sha256(conn.sock.getpeercert(binary_form=True)).hexdigest().upper()!=self.pin:
                raise ssl.SSLError('Unexpected clinic certificate.')
            from releases import VERSION
            headers={'X-MSS-Version':VERSION,'X-Staff':session,'X-Version':version or '', 'X-MSS-Client':'manager-v1'}
            conn.request('POST',path,payload,headers)
            response=conn.getresponse()
            return response.status,response.read()


def draft_locally(payload):
    import outlook
    info=json.loads(payload)
    files=[(name,base64.b64decode(data,validate=True)) for name,data in info['files']]
    outlook.draft(info['recipient'],files,info['subject'],info['body'])
