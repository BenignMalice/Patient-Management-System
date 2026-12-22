"""Daily visit summaries kept inside the encrypted register."""
import re
from datetime import date, timedelta
from register import require

MANAGER='dms.mia.somalia@mssteam.net'


def value(text):
    return ' '.join((text or '').split()) or 'Not recorded'


def refresh(db):
    # Keep previously recorded days even if a visit is moved to another date.
    reports={day:[] for day in db.get('sitreps',{})}
    today=date.today()
    previous=date.fromisoformat(db.get('sitrepThrough',today.isoformat()))
    for offset in range(max(0,(today-previous).days)+1):
        reports.setdefault((today-timedelta(days=offset)).isoformat(),[])
    db['sitrepThrough']=today.isoformat()
    for visit in db['visits']:
        person=db['patients'][visit['pid']]
        reports.setdefault(visit['date'],[]).append(dict(
            kind=visit['kind'],complaint=value(visit['complaint']),company=value(visit['company']),
            country=value(person.get('country')),follow=bool(visit['follow'])))
    if reports==db.get('sitreps'):
        return False
    db['sitreps']=reports
    return True


SENSORS={'medFridge':'Medication fridge','medLogger':'Medication logger',
         'bloodFridge':'Bloods fridge','bloodLogger':'Bloods logger'}
FIELDS={key+period for key in SENSORS for period in ('AM','PM')}


def save_readings(db,day,readings):
    require(day in db.get('sitreps',{}),'Choose a saved daily report.')
    require(isinstance(readings,dict) and readings.keys()<=FIELDS,'Unknown temperature field.')
    for reading in readings.values():
        require(isinstance(reading,str) and len(reading)<=12 and
                re.fullmatch(r'[+-]?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)',reading),
                'Enter temperatures in °C as numbers or leave blank.')
    db.setdefault('temperatures',{})[day]=readings


def message(db,day):
    require(day in db['sitreps'],'Choose a saved daily report.')
    rows=db['sitreps'][day]
    title=f'MSS SITREP - {date.fromisoformat(day):%d/%m/%Y}'
    lines=[title,'',f'Total visits: {len(rows)}',
           f"Follow-up visits: {sum(r['follow'] for r in rows)}"]
    groups={'Medical':[], 'Dental':[]}
    for row in rows:
        group='Dental' if row['kind'].strip().lower()=='dental' else 'Medical'
        groups[group].append(row)
    for name,visits in groups.items():
        lines.extend(['',f'{name} visits: {len(visits)}',
                      f"{name} follow-up visits: {sum(r['follow'] for r in visits)}"])
        if visits:
            lines.append('Presenting problem | Company | Country')
        for i,r in enumerate(visits,1):
            note=' | Follow-up' if r['follow'] else ''
            lines.append(f"{i}) {r['complaint']} | {r['company']} | {r['country']}{note}")
    if not rows:
        lines.extend(['','No visits recorded.'])
    readings=db.get('temperatures',{}).get(day,{})
    lines.extend(['','Temperatures (°C) | AM | PM'])
    for key,label in SENSORS.items():
        lines.append(' | '.join([label,readings.get(key+'AM','Not recorded'),readings.get(key+'PM','Not recorded')]))
    return title,'\r\n'.join(lines)
