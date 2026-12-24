import re, uuid, datetime as dt, io, zipfile

import examination
from workspace_items import contacts,CONTACTS

def uid():
    return uuid.uuid4().hex

DEFAULT_PROCEDURES = {'Laboratory': ['Full blood count', 'Blood glucose', 'HbA1c', 'Malaria rapid test', 'Malaria smear',
                'Typhoid', 'Dengue', 'Syphilis', 'Urinalysis', 'Pregnancy test', 'Electrolytes',
                'Renal function', 'Liver function', 'CRP', 'ESR', 'Troponin', 'D-dimer', 'Lipid profile',
                'Blood group', 'HIV', 'Hepatitis B', 'Hepatitis C', 'COVID-19'],
 'X-ray': ['Chest', 'Abdomen', 'Pelvis', 'Skull', 'Facial bones', 'Cervical spine', 'Thoracic spine',
           'Lumbar spine', 'Ribs', 'Shoulder', 'Humerus', 'Elbow', 'Forearm', 'Wrist', 'Hand', 'Finger',
           'Hip', 'Femur', 'Knee', 'Lower leg', 'Ankle', 'Foot', 'Toe', 'Peri-apical', 'Panoramic'],
 'Ultrasound': ['Abdomen', 'Pelvis', 'Renal', 'Bladder', 'Obstetric', 'Thyroid', 'Breast', 'Soft tissue',
                'Vascular Doppler', 'FAST', 'Musculoskeletal']}


def procedure_lists(db):
    saved=db.get('procedureLists',{})
    return {group:saved.get(group,values) for group,values in DEFAULT_PROCEDURES.items()}


def edit_procedure_list(db,data):
    group,op,name=data.get('group'),data.get('op'),data.get('name')
    require(isinstance(group,str) and group in DEFAULT_PROCEDURES and op in ('add','remove'),
            'Select a valid test or exam list.')
    require(isinstance(name,str) and len(name)<=100 and name.isprintable() and ';' not in name
            and any(c.isalnum() for c in name),'Enter one test or exam name without semicolons.')
    name=' '.join(name.split())
    require(name.casefold()!='none','None is reserved.')
    values=list(procedure_lists(db)[group])
    if op=='add':
        require(all(v.casefold()!=name.casefold() for v in values),'This option is already in the list.')
        values.append(name)
    else:
        require(name in values,'This option is no longer in the list.')
        values.remove(name)
    db.setdefault('procedureLists',{})[group]=values
    return group,op,name


def empty():
    return dict(version=0, patients={}, visits=[], counters={}, lists={}, imported=False, log=[])

def assign_patient_numbers(db):
    """Allocate once per file. The per-register counter never resets with the day."""
    changed=False
    for person in db['patients'].values():
        if not person.get('patientNumber'):
            db['lastPatientNumber']=db.get('lastPatientNumber',0)+1
            person['patientNumber']=f"PAT-{db['lastPatientNumber']:06d}"
            changed=True
    return changed

def suffix(company, kind):
    code = {'SLS':'R','DOS':'E'}.get(company.strip().upper(),'')
    return code + ('D' if code and kind == 'Dental' else '')

def allocate(db, v):
    day = v['date'].replace('-', '')
    seq = db['counters'].get(day, 0) + 1
    db['counters'][day] = seq
    return f"MSS{day}.{seq:02}" + suffix(v['company'], v['kind'])

def require(ok, msg):
    if not ok:
        raise ValueError(msg)

fields='date arrival discharge company employee kind priority complaint diagnosis treatment imaging lab consultant nurse admission surgery medevac stock comments'.split()

treatment_options=('Consult','Medications','Wound care','IV','Dressings')

def check_strength(strength):
    require(isinstance(strength,str) and len(strength)<=80 and re.search(r'[1-9]',strength)
            and re.search(r'[a-zA-Zµμ%]',strength) and not strength.startswith('-'),
            'Enter the medication strength with its unit, for example 500 mg.')

def remember_medications(db,rows):
    """Keep distinct products independently of subsequent corrections to visits."""
    def key(item):
        return (' '.join(item['name'].split()).casefold(),''.join(item['strength'].split()).casefold())
    catalog=db.setdefault('medicationCatalogue',[])
    known={key(item) for item in catalog}
    added=[]
    for row in rows:
        if not row.get('strength') or key(row) in known:continue
        known.add(key(row))
        item=dict(name=' '.join(row['name'].split()),strength=' '.join(row['strength'].split()))
        catalog.append(item)
        added.append(item)
    return added

def initialise_medications(db):
    if 'medicationCatalogue' not in db:
        remember_medications(db,(r for v in db['visits'] for r in v.get('medications',[])))

def import_medications(db,rows):
    require(isinstance(rows,list) and 0<len(rows)<=2000,'Review 1 to 2000 medications at a time.')
    for row in rows:
        require(isinstance(row,dict) and set(row)=={'name','strength'} and
                all(isinstance(x,str) and x==x.strip() and x.isprintable() for x in row.values())
                and 0<len(row['name'])<=120,'Check medication names and strengths.')
        check_strength(row['strength'])
    initialise_medications(db)
    return remember_medications(db,rows)

def medication_entries(data,old):
    previous=old.get('medications',[])
    rows=data.get('medications',previous)
    require(isinstance(rows,list),'Check the medication list.')
    selected='Medications' in data.get('treatmentChoices',old.get('treatmentChoices','')).split('; ')
    # An older saved visit may have only the checkbox and free-text notes.
    legacy='Medications' in old.get('treatmentChoices','').split('; ') and not previous
    require(not rows or selected,'Select Medications to save medication details.')
    require(not selected or rows or legacy,'Add the medications and quantities first.')
    # Permit unchanged historical lists on unrelated visit edits. Never infer a strength.
    unchanged=rows==previous
    for row in rows:
        fields={'name','unit','used','prescribed','strength'}
        if unchanged and 'strength' not in row:fields.remove('strength')
        require(isinstance(row,dict) and row.keys()==fields and
                all(isinstance(x,str) and x==x.strip() and x.isprintable() for x in row.values()),
                'Check the medication details.')
        require(0<len(row['name'])<=120 and 0<len(row['unit'])<=32,'Enter a medication name and unit.')
        if 'strength' in row:check_strength(row['strength'])
        require(row['used'] or row['prescribed'],'Enter a quantity used or prescribed.')
        for key in ('used','prescribed'):
            amount=row[key]
            require(not amount or (len(amount)<=16 and re.fullmatch(r'[0-9]+(?:\.[0-9]+)?',amount)
                                    and any(c in '123456789' for c in amount)),
                    'Enter a positive medication quantity.')
    return rows

def company_key(value):
    return ' '.join(value.split()).casefold()

def capitalise_words(value):
    # Preserve existing capitals in names such as McDonald and company acronyms.
    return re.sub(r"(^|[\s'’\-])[^\W\d_]",lambda m:m.group().upper(),value)

def company_names(db):
    names={}
    for name in [*db.get('companies',['SLS','DOS','CTG']),*(v['company'] for v in db['visits'])]:
        label=' '.join(name.split())
        if label:names.setdefault(label.casefold(),label)
    return names

def company_edit(db,data):
    """Keep visit company identifiers stable and store administrative details separately."""
    def text(obj,key,limit=160):
        value=obj.get(key,'')
        require(isinstance(value,str) and len(value)<=limit,'Check the length of '+key+'.')
        value=value.strip()
        if key in ('fullName','title') or (key=='name' and obj is not data):
            value=capitalise_words(value)
        if key=='email':
            value=value.lower()
            require(not value or re.fullmatch(r'[^@\s;,]+@[^@\s;,]+',value),'Check the email address.')
        return value

    names=company_names(db)
    profiles=db.setdefault('companyProfiles',{})
    op=data.get('op')
    require(op in ('create','edit','archive','restore','delete'),'Unknown company action.')
    current=names.get(company_key(text(data,'original',1000)))
    require((op=='create' and not current) or (op!='create' and current),'Select a valid company.')
    used=current and any(company_key(v['company'])==company_key(current) for v in db['visits'])
    before=profiles.get(current,{})
    profile=dict(before)
    name=current
    if op in ('create','edit'):
        name=' '.join(text(data,'name',1000).split())
        if name!=current:
            name=capitalise_words(name)
        require(name and name.isprintable(),'Enter a company name.')
        require(not used or current==name,'Keep the register name for companies with visits. Edit the full name instead.')
        require(names.get(company_key(name)) in (None,current),'That company already exists. Check archived companies too.')
        if name.upper() in ('SLS','DOS','CTG'):name=name.upper()
        contacts=data.get('contacts',[])
        require(isinstance(contacts,list) and len(contacts)<=100,'Enter up to 100 contacts.')
        display=capitalise_words(' '.join(text(data,'displayName',1000).split()))
        full=text(data,'fullName')
        aliases={company_key(label) for label in (name,display,full) if label}
        for other in names.values():
            if other==current:continue
            other_profile=profiles.get(other,{})
            require(not any(company_key(label) in aliases for label in
                    (other,other_profile.get('displayName'),other_profile.get('fullName')) if label),
                    'That company already exists. Check archived companies too.')
        profile.update(displayName=display,fullName=full,phone=text(data,'phone'),email=text(data,'email'),
                       address=text(data,'address',1000),notes=text(data,'notes',3000),contacts=[])
        for person in contacts:
            require(isinstance(person,dict),'Check the company contact.')
            row={k:text(person,k) for k in ('name','title','phone','email')}
            roles=person.get('roles',[])
            require(isinstance(roles,list) and all(r in ('Manager','Reports','Invoices') for r in roles),'Check contact roles.')
            require(row['name'] or row['email'] or row['phone'],'Enter a name, email or phone for each contact.')
            row['roles']=list(dict.fromkeys(roles))
            profile['contacts'].append(row)
    elif op=='delete':
        require(not used,'This company has patient visits. Archive it to retain its history.')
    else:
        profile['archived']=op=='archive'
    if current:
        names.pop(company_key(current))
        profiles.pop(current,None)
    if op!='delete':
        names[company_key(name)]=name
        profiles[name]=profile
    db['companies']=sorted(names.values(),key=str.casefold)
    return name

def symptom_additions(db,data,complaint):
    """Share only explicitly requested labels still present in the recorded complaint."""
    requested=data.get('newSymptomTerms',[])
    require(isinstance(requested,list) and len(requested)<=100,'Check the new symptoms.')
    known={label.casefold() for label in db.get('symptomTerms',[])}
    segments=[' '.join(part.split()).casefold() for part in re.split(r'[;\n]',complaint)]
    for match in re.finditer(r'(?:,\s*|\b(?:and|with)\s+)',complaint,re.I):
        part=re.split(r'[;\n]',complaint[match.end():match.end()+121],maxsplit=1)[0]
        segments.append(' '.join(part.split()).casefold())
    additions=[]
    for label in requested:
        require(isinstance(label,str) and 0<len(label)<=120 and label==' '.join(label.split())
                and label.isprintable() and any(c.isalpha() for c in label)
                and not any(c in label for c in '<>@;'),'Check the symptom name.')
        key=label.casefold()
        require(any(line==key or (line.startswith(key) and line[len(key)] in ' ,.:()–—')
                    for line in segments),'Keep the selected symptom in the complaint or remove it from the list.')
        if key not in known:
            additions.append(label)
            known.add(key)
    return additions

def diagnosis_additions(db, data, diagnosis):
    """Only share requested terms that appear as whole lines in this visit."""
    requested=data.get('newDiagnosisTerms',[])
    require(isinstance(requested,list) and len(requested)<=100,'Check the new diagnoses.')
    lines={' '.join(line.split()) for line in diagnosis.splitlines()}
    known={term.casefold() for term in db.get('diagnosisTerms',[])}
    additions=[]
    for term in requested:
        require(isinstance(term,str) and term in lines and 0<len(term)<=120
                and any(c.isalpha() for c in term) and not any(c in term for c in '<>@')
                and term.isprintable(),'Check the diagnosis name or untick it to keep it in this visit only.')
        if term.casefold() not in known:
            additions.append(term)
            known.add(term.casefold())
    return additions

def appointment_change(db,data):
    visit=next((v for v in db['visits'] if v['id']==data.get('id')),None)
    require(visit and visit.get('followDate') and not visit.get('attendedVisit'),
            'This appointment is no longer open.')
    before=visit.copy()
    action=data.get('op')
    old=visit['followDate']
    if action=='miss':
        require(not visit.get('missed') and old<=dt.date.today().isoformat(),
                'Only an outstanding appointment due today or earlier can be marked missed.')
        visit['missed']=True
    elif action=='reopen':
        require(visit.get('missed'),'Select a missed appointment.')
        visit.pop('missed')
    elif action=='move':
        day=dt.date.fromisoformat(data.get('date','')).isoformat()
        require(day!=old and day>=visit['date'] and day>=dt.date.today().isoformat(),
                'Choose a different date from today onwards, on or after the visit.')
        require(day not in visit.get('missedDates',[]),'That date already has a missed appointment.')
        if visit.pop('missed',False):
            visit['missedDates']=[*visit.get('missedDates',[]),old]
        visit['followDate']=day
    else:
        raise ValueError('Unknown appointment action.')
    db['log'].append(dict(at=dt.datetime.now().isoformat(),before=before,patient=db['patients'][visit['pid']]))
    return before,visit

def save(db, a):
    # Stock is retained only for historical workbook data. Leave it untouched on edits.
    v = {k:str(a.get(k,'')).strip() for k in fields if k!='stock'}
    current=next((x for x in db['visits'] if x['id']==a.get('id')),{}) if a.get('id') else {}
    v.update(examination.checked(a,current))
    symptoms=symptom_additions(db,a,v['complaint'])
    additions=diagnosis_additions(db,a,v['diagnosis'])
    for key in ('lab','imaging'):
        if v[key].casefold()=='none':
            v[key]='None'
        else:
            require(all(item.strip().casefold()!='none' for item in re.split(r'[;\n]',v[key])),
                    'None cannot be combined with procedures.')
    # Keep structured choices separate from free text and the workbook's column order.
    if 'treatmentChoices' in a:
        choices=a['treatmentChoices']
        require(isinstance(choices,str),'Check treatment selections.')
        selected=set(choices.split('; ')) if choices else set()
        require(selected.issubset(treatment_options),'Check treatment selections.')
        v['treatmentChoices']='; '.join(option for option in treatment_options if option in selected)
    previous=db['patients'].get(a.get('pid'),{})
    if 'firstName' in a or 'lastName' in a:
        first=a.get('firstName','').strip()
        last=a.get('lastName','').strip()
        require(first,'Enter a first name.')
    else:
        first,_,last=a['name'].strip().partition(' ')
    old_first,_,old_last=previous.get('name','').partition(' ')
    if first!=previous.get('firstName',old_first):
        first=capitalise_words(first)
    if last!=previous.get('lastName',old_last):
        last=capitalise_words(last)
    name=' '.join(filter(None,(first,last)))
    require(name and v['company'] and v['complaint'], 'Enter name, company and complaint.')
    companies=company_names(db)
    key=company_key(v['company'])
    if key not in companies:
        for code,profile in db.get('companyProfiles',{}).items():
            if any(company_key(profile.get(field,''))==key for field in ('displayName','fullName')):
                key=company_key(code)
                break
    label=capitalise_words(' '.join(v['company'].split()))
    require(key in companies or (len(label)<=1000 and label.isprintable()),'Check the company name.')
    v['company']=companies.setdefault(key,label.upper() if label.upper() in ('SLS','DOS','CTG') else label)
    if db.get('companyProfiles',{}).get(v['company'],{}).get('archived'):
        require(any(x['id']==a.get('id') and company_key(x['company'])==key for x in db['visits']),
                'This company is archived. Select an active company or ask a manager to restore it.')
    require(v['kind'] in ('Medical','Dental','Trauma'), 'Choose a visit type.')
    v['date'] = dt.date.fromisoformat(v['date']).isoformat()
    pid = a.get('pid')
    if not pid:
        require(not a.get('id') and not a.get('parent'), 'Choose a patient first.')
        pid = uid()
    else:
        require(pid in db['patients'], 'Unknown patient.')
    patient = dict(db['patients'].get(pid,{}),name=name, firstName=first, lastName=last, country=a['country'].strip())
    visits = [x for x in db['visits'] if x['pid']==pid]
    dob=a.get('dob',previous.get('dob','')).strip()
    if dob:
        born=dt.date.fromisoformat(dob)
        require(born<=dt.date.today() and born.isoformat()<=v['date'],'Birth date must not be after today or the visit.')
        require(all(born.isoformat()<=x['date'] for x in visits if x['id']!=a.get('id')),'Birth date is after another visit in this file.')
        dob=born.isoformat()
        patient.pop('reportedAge',None)
        patient.pop('ageRecordedOn',None)
    elif 'reportedAge' in a:
        # Unchanged estimates are omitted so their anniversary never moves.
        raw=str(a['reportedAge']).strip()
        if raw:
            require(re.fullmatch(r'[0-9]{1,3}',raw),'Enter age in whole years.')
            patient.update(reportedAge=str(int(raw)),ageRecordedOn=dt.date.today().isoformat())
        else:
            patient.pop('reportedAge',None)
            patient.pop('ageRecordedOn',None)
    gender=a.get('gender','').strip()
    require(gender in ('','Male','Female'),'Select Male or Female.')
    # Preserve legacy values until staff explicitly choose a replacement.
    if not gender and previous.get('gender') not in (None,'Male','Female'):
        gender=previous['gender']
    email=a.get('email',previous.get('email','')).strip()
    if email!=previous.get('email'):
        email=email.lower()
    phone=a.get('phone',previous.get('phone','')).strip()
    require(not email or re.fullmatch(r'[^@\s]+@[^@\s]+',email),'Enter a valid patient email address.')
    allergies=a.get('allergies',previous.get('allergies',''))
    require(isinstance(allergies,str) and len(allergies)<=2000,'Use up to 2000 characters for allergies.')
    patient['allergies']=allergies.strip()
    for key in ('sickDays','labPending'):
        value=a.get(key)
        if value is not None:
            valid=value in ('','0','1') if key=='labPending' else isinstance(value,str) and (not value or bool(re.fullmatch(r'[0-9]{1,3}',value)))
            require(valid,'Check sick days and pending results.')
            v[key]=value
    contacts(patient,a)
    patient.update(dob=dob,gender=gender,email=email,phone=phone)
    old_date=next((x.get('followDate','') for x in visits if x['id']==a.get('id')),'')
    requested=a.get('followRequired','Yes' if old_date else 'No')
    v['followDate']=''
    if requested=='Yes':
        due=a.get('followDate',old_date)
        require(due,'Choose a follow-up date.')
        v['followDate']=dt.date.fromisoformat(due).isoformat()
        require(v['followDate']>=v['date'],'Follow-up cannot precede this visit.')
    v.update(pid=pid)
    before=None
    if a.get('id'):
        old = next(x for x in visits if x['id']==a['id'])
        if old.get('attendedVisit') or old.get('missed'):
            require(old_date==v['followDate'],'Use the calendar to manage completed appointments.')
        if old.get('attendedVisit'):
            attended=next(x for x in visits if x['id']==old['attendedVisit'])
            require(v['date']<=attended['date'],'Visit cannot be after its recorded follow-up.')
        if old.get('previousVisitId'):
            source=next(x for x in visits if x['id']==old['previousVisitId'])
            require(v['date']>=source['date'],'Follow-up cannot precede the selected visit.')
        require(all(x['date']>=v['date'] for x in visits if x.get('previousVisitId')==old['id']),
                'Visit cannot be after its recorded follow-up.')
        if old.get('appointmentId'):
            booked=next(x for x in visits if x['id']==old['appointmentId'])
            require(v['date']>=booked['date'],'Follow-up cannot precede its scheduling visit.')
        v['medications']=medication_entries(a,old)
        others=[x for x in visits if x is not old and x['episode']==old['episode']]
        if old['date']!=v['date']:
            require(all(v['date']>=x['date'] for x in others if not x['follow']) if old['follow'] else all(v['date']<=x['date'] for x in others),'Check the dates of the initial visit and follow-ups.')
        initialise_medications(db)
        before=old.copy()
        db['log'].append(dict(at=dt.datetime.now().isoformat(), before=before, patient=db['patients'][pid]))
        old.update(v)
        v=old
    else:
        v['medications']=medication_entries(a,{})
        v.update(id=uid(), follow=bool(a.get('parent')))
        if v['follow']:
            parent = next(x for x in visits if x['id']==a['parent'])
            require(v['date']>=parent['date'],'Follow-up cannot precede the selected visit.')
            v.update(number=parent['number'],episode=parent['episode'],previousVisitId=parent['id'])
            def pending(x):
                return x.get('followDate') and not x.get('missed') and not x.get('attendedVisit')
            if a.get('bookingDate'):
                require(pending(parent) and a['bookingDate']==parent['followDate'],
                        'This appointment changed. Reopen the calendar before recording the visit.')
            same_day=[x for x in visits if pending(x) and x['episode']==parent['episode']
                      and x['followDate']==v['date']]
            booking=parent if pending(parent) else same_day[0] if len(same_day)==1 else None
            if booking:
                booking['attendedVisit']=v['id']
                v['appointmentId']=booking['id']
        else:
            v.update(number=allocate(db,v),episode=v['id'])
        initialise_medications(db)
        db['visits'].append(v)
    remember_medications(db,v['medications'])
    db['companies']=sorted(companies.values(),key=str.casefold)
    if symptoms:
        db.setdefault('symptomTerms',[]).extend(symptoms)
    if additions:
        db.setdefault('diagnosisTerms',[]).extend(additions)
    db['patients'][pid]=patient
    assign_patient_numbers(db)
    return before,v

def merge(db,a):
    source,target=a['source'],a['target']
    require(source!=target and source in db['patients'] and target in db['patients'],'Choose two files.')
    assign_patient_numbers(db)
    former=db['patients'][source]
    for prefix in ('kin','emergency','companyEmergency'):
        keys=[k for k in CONTACTS if k.startswith(prefix)]
        incoming={k:former[k] for k in keys if former.get(k)}
        existing={k:db['patients'][target][k] for k in keys if db['patients'][target].get(k)}
        require(not existing or not incoming or incoming==existing,
                'Review and reconcile the emergency contacts and next of kin before linking these files.')
        db['patients'][target].update(incoming)
    db['patients'][target].setdefault('formerNumbers',[]).extend(
        [former['patientNumber'],*former.get('formerNumbers',[])])
    dest=db['patients'][target]
    alerts=list(dict.fromkeys(p.get('allergies','') for p in (dest,former) if p.get('allergies')))
    if len(alerts)>1:
        alerts=[x for x in alerts if x.lower()!='no known allergies']
    if alerts:
        combined=' / '.join(alerts)
        require(len(combined)<=2000,'Review and consolidate allergy records before linking.')
        dest['allergies']=combined
    ids=[]
    for v in db['visits']:
        if v['pid']==source:
            v['pid']=target
            ids.append(v['id'])
    db['log'].append(dict(at=dt.datetime.now().isoformat(),merged=db['patients'].pop(source),target=target,visits=ids))

def string(x):
    return '' if x is None else str(int(x)) if isinstance(x,float) and x.is_integer() else str(x).strip()

def date(x):
    import pyxlsb
    s=string(x)
    if isinstance(x,float) and 1<x<100000:
        return pyxlsb.convert_date(x).date().isoformat()
    if re.fullmatch(r'\d{8}\.\d+',s):
        s=s[:8]
    for f in ('%Y%m%d','%d/%m.%Y','%d/%m/%Y','%Y-%m-%d'):
        try:
            return dt.datetime.strptime(s,f).date().isoformat()
        except ValueError:
            pass
    raise ValueError('Unrecognised date in register. Check columns A and C.')

def clock(x):
    import pyxlsb
    return pyxlsb.convert_date(x).strftime('%H:%M') if isinstance(x,float) and 0<=x<1 else string(x)

def parse(raw, lists_only=False):
    import pyxlsb
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        require(sum(x.file_size for x in z.infolist())<64000000,'Workbook too large.')
    out=empty()
    with pyxlsb.open_workbook(io.BytesIO(raw)) as w:
        with w.get_sheet('Sheet1') as sheet:
            rows={r[0].r:[string(c.v) for c in r] for r in sheet.rows(sparse=True)}
        require(rows[0][7]=='Country' and rows[0][0]=='Consultants','Check Sheet1 layout.')
        out['lists']=dict(country=[r[7] for i,r in rows.items() if i and r[7]],
            consultant=[r[0] for i,r in rows.items() if 1<=i<=12 and r[0]],
            nurse=[r[0] for i,r in rows.items() if 13<=i and r[0]])
        if lists_only:
            return out
        for title in w.sheets:
            if title=='Sheet1':
                continue
            with w.get_sheet(title) as sheet:
                rows=sheet.rows(sparse=True)
                header=next(rows)
                require(header[6].v=='Name' and header[24].v=='Additional Comments','Unexpected register layout.')
                for row in rows:
                    r=[c.v for c in row[:26]]
                    if not string(r[6]):
                        require(not any(string(x) for x in r[4:25]),'Clinical row without a name. Check workbook.')
                        continue
                    day=date(r[2]).replace('-','')
                    match=re.fullmatch(r'(\d+)([A-Za-z]*)',string(r[3]))
                    require(match and string(r[1]).upper()=='MSS','Check the patient number columns.')
                    n=int(match[1])
                    num=f'MSS{day}.{n:02}'+match[2].upper()
                    out['counters'][day]=max(n,out['counters'].get(day,0))
                    v=dict(zip(fields,map(string,[r[0],r[4],r[5],r[8],r[9],r[10],*r[12:25]])))
                    v.update(date=date(r[0]),arrival=clock(r[4]),discharge=clock(r[5]))
                    for k in ('lab','imaging'):
                        if v[k].casefold()=='none':
                            v[k]='None'
                        elif v[k].casefold() in ('n/a','no','nil','-'):
                            v[k]=''
                    follow=string(r[11]).lower() in ('yes','y')
                    p=dict(name=string(r[6]),country=string(r[7]))
                    # Never coalesce two different numbers on a name alone.
                    prior=next((x for x in out['visits'] if x['number']==num and out['patients'][x['pid']]==p and x['company']==v['company'] and x['employee']==v['employee']),None)
                    pid=prior['pid'] if prior and follow else uid()
                    out['patients'][pid]=p
                    vid=uid()
                    review=not isinstance(r[0],float) or len(string(r[2]))>8 or '/' in string(r[2]) or (not follow and (day!=v['date'].replace('-','') or match[2]!=suffix(v['company'],v['kind']) or prior is not None))
                    v.update(id=vid, pid=pid, episode=prior['episode'] if prior and follow else vid,
                        number=num,follow=follow,raw=r,sheet=title,row=row[0].r+1,review=review)
                    out['visits'].append(v)
        require(out['visits'],'No named visits found.')
        out['imported']=True
        assign_patient_numbers(out)
    return out

def aliases(db):
    """Replace name and employee fields, including the Excel source shown on screen."""
    first='Amara Omar Ben Lara Noah Mia Idris Sarah Mateo Anya Devon Nia Theo Leo Aisha Kai'.split()
    last='Alder Brook Cedar Dale Elm Finch Grove Heath Lake Moss North Pine Reed Snow Vale West'.split()
    identities={}
    for p in db['patients'].values():
        key=' '.join(p['name'].casefold().split())
        n=identities.setdefault(key,len(identities))
        # Use compound surnames when all single-surname combinations are taken.
        group,index=divmod(n,len(first))
        parts=[]
        while group>=0:
            group,part=divmod(group,len(last))
            parts.append(last[part])
            group-=1
        given,surname=first[index],'-'.join(reversed(parts))
        p.update(name=given+' '+surname,firstName=given,lastName=surname)
    codes={}
    for v in db['visits']:
        if v['employee']:
            v['employee']=codes.setdefault(v['employee'],f'EMP-{len(codes)+1:03}')
        v['raw'][6]=db['patients'][v['pid']]['name']
        v['raw'][9]=v['employee']
    return db
