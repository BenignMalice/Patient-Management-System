"""Store encrypted files separately from the visit index in the same SQLite database."""
import datetime
import io
import zipfile
import uuid
from register import require

LIMIT=15*1024*1024
CATEGORIES=('Examination notes','Doctor report','Laboratory results','Radiology report','Other')

def identify(data):
    if data.startswith(b'\xff\xd8\xff'):
        return 'jpg'
    if data.startswith(b'\x89PNG\r\n\x1a\n'):
        return 'png'
    if data.startswith(b'%PDF-'):
        return 'pdf'
    if data[:4]==b'RIFF' and data[8:12]==b'WEBP':
        return 'webp'
    if data[4:8]==b'ftyp' and data[8:12] in (b'heic',b'heix',b'mif1'):
        return 'heic'
    if data.startswith(b'PK\x03\x04'):
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                if 'word/document.xml' in z.namelist() and not any(x.lower().endswith('vbaproject.bin') for x in z.namelist()):
                    return 'docx'
        except zipfile.BadZipFile:
            pass
    raise ValueError('Choose a PDF, DOCX, JPEG, PNG, WebP or HEIC file.')

def attach(con,db,payload,crypt):
    header,_,data=payload.partition(b'\n')
    require(0<len(data)<=LIMIT and len(header)<256,'Choose a file up to 15 MB.')
    visit_id,category=header.decode('ascii').split('|')
    visit=next((v for v in db['visits'] if v['id']==visit_id),None)
    require(visit is not None and category in CATEGORIES,'Select a saved visit and document category.')
    doc=dict(id=uuid.uuid4().hex,category=category,ext=identify(data),size=len(data),
             created=datetime.datetime.now().isoformat(timespec='seconds'))
    con.execute('CREATE TABLE IF NOT EXISTS documents(id TEXT PRIMARY KEY, content BLOB NOT NULL)')
    con.execute('INSERT INTO documents VALUES(?,?)',(doc['id'],crypt(data,True)))
    visit.setdefault('documents',[]).append(doc)

def retrieve(con,db,key,crypt):
    require(any(doc['id']==key for v in db['visits'] for doc in v.get('documents',[])),'Unknown document.')
    row=con.execute('SELECT content FROM documents WHERE id=?',(key,)).fetchone()
    require(row is not None,'Document missing.')
    return crypt(row[0],False)
