"""Linux UI smoke test. Synthetic data only. No Windows encryption."""
import app, tempfile, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
app.crypt=lambda data,protect:data
app.outlook.send=lambda job:'mock'
drafts=[]
app.outlook.draft=lambda recipient,files,subject,*args:drafts.append((recipient,files,subject,*args))
with tempfile.TemporaryDirectory() as tmp, app.server(Path(tmp)/'register.sqlite') as s, sync_playwright() as pw:
    cloud=Path(tmp)/'Synthetic OneDrive'
    cloud.mkdir()
    app.backups.accounts=lambda:[str(cloud)]
    threading.Thread(target=s.serve_forever,daemon=True).start()
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    p=browser.new_page()
    p.set_default_timeout(3000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(e))
    p.clock.install()
    p.goto(s.origin+'/#'+app.TOKEN)
    p.fill('#staffName','Test Admin')
    p.fill('#newPin','0391')
    p.fill('#repeatPin','0391')
    p.get_by_role('button',name='Create administrator',exact=True).click()
    p.wait_for_selector('#daily')
    summary=p.evaluate('''() => {
        const box=document.createElement('div')
        box.innerHTML=previousVisitSummary({date:'2024-12-31',complaint:'Follow-up · Cough',diagnosis:'Respiratory infection.'})
        return [...box.firstChild.children].map(line=>line.textContent)
    }''')
    assert summary==['Follow up from 31/12/2024 for cough.','Diagnosis of Respiratory infection.']
    legacy=p.evaluate('''() => {
        const box=document.createElement('div')
        box.innerHTML=previousVisitSummary({date:'2026-12-23',complaint:'Nausea and; Vomiting for 2 days',diagnosis:'Gastroenteritis'})
        return [...box.firstChild.children].map(line=>line.textContent)
    }''')
    assert legacy==['Follow up from 23/12/2026 for nausea and vomiting for 2 days.','Diagnosis of Gastroenteritis.']
    def click(text):
        p.get_by_role('button',name=text,exact=True).first.click()
    def fill(k,v):
        p.locator('[name='+k+']').fill(v)
    def visit(name):
        click('＋ New patient')
        fill('firstName',name)
        fill('lastName','Van Holt')
        p.select_option('#companyChoice','SLS')
        fill('date','2026-12-22')
        fill('complaint','Example')
        p.select_option('[name=kind]','Dental')
    def upload_section(label):
        with p.expect_file_chooser() as chooser:
            click('＋ Upload '+label)
        chooser.value.set_files(dict(name='test.pdf',mimeType='application/pdf',buffer=p.pdf()))
        p.wait_for_selector('#confirmUpload:enabled')
        assert 'test.pdf' in p.inner_text('.upload-check')
        click('Confirm document')
    p.wait_for_selector('#clock')
    assert p.evaluate("dashboardDate('2026-12-05')")=='05 December 2026'
    start=p.inner_text('#clock')
    p.clock.fast_forward(2000)
    assert p.inner_text('#clock')!=start
    assert p.inner_text('#today')==p.evaluate("new Date().toLocaleDateString('en-GB',{day:'2-digit',month:'long',year:'numeric'})")
    click('User manual')
    assert p.locator('#managerGuide details').count()==13
    click('Companies')
    assert p.locator('.directory details').count()==3
    click('Patient register')
    visit('mohammed')
    fill('email','Test@EXAMPLE.org')
    assert p.input_value('[name=firstName]')=='Mohammed'
    assert p.input_value('[name=email]')=='test@example.org'
    fill('phone','+44 0123')
    assert p.locator('.file-slot[data-kind=treatment]').count()==0
    assert p.locator('.file-slot[data-kind=notes]').count()==1
    upload_section('ROMIF')
    upload_section('laboratory results')
    assert p.locator('#slsNumber').is_visible()
    p.select_option('#companyChoice','CTG')
    assert p.locator('#slsNumber').is_hidden()
    p.select_option('#companyChoice','SLS')
    fill('employee','   ')
    click('Save visit')
    click('Enter company number')
    assert p.locator('[name=employee]').evaluate('e=>document.activeElement===e')
    fill('employee','00123')
    birth=p.locator('.date-control:has([name=dob]) input[type=text]')
    p.click('.date-control:has([name=dob]) .date-icon')
    assert p.locator('.date-menu [data-step="1"]').is_disabled()
    p.click('.date-menu [data-op=years]')
    p.fill('.year-jump input','1992')
    p.press('.year-jump input','Enter')
    p.click('[data-value="1992-02"]')
    p.click('[data-value="1992-02-29"]')
    assert birth.input_value()=='29/02/1992'
    birth.fill('29/02/2023')
    assert not birth.evaluate('e=>e.validity.valid')
    birth.fill('15061990')
    assert birth.input_value()=='15/06/1990'
    assert p.evaluate("ageToday('1990-06-15','2026-06-14')")=='35'
    assert p.evaluate("ageToday('1990-06-15','2026-06-15')")=='36'
    assert p.locator('#age').input_value()==p.evaluate("ageToday('1990-06-15')")
    assert p.locator('[name=gender] option:not([value=""])').all_text_contents()==['Male','Female']
    p.select_option('[name=gender]','Male')
    p.select_option('[name=followRequired]','Yes')
    fill('followDate','2026-12-29')
    # Advance beyond the former lock while editing and await a keepalive.
    with p.expect_response(lambda r:r.url.endswith('/ping')) as ping:
        p.clock.fast_forward(25*60*1000)
    assert ping.value.ok
    p.wait_for_function("db && Array.isArray(db.visits)")
    assert p.locator('[name=complaint]').input_value()=='Example'
    click('Choose laboratory tests')
    p.get_by_text('Blood glucose',exact=True).click()
    p.fill('#testSearch','malaria')
    p.get_by_text('Malaria smear',exact=True).click()
    p.fill('#otherTests','Additional test')
    click('Apply selections')
    click('Choose radiology exams')
    assert p.locator('.exam-group:visible').count()==0
    click('X-ray')
    assert p.get_by_text('Ultrasound · Renal',exact=True).is_hidden()
    p.get_by_text('X-ray · Chest',exact=True).click()
    click('Ultrasound')
    assert p.get_by_text('X-ray · Chest',exact=True).is_hidden()
    p.get_by_text('Ultrasound · Renal',exact=True).click()
    click('Apply selections')
    click('Save visit')
    # Adding DOB since the initial reviews requires checking both again.
    for confirm in ['Confirm document','Confirm and save visit']:
        assert '15/06/1990' in p.inner_text('.upload-check')
        click(confirm)
    p.get_by_text('Review lab results',exact=True).wait_for()
    click('Cancel')
    assert p.locator('[data-act=extractLab]').count()==1
    assert not p.evaluate('db.visits[0].documents.some(f=>f.labs)')
    p.get_by_text('MSS20261222.01RD',exact=False).first.wait_for()
    p.get_by_text('Saved to Outlook',exact=True).wait_for()
    assert 'Born 15/06/1990' in p.inner_text('main')
    p.get_by_text('Follow-up due 29/12/2026',exact=True).wait_for()
    click('View calendar')
    assert 'Not recorded' in p.inner_text('.calendar-diagnosis')
    assert 'Chief complaint' in p.inner_text('.calendar-diagnosis')
    assert 'Example' in p.inner_text('.calendar-diagnosis')
    click('Patient register')
    click('Daily register')
    p.fill('#dayDate','2026-12-22')
    row=p.locator('.day-scroll tbody tr').first
    assert row.locator('td').count()==23
    assert row.locator('td').all_inner_texts()[:2]==['22/12/2026','MSS20261222.01RD']
    assert 'Example' in row.inner_text()
    click('Clinical notes')
    assert p.locator('.day-scroll').evaluate('e=>e.scrollLeft>500')
    click('Documents')
    assert row.locator('.day-files button').count()==2
    row.locator('.day-files').get_by_role('button',name='ROMIF').click()
    assert 'Mohammed Van Holt' in p.inner_text('.doc-view')
    assert '22/12/2026' in p.inner_text('.doc-view')
    click('Close')
    assert row.locator('td').nth(15).locator('button').inner_text()=='Laboratory report'
    row.locator('[data-act=dayPatient]').click()
    assert p.locator('.visit-details[open]').count()
    assert '22/12/2026' in p.inner_text('.page-return')
    click('‹ Back')
    assert p.input_value('#dayDate')=='2026-12-22'
    assert p.locator('.day-scroll').evaluate('e=>e.scrollLeft>500')
    click('Next day ›')
    assert 'No visits recorded on 23/12/2026' in p.inner_text('main')
    click('‹ Previous day')
    assert row.is_visible()
    click('‹ Back')
    p.locator('#incomplete summary').click()
    assert '1 incomplete patient file' in p.inner_text('#incomplete')
    assert 'SLS company number' not in p.inner_text('#incomplete')
    click('Complete record')
    fill('editReason','Completed missing details')
    assert p.input_value('[name=email]')=='test@example.org'
    fill('phone','00123')
    assert 'Laboratory Results.pdf' in p.inner_text('[data-kind=lab]')
    upload_section('radiology report')
    click('Choose laboratory tests')
    assert p.get_by_label('Blood glucose',exact=True).is_checked()
    assert p.get_by_label('Malaria smear',exact=True).is_checked()
    assert p.input_value('#otherTests')=='Additional test'
    p.get_by_label('Blood glucose',exact=True).uncheck()
    p.locator('dialog').get_by_text('Cancel',exact=True).click()
    assert 'Blood glucose' in p.input_value('[name=lab]')
    click('Choose radiology exams')
    assert p.locator('.exam-group:visible').count()==0
    click('Ultrasound')
    assert p.get_by_label('Ultrasound · Renal',exact=True).is_checked()
    click('X-ray')
    assert p.get_by_label('X-ray · Chest',exact=True).is_checked()
    click('Apply selections')
    assert p.input_value('[name=employee]')=='00123'
    fill('country','Kenya')
    fill('discharge','15:00')
    p.select_option('[name=priority]','3')
    fill('diagnosis','Example diagnosis')
    options=p.locator('.treatment-options')
    assert options.locator('label').all_text_contents()==['Consult','Medications','Wound care','IV','Dressings']
    options.get_by_label('Consult',exact=True).check()
    options.get_by_label('IV',exact=True).check()
    meds=options.get_by_label('Medications',exact=True)
    meds.check()
    p.keyboard.press('Escape')
    p.locator('.treatment-options input[value=Medications]:not(:checked)').wait_for()
    meds.check()
    rows=p.locator('#medRows fieldset')
    rows.first.locator('.med-search').fill('MSS00107')
    rows.first.locator('.med-matches button').click()
    assert rows.first.locator('.med-verification').is_visible()
    assert rows.first.locator('.strength').input_value()==''
    rows.first.locator('.med-search').fill('Paracetamol 500mg')
    rows.first.locator('.med-matches button').first.click()
    assert rows.first.locator('.strength').input_value()=='500 mg'
    rows.first.locator('.strength').fill('')
    click('Apply medications')
    assert p.locator('dialog').is_visible()
    rows.first.locator('.used').fill('2')
    rows.first.locator('.prescribed').fill('10')
    rows.first.locator('.unit').fill('tablets')
    click('Apply medications')
    assert rows.first.locator('.strength').evaluate('e=>e===document.activeElement')
    rows.first.locator('.strength').fill('500 mg')
    click('＋ Add medication')
    rows.last.locator('select').select_option('other')
    rows.last.locator('.custom-med input').fill('Unlisted example')
    rows.last.locator('.used').fill('1.5')
    rows.last.locator('.unit').fill('mL')
    click('Apply medications')
    assert rows.last.locator('.strength').evaluate('e=>e===document.activeElement')
    rows.last.locator('.strength').fill('250 mg/5 mL')
    click('Apply medications')
    assert 'Unlisted example' in p.inner_text('#medPanel')
    fill('treatment','Example treatment')
    fill('nurse','Example RN')
    click('Save visit')
    p.get_by_text('Medication email queued for the manager',exact=True).wait_for(timeout=10000)
    messages=[]
    app.outlook.send_medication=messages.append
    assert app.medication_mail.dispatch(s.path,app.crypt)
    assert 'Mohammed Van Holt' in messages[0]['body'] and 'Unlisted example' in messages[0]['body']
    p.evaluate('pollRegister()')
    p.get_by_text('Medication email submitted to Outlook',exact=False).wait_for()
    click('Patient register')
    assert p.locator('#incomplete').count()==0
    assert 'Mohammed' not in p.inner_text('main')
    p.fill('#search','SLS')
    assert p.locator('#results tbody tr').count()==1
    assert '22 December 2026' in p.inner_text('#results')
    p.fill('#search','   ')
    assert p.inner_text('#results')==p.inner_text('#count')==''
    p.fill('#search','Mohammed')
    click('Mohammed Van Holt')
    assert p.locator('.visit-details:not([open])').count()==0
    p.locator('.visit-details summary').first.click()
    assert p.locator('.visit-details:not([open])').count()==1
    click('‹ Back')
    assert p.input_value('#search')=='Mohammed'
    click('Mohammed Van Holt')
    details=p.locator('.visit-details[open]').first
    for key,value in [('firstName','Mohammed'),('lastName','Van Holt'),('country','Kenya'),('employee','00123')]:
        assert details.locator(f'[data-visit-field={key}] dd').inner_text()==value
    assert 'Paracetamol (Tabs) · 500 mg' in details.locator('[data-visit-field=medications]').inner_text()
    assert 'Example diagnosis' in p.locator('.visit-focus').first.inner_text()
    click('View calendar')
    assert p.locator('.agenda article').count()==1
    assert 'Mohammed Van Holt' in p.inner_text('.agenda')
    assert '29/12/2026' in p.inner_text('.agenda')
    assert 'Example diagnosis' in p.inner_text('.calendar-diagnosis')
    assert 'Chief complaint' not in p.inner_text('.calendar-diagnosis')
    click('Show month')
    assert 'Example diagnosis' in p.inner_text('.calendar-diagnosis')
    click('Next month')
    assert 'January 2027' in p.inner_text('.month-panel')
    click('Previous month')
    click('Edit schedule')
    fill('editReason','Revised quantity and schedule')
    assert p.input_value('[name=treatment]')=='Example treatment'
    assert options.locator('input:checked').count()==3
    click('Edit medications')
    assert rows.first.locator('.prescribed').input_value()=='10'
    assert rows.first.locator('.strength').input_value()=='500 mg'
    assert rows.last.locator('.strength').input_value()=='250 mg/5 mL'
    assert rows.last.locator('option:checked').inner_text()=='Unlisted example · 250 mg/5 mL'
    rows.first.locator('.prescribed').fill('12')
    rows.last.get_by_role('button',name='Remove').click()
    click('Apply medications')
    options.get_by_label('IV',exact=True).uncheck()
    options.get_by_label('Dressings',exact=True).check()
    fill('followDate','2027-01-03')
    click('Save visit')
    p.get_by_text('Medication update #1 · queued',exact=True).wait_for(timeout=10000)
    assert app.medication_mail.dispatch(s.path,app.crypt)
    assert 'UPDATE #1' in messages[1]['subject']
    assert 'Prescribed: 10 tablets' in messages[1]['body']
    assert 'Prescribed: 12 tablets' in messages[1]['body']
    assert 'Revised quantity and schedule' in messages[1]['body']
    click('Activity audit')
    p.fill('#auditQuery','Medication update submitted')
    p.click('#auditSearch')
    p.get_by_text('Medication update submitted to Outlook',exact=False).first.wait_for()
    assert 'Revised quantity and schedule' in p.inner_text('.account-list')
    assert 'Unlisted example' in p.inner_text('.account-list')
    click('Close')
    click('View calendar')
    assert 'January 2027' in p.inner_text('.month-panel')
    click('Previous month')
    assert p.locator('.agenda article').count()==0
    click('Next month')
    click('Edit schedule')
    fill('editReason','Schedule changed')
    assert 'Prescribed: 12 tablets' in p.inner_text('#medPanel')
    assert 'Unlisted example' not in p.inner_text('#medPanel')
    assert options.get_by_label('Dressings',exact=True).is_checked()
    assert not options.get_by_label('IV',exact=True).is_checked()
    p.select_option('[name=followRequired]','No')
    click('Save visit')
    p.get_by_role('button',name='＋ Add document').first.wait_for()
    click('Calendar')
    assert p.locator('.agenda article').count()==0
    click('Patient register')
    p.fill('#search','Mohammed')
    click('Mohammed Van Holt')
    assert 'Phone: 00123' in p.inner_text('main') and 'Email: test@example.org' in p.inner_text('main')
    assert 'Radiology Report.pdf' in p.inner_text('.documents')
    click('＋ Lab results')
    assert p.input_value('dialog select')=='Laboratory results'
    assert p.is_visible('#labHint')
    p.select_option('dialog select','Radiology report')
    assert p.is_hidden('#labHint')
    p.select_option('dialog select','Laboratory results')
    assert p.is_visible('#labHint')
    p.locator('dialog').get_by_text('Cancel',exact=True).click()
    click('＋ Add document')
    assert p.input_value('dialog select')=='Examination notes'
    assert p.is_hidden('#labHint')
    assert not {'Treatment','Follow-up'}.intersection(p.locator('dialog select option').all_text_contents())
    p.set_input_files('#attachment',dict(name='test.png',mimeType='image/png',buffer=p.screenshot()))
    assert 'Mohammed Van Holt' in p.inner_text('.upload-check')
    assert 'MSS20261222.01RD' in p.inner_text('.upload-check')
    click('Rotate right')
    click('Zoom in')
    assert p.inner_text('#zoomValue')=='125%'
    p.click('#cancelUpload')
    assert not p.locator('.documents').get_by_text('Examination Notes.png',exact=False).count()
    click('＋ Add document')
    p.set_input_files('#attachment',dict(name='test.png',mimeType='image/png',buffer=p.screenshot()))
    click('Confirm and save')
    filename='Mohammed Van Holt - MSS20261222.01RD - Examination Notes.png'
    p.click('.exam-review [data-act=close]')
    click(filename)
    assert p.get_by_text('Download file').get_attribute('download')==filename
    assert p.locator('dialog img').evaluate('async e=>{await e.decode();return e.naturalWidth>0}')
    p.wait_for_selector('#zoomIn:enabled')
    for _ in range(5):
        click('Zoom in')
    assert p.locator('.doc-window').evaluate('e=>e.scrollWidth>e.clientWidth && e.scrollHeight>e.clientHeight')
    click('Rotate right')
    assert '90deg' in p.locator('.doc-sheet img').evaluate('e=>e.style.transform')
    click('Fit')
    assert p.inner_text('#zoomValue')=='100%'
    p.evaluate('window.print=()=>{window.printed=document.querySelectorAll(".doc-print canvas").length}')
    click('Print')
    assert p.evaluate('window.printed')==1
    click('Close')
    p.wait_for_selector('.doc-print',state='detached')
    click('Email documents to manager')
    assert p.get_by_text('Open Outlook draft').is_disabled()
    assert p.input_value('#recipient')=='dms.mia.somalia@mssteam.net'
    subject='Medical Records - Mohammed Van Holt - '+p.evaluate('displayDate(today())')
    assert subject in p.inner_text('dialog')
    p.locator('.file-options label').filter(has_text=filename).locator('input').check()
    ack=p.locator('#withoutRomif')
    assert ack.is_visible() and p.get_by_text('Open Outlook draft').is_disabled()
    ack.check()
    romif=p.locator('.file-options label').filter(has_text='ROMIF.pdf').locator('input')
    romif.check()
    assert ack.is_hidden() and p.get_by_text('Open Outlook draft').is_enabled()
    romif.uncheck()
    assert not ack.is_checked() and p.get_by_text('Open Outlook draft').is_disabled()
    ack.check()
    click('Open Outlook draft')
    p.locator('dialog').wait_for(state='hidden')
    assert drafts[0][0]=='dms.mia.somalia@mssteam.net' and drafts[0][2]==subject and drafts[0][1][0][0]==filename
    click('Backups')
    click('Back up now')
    p.get_by_text('Encrypted copy saved locally.',exact=False).wait_for()
    assert len(list(cloud.rglob('*.sqlite')))==1
    click('Close')
    click('Follow up')
    assert 'Follow up from 22/12/2026 for example.' in p.inner_text('form .previous-visit')
    assert 'Diagnosis of Example diagnosis' in p.inner_text('form .previous-visit')
    assert not p.input_value('[name=complaint]') and not p.input_value('[name=diagnosis]')
    fill('complaint','Improving today')
    assert options.locator('input:checked').count()==0
    assert p.input_value('[name=treatment]')==''
    assert p.input_value('[name=employee]')=='00123'
    assert p.locator('[name=dob]').input_value()=='1990-06-15'
    assert p.locator('[name=gender]').input_value()=='Male'
    assert p.locator('[name=followRequired]').input_value()=='No'
    assert p.locator('[name=firstName]').input_value()=='Mohammed'
    assert p.locator('[name=lastName]').input_value()=='Van Holt'
    fill('date','2026-12-23')
    click('Save visit')
    click('＋ New Visit')
    assert p.inner_text('h1')=='New Visit'
    fill('date','2026-12-23')
    fill('complaint','Other')
    lab_none=p.get_by_label('Laboratory tests — None',exact=True)
    imaging_none=p.get_by_label('Radiology exams — None',exact=True)
    lab_none.check()
    assert not imaging_none.is_checked()
    imaging_none.check()
    click('Choose laboratory tests')
    assert p.input_value('#otherTests')==''
    p.get_by_text('Blood glucose',exact=True).click()
    click('Apply selections')
    assert not lab_none.is_checked() and imaging_none.is_checked()
    p.once('dialog',lambda d:d.accept())
    lab_none.check()
    p.select_option('#companyChoice','DOS')
    click('Save visit')
    p.get_by_text('MSS20261223.01E',exact=False).first.wait_for()
    click('Edit')
    assert lab_none.is_checked() and imaging_none.is_checked()
    imaging_none.uncheck()
    assert p.input_value('[name=imaging]')=='' and p.input_value('[name=lab]')=='None'
    imaging_none.check()
    fill('editReason','Corrected comments')
    fill('comments','Corrected')
    click('Save visit')
    click('Patient register')
    click('Search archive')
    p.fill('#reportDate','2026-12-23')
    assert p.input_value('.date-control input[type=text]')=='23/12/2026'
    p.fill('#reportSearch','Other')
    click('23/12/2026')
    assert p.locator('dialog tbody tr').count()==2
    assert p.locator('dialog .daily h3').all_text_contents()==['Medical visits: 1 · Follow-ups: 0','Dental visits: 1 · Follow-ups: 1']
    assert [t.split(')')[0] for t in p.locator('dialog tbody td:first-child').all_text_contents()]==['1','1']
    click('Email SITREP')
    assert 'Follow-up visits: 1' in p.inner_text('.report-body')
    assert p.inner_text('dialog').count('MSS SITREP - 23/12/2026')==2
    assert 'Medical follow-up visits: 0' in p.inner_text('.report-body')
    assert 'Dental follow-up visits: 1' in p.inner_text('.report-body')
    assert p.locator('[data-reading]').count()==8
    p.fill('[data-reading=medFridgeAM]','bad')
    click('Open Outlook draft')
    assert len(drafts)==1
    p.fill('[data-reading=medFridgeAM]','4,5')
    click('Save readings')
    click('23/12/2026')
    assert '1/8 recorded' in p.inner_text('dialog')
    click('Email SITREP')
    assert p.input_value('[data-reading=medFridgeAM]')=='4.5'
    p.fill('[data-reading=bloodLoggerPM]','0')
    preview=p.locator('.report-body').text_content()
    assert 'Medication fridge | 4.5 | Not recorded' in preview
    assert 'Bloods logger | Not recorded | 0' in preview
    assert 'Mohammed' not in preview
    assert '1) Other' in preview and '1) Improving today' in preview
    assert 'Example diagnosis' not in preview
    click('Open Outlook draft')
    p.locator('dialog').wait_for(state='hidden')
    assert drafts[1][1]==[] and drafts[1][2]=='MSS SITREP - 23/12/2026'
    assert 'Total visits: 2' in drafts[1][3]
    assert drafts[1][3].splitlines()==preview.splitlines()
    click('Patient register')
    p.fill('#search','00123')
    assert p.locator('#results tbody tr').count()==1
    assert 'Company no. 00123' in p.inner_text('#results')
    for q in ['00123','PAT-000001','pat000001','MSS20261222.01RD','MSS20261223.01E']:
        p.fill('#search',q)
        click('Mohammed Van Holt')
        assert 'Patient PAT-000001' in p.inner_text('main')
        assert '3 visits' in p.inner_text('main')
        click('Patient register')
    p.fill('#search','Mohamed')
    click('Mohammed Van Holt')
    assert '3 visits' in p.inner_text('main')
    click('Patient register')
    visit('Mohamed')
    click('Save visit')
    click('Create separate file')
    click('Save without number')
    click('Patient register')
    p.locator('#incomplete summary').click()
    assert 'SLS company number' in p.inner_text('#incomplete')
    p.fill('#gapFilter','sls company number')
    assert p.locator('#incomplete article:visible').count()==1
    assert 'PAT-000002' in p.inner_text('#incomplete article:visible')
    click('Statistics')
    assert p.locator('#metrics tr').filter(has_text='Laboratory').locator('td').last.inner_text()=='1'
    click('Laboratory')
    assert p.inner_text('#metrics .card:first-child b')=='1'
    assert 'Blood glucose' in p.inner_text('main')
    click('Radiology')
    assert p.inner_text('#metrics .card:first-child b')=='1'
    assert 'X-ray · Chest' in p.inner_text('main')
    click('Dental')
    p.select_option('[name=company]','DOS')
    assert 'No visits' in p.inner_text('main')
    click('Patient register')
    p.fill('#search','Mohammed')
    click('Mohammed Van Holt')
    click('＋ New Visit')
    assert p.inner_text('h1')=='New Visit'
    p.select_option('#companyChoice',label='＋ Add new company')
    fill('company','  North   Star  ')
    fill('date','2026-12-24')
    fill('complaint','Test company')
    click('Save visit')
    click('Companies')
    for company in ['SLS','North Star']:
        p.fill('#companyFilter',company.lower())
        assert p.locator('.directory details:visible').count()==1
        p.locator('.directory summary:visible').click()
        p.get_by_role('button',name='Mohammed Van Holt',exact=True).wait_for()
        assert p.get_by_role('button',name='Mohammed Van Holt').count()==1
        assert 'Last visit ' in p.inner_text('.directory details:visible') and '/12/2026' in p.inner_text('.directory details:visible')
    click('Mohammed Van Holt')
    assert 'Test company' in p.inner_text('main') and 'MSS20261222.01RD' in p.inner_text('main')
    click('Patient register')
    click('＋ New patient')
    p.select_option('#companyChoice','North Star')
    assert p.locator('[name=company]').input_value()=='North Star'
    assert p.locator('#companyChoice option[value="North Star"]').count()==1
    from datetime import date,timedelta
    day=p.evaluate('today()')
    later=(date.fromisoformat(day)+timedelta(days=3)).isoformat()
    fill('firstName','Appointmentxyz')
    fill('complaint','Headache')
    fill('date',day)
    p.select_option('[name=followRequired]','Yes')
    fill('followDate',day)
    click('Save visit')
    click('View calendar')
    booking=p.locator('.agenda article').filter(has_text='Appointmentxyz')
    booking.get_by_role('button',name='Did not attend',exact=True).click()
    p.click('#confirmBooking')
    assert p.is_visible('dialog')
    p.fill('#bookingReason','Absent today')
    p.click('#confirmBooking')
    booking.get_by_role('button',name='Reopen').wait_for()
    assert 'Did not attend' in booking.inner_text()
    booking.get_by_role('button',name='Reschedule').click()
    p.fill('#newFollowDate',later)
    p.fill('#bookingReason','Patient called')
    p.click('#confirmBooking')
    booking.get_by_role('button',name='Record follow-up').wait_for()
    assert 'Scheduled' in booking.inner_text()
    assert not booking.locator('[data-act=missBooking]').count()
    booking.get_by_role('button',name='Record follow-up').click()
    p.once('dialog',lambda d:d.accept())
    click('Cancel')
    click('View calendar')
    booking.get_by_role('button',name='Record follow-up').click()
    assert 'Follow up from '+p.evaluate("displayDate(today())")+' for headache.' in p.inner_text('form .previous-visit')
    assert 'No diagnosis recorded' in p.inner_text('form .previous-visit')
    fill('date',later)
    assert p.locator('[name=stock],.file-slot[data-kind=follow]').count()==0
    upload_section('examination notes')
    terms=['Headache','Fever','Nausea','Vomiting']
    for term in terms:
        p.fill('#symptomSearch',term)
        click(term)
    assert p.input_value('[name=complaint]').strip()=='Headache, fever, nausea and vomiting'
    assert p.evaluate("Array.from(visitTermReader(true)(draft()))")==terms
    fill('complaint','SOB')
    p.fill('#symptomSearch','Nausea')
    click('Nausea')
    p.fill('#symptomSearch','URTI')
    click('Use “URTI” for this visit only')
    assert p.input_value('[name=complaint]').strip()=='SOB, nausea and URTI'
    assert 'for </strong>SOB, nausea and URTI.' in p.evaluate("previousVisitSummary(draft())")
    fill('complaint','Nausea and ')
    p.fill('#symptomSearch','Vomiting')
    click('Vomiting')
    p.locator('[name=complaint]').press_sequentially('for 2 days')
    assert p.input_value('[name=complaint]')=='Nausea and vomiting for 2 days'
    assert p.evaluate("Array.from(visitTermReader(true)(draft()))")==['Nausea','Vomiting']
    fill('diagnosis','Migraine, unspecified [G43.9]')
    click('Save visit')
    p.wait_for_selector('.documents')
    p.click('.exam-review [data-act=close]')
    assert 'Examination Notes.pdf' in p.locator('.documents').first.inner_text()
    assert 'headache.' in p.inner_text('.previous-visit')
    click('Follow up')
    summary=p.inner_text('form .previous-visit')
    assert 'nausea and vomiting for 2 days.' in summary and 'headache' not in summary
    assert 'Diagnosis of Migraine, unspecified [G43.9]' in summary
    p.once('dialog',lambda d:d.accept())
    click('Cancel')
    click('View calendar')
    assert 'Attended' in booking.inner_text()
    assert not booking.locator('[data-act=calFollow]').count()
    click('Today')
    assert 'Did not attend' in booking.inner_text()
    assert 'Rescheduled' in booking.inner_text()
    assert not errors,errors
    browser.close()
    s.shutdown()
    print('UI passed')
