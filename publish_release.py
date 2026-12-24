"""Run on the publisher's machine only. Never ship the signing key."""
import argparse
from getpass import getpass
from hashlib import sha256
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from cryptography.hazmat.primitives import serialization as ser
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
import releases

def publish(destination, key, root, version, notes):
    files = {name: (root / name).read_bytes() for name in sorted(releases.REQUIRED)}
    raw = json.dumps(dict(version=version, notes=notes, schema=releases.SCHEMA,
                          files={name: sha256(body).hexdigest() for name, body in files.items()})).encode()
    with ZipFile(destination, 'x', ZIP_DEFLATED) as z:
        z.writestr('release.json', raw)
        z.writestr('release.sig', key.sign(raw))
        for name, body in files.items():
            z.writestr(name, body)
    releases.inspect(destination, public(key))

def public(key):
    return key.public_key().public_bytes(ser.Encoding.Raw, ser.PublicFormat.Raw)

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('key', type=Path)
    parser.add_argument('--init', action='store_true')
    args = parser.parse_args()
    root = Path(__file__).resolve().parent
    if args.key.resolve().is_relative_to(root):
        parser.error('Store the signing key outside the application tree.')
    password = getpass('Private key passphrase > ').encode()
    if args.init:
        if len(password) < 16 or password != getpass('Repeat passphrase > ').encode():
            parser.error('Use a matching passphrase of at least 16 characters.')
        key = Ed25519PrivateKey.generate()
        with args.key.open('xb') as dest:
            dest.write(key.private_bytes(ser.Encoding.PEM, ser.PrivateFormat.PKCS8, ser.BestAvailableEncryption(password)))
        with args.key.with_suffix('.pub').open('xb') as dest:
            dest.write(public(key))
    else:
        key = ser.load_pem_private_key(args.key.read_bytes(), password)
        if not isinstance(key, Ed25519PrivateKey):
            parser.error('Use the Ed25519 publisher key.')
        destination = Path('MSS-'+releases.VERSION+'.mssupdate')
        publish(destination, key, root, releases.VERSION, releases.NOTES)
        print(destination)
    print('Publisher SHA-256', sha256(public(key)).hexdigest())
