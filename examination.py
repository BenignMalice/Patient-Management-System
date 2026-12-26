"""Structured visit observations. Technical validation only, never infer measurements."""
import datetime
import re

LABELS={
    'bp':'Blood pressure (mmHg)', 'pulse':'Pulse (bpm)', 'respRate':'Respiratory rate (/min)',
    'spo2':'SpO₂ (%)', 'tempC':'Temperature (°C)', 'glucose':'Blood glucose',
    'glucoseUnit':'Glucose unit', 'weightKg':'Weight (kg)', 'heightCm':'Height (cm)',
    'vitalTime':'Observation time', 'examHistory':'Clinical history', 'examFindings':'Examination findings',
    'examPlan':'Assessment and plan','examNotes':'Clinical transcription'
}
LIMITS={'pulse':999,'respRate':999,'spo2':100,'tempC':99,'glucose':9999,'weightKg':999,'heightCm':350}

def checked(values,prior):
    out={}
    for k,label in LABELS.items():
        if k not in values:continue
        value=values[k]
        if not isinstance(value,str) or len(value)> (20000 if k.startswith('exam') else 32):
            raise ValueError('Check '+label)
        value=value.strip()
        if value:
            if k in LIMITS:
                pattern=r'[0-9]{1,3}' if k in ('pulse','respRate') else r'[0-9]{1,4}(?:\.[0-9]{1,3})?'
                if not re.fullmatch(pattern,value) or float(value)>LIMITS[k] or (k in ('heightCm','weightKg') and not float(value)):
                    raise ValueError('Check '+label+' and its units.')
            if k=='bp' and not re.fullmatch(r'[0-9]{1,3}/[0-9]{1,3}',value):
                raise ValueError('Enter blood pressure as two numbers, e.g. 120/80.')
            if k=='vitalTime' and not re.fullmatch(r'(?:[01][0-9]|2[0-3]):[0-5][0-9]',value):
                raise ValueError('Check observation time.')
            if k=='glucoseUnit' and value not in ('mmol/L','mg/dL'):raise ValueError('Check glucose units.')
        out[k]=value
    combined={**prior,**out}
    if bool(combined.get('glucose'))!=bool(combined.get('glucoseUnit')):
        raise ValueError('Record blood glucose and its unit together.')
    return out

def confirm(db,data,actor):
    import access
    v=next((v for v in db['visits'] if v['id']==data.get('visit') and v['pid']==data.get('pid')),None)
    doc=next((d for d in v.get('documents',[]) if d['id']==data.get('document') and d['category'] in ('Examination notes','Medical Report','Doctor report','Radiology report')),None) if v else None
    if not doc or not actor or data.get('confirmed') is not True:raise ValueError('Check the patient, visit and source document.')
    values=data.get('values')
    if not isinstance(values,dict) or not values or not set(values)<=LABELS.keys():
        raise ValueError('Select only reviewed examination fields.')
    if 'glucose' in values or 'glucoseUnit' in values:
        if not {'glucose','glucoseUnit'}<=values.keys():raise ValueError('Check both glucose fields.')
    approved=checked(values,v)
    if not all(approved.values()):raise ValueError('Do not approve blank values.')
    changes=[access.change(LABELS[k],v.get(k,''),x) for k,x in approved.items() if v.get(k)!=x]
    changes.append(access.change('Reviewed fields','',', '.join(LABELS[k] for k in approved)))
    details=access.explanation(data,changes)
    stats=data.get('stats')
    if stats is not None:
        if (not isinstance(stats,dict) or set(stats)!={'total','changed','illegible','terms'}
            or any(type(stats[k]) is not int or not 0<=stats[k]<=20000 for k in ('total','changed','illegible'))
            or stats['changed']>stats['total'] or not isinstance(stats['terms'],list)
            or any(type(i) is not int or not 0<=i<45 for i in stats['terms'])
            or len(stats['terms'])!=len(set(stats['terms']))):
            raise ValueError('Check review counts.')
        db.setdefault('reviewStats',{})[doc['id']]=stats
    else:
        db.get('reviewStats',{}).pop(doc['id'],None)
    doc['examReview']=dict(reviewer=actor['name'],confirmedAt=datetime.datetime.now().isoformat(timespec='seconds'),fields=list(approved))
    v.update(approved)
    return details
