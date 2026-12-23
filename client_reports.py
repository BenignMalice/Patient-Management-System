"""Monthly client drafts. Only report overrides are persisted in the encrypted register."""
import calendar
import datetime
import io
import re
import zipfile
from xml.sax.saxutils import escape

import access
from register import require


def key(data):
    client,month=data.get('client'),data.get('month')
    require(client in ('SLS','DOS') and isinstance(month,str) and
            re.fullmatch(r'[1-9]\d{3}-(0[1-9]|1[0-2])',month),'Select SLS or DOS and a valid month.')
    return client+'-'+month


def members(db,data):
    scope=key(data)
    return sorted((v for v in db['visits'] if v['company'].strip().upper()+'-'+v['date'][:7]==scope),
                  key=lambda v:(v['date'],v.get('arrival') or '99:99'))


def original(db,v,client):
    fields=dict(name=db['patients'][v['pid']]['name'],kind=v['kind'],
                follow='Yes' if v['follow'] else 'No',notes='')
    if client=='SLS':
        fields['employee']=v.get('employee','')
    return fields


def save(db,data):
    scope=key(data)
    profile=db.setdefault('clientReports',{}).setdefault(scope,{'rows':{},'notes':''})
    vid=data.get('visit')
    changes=[]
    info={}
    if vid:
        visit=next((v for v in members(db,data) if v['id']==vid),None)
        require(visit,'Visit no longer belongs to this report. Reopen the report.')
        base=original(db,visit,data['client'])
        prior=profile['rows'].get(vid,{})
        info['patientName']=base['name']
    else:
        base={'notes':''}
        prior={'notes':profile['notes']}
    values=data.get('values')
    require(isinstance(values,dict) and values.keys()==base.keys(),'Check the report fields.')
    overrides={}
    for field,default in base.items():
        value=values[field]
        require(isinstance(value,str) and len(value)<=(3000 if field=='notes' else 500)
                and all(c.isprintable() or c=='\n' for c in value),'Check report text and length.')
        value=value.strip()
        if field in ('name','kind'):
            require(value,'Enter the name and visit type.')
        if field=='follow':
            require(value in ('Yes','No'),'Check follow-up status.')
        if value!=default:
            overrides[field]=value
        previous=prior.get(field,default)
        if previous!=value:
            changes.append(access.change(field.title(),previous,value))
    info.update(access.explanation(data,changes))
    if vid:
        if overrides:
            profile['rows'][vid]=overrides
        else:
            profile['rows'].pop(vid,None)
    else:
        profile['notes']=values['notes'].strip()
    return scope+(' · '+visit['number'] if vid else ''),info


def report(db,data):
    scope=key(data)
    client,month=data['client'],data['month']
    period=datetime.date.fromisoformat(month+'-01')
    title=f'{client} monthly visit report'
    subtitle=f'{calendar.month_name[period.month]} {period.year}'
    profile=db.get('clientReports',{}).get(scope,{})
    columns=['Date','Staff member','MSS number','Visit type','Follow-up','Remarks']
    if client=='SLS':
        columns.insert(2,'Employee no.')
    rows=[]
    for v in members(db,data):
        r=original(db,v,client)
        r.update(profile.get('rows',{}).get(v['id'],{}))
        row=['/'.join(reversed(v['date'].split('-'))),r['name'],v['number'],r['kind'],r['follow'],r['notes']]
        if client=='SLS':
            row.insert(2,r['employee'])
        rows.append(row)
    require(rows,'No visits recorded for this client and month.')
    return scope+'.docx',title+' - '+subtitle,word(title,subtitle,columns,rows,profile.get('notes',''))


def word(title,period,columns,rows,notes):
    # Standard library only: Windows installations run offline without Office automation.
    def paragraph(text,size=22,bold=False,color='182F42',after=60):
        value='</w:t><w:br/><w:t xml:space="preserve">'.join(escape(line) for line in text.split('\n'))
        return ('<w:p><w:pPr><w:spacing w:before="0" w:after="'+str(after)+'"/></w:pPr><w:r><w:rPr>'
                '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/>'+
                ('<w:b/>' if bold else '')+f'<w:color w:val="{color}"/><w:sz w:val="{size}"/></w:rPr>'
                '<w:t xml:space="preserve">'+value+'</w:t></w:r></w:p>')
    widths=[1400,2400,2150,1470,1250,4290]
    if len(columns)==7:
        widths.insert(2,1530)
        widths[-1]-=1530
    def table_row(row,header=False):
        cells=[]
        for value,width in zip(row,widths):
            fill='15374B' if header else 'FFFFFF'
            cells.append(f'<w:tc><w:tcPr><w:tcW w:w="{width}" w:type="dxa"/><w:shd w:fill="{fill}"/></w:tcPr>'+
                         paragraph(value,20,header,'FFFFFF' if header else '182F42',0)+'</w:tc>')
        return '<w:tr><w:trPr><w:cantSplit/>'+('<w:tblHeader/>' if header else '')+'</w:trPr>'+''.join(cells)+'</w:tr>'
    borders=''.join(f'<w:{edge} w:val="single" w:sz="4" w:color="CCD7DD"/>' for edge in ['top','left','bottom','right','insideH','insideV'])
    margins=''.join(f'<w:{side} w:w="90" w:type="dxa"/>' for side in ['top','left','bottom','right'])
    table=('<w:tbl><w:tblPr><w:tblW w:w="12960" w:type="dxa"/><w:tblBorders>'+borders+
           '</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar>'+margins+'</w:tblCellMar></w:tblPr><w:tblGrid>'+
           ''.join(f'<w:gridCol w:w="{n}"/>' for n in widths)+'</w:tblGrid>'+table_row(columns,True)+
           ''.join(table_row(r) for r in rows)+'</w:tbl>')
    def count(n,word):
        return str(n)+' '+word+('' if n==1 else 's')
    body=paragraph('MSS    /    CONFIDENTIAL',20,True,'006E63')+paragraph(title,36,True)+paragraph(
        period+'    |    '+count(len(rows),'visit')+'    |    '+count(sum(r[-2]=='Yes' for r in rows),'follow-up'),23,after=220)
    body+=table+paragraph('',10)
    if notes:
        body+=paragraph('Report notes',24,True)+paragraph(notes)
    doc=('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+body+
         '<w:sectPr><w:pgSz w:w="15840" w:h="12240" w:orient="landscape"/>'
         '<w:pgMar w:top="1080" w:right="1440" w:bottom="1080" w:left="1440" w:header="480" w:footer="480" w:gutter="0"/>'
         '</w:sectPr></w:body></w:document>')
    out=io.BytesIO()
    with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
        z.writestr('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
        z.writestr('word/document.xml',doc)
    return out.getvalue()


def draft(db,request):
    recipient=request.get('recipient','').strip().lower()
    require(re.fullmatch(r'[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}',recipient),'Enter one valid recipient email address.')
    filename,subject,content=report(db,request)
    return recipient,[(filename,content)],subject,'Please find the confidential monthly visit report attached.'
