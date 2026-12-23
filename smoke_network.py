"""Simulate two Windows workstations with Chromium and loopback TLS, using fictional data."""
import app,network,time
from test_network import identity,connection
from contextlib import ExitStack
from tempfile import TemporaryDirectory
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright
app.crypt=lambda data,protect:data
app.PRACTICE=False

with ExitStack() as stack:
    root=Path(stack.enter_context(TemporaryDirectory()))
    register=root/'register.sqlite'
    clinic=identity(root/'clinic','clinic')
    manager=identity(root/'manager','manager')
    def start(server):
        stack.enter_context(server)
        Thread(target=server.serve_forever,daemon=True).start()
        stack.callback(server.shutdown)
        return server
    host=start(network.Host(register,app.Handler,connection(root/'clinic','clinic',manager),0))
    local=start(app.server(register))
    local.mode='Clinic host'
    remote=start(app.server(root/'absent.sqlite'))
    remote.manager=network.Manager(connection(root/'manager','manager',clinic),host.server_port)
    browser=stack.enter_context(sync_playwright()).chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    errors=[]
    def open_window(s):
        p=browser.new_page()
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.set_default_timeout(12000)
        p.goto(s.origin+'/#'+app.TOKEN)
        if s is remote:
            p.fill('#loginPin','8129')
        else:
            p.fill('#staffName','Test Admin')
            p.fill('#newPin','0391')
            p.fill('#repeatPin','0391')
            p.get_by_role('button',name='Create administrator',exact=True).click()
            p.wait_for_selector('#daily')
        p.wait_for_selector('#daily')
        return p
    a=open_window(local)
    a.get_by_role('button',name='Staff access').click()
    a.get_by_role('button',name='Add staff member').click()
    a.fill('#staffName','Test Manager')
    a.select_option('#staffRole','Manager')
    a.fill('#newPin','8129')
    a.fill('#repeatPin','8129')
    a.click('#saveStaff')
    a.get_by_text('Test Manager',exact=True).wait_for()
    a.get_by_role('button',name='Close',exact=True).click()
    b=open_window(remote)
    def wait_until(p,condition):
        for i in range(60):
            if p.evaluate(condition):return
            time.sleep(0.2)
        raise AssertionError((condition,p.inner_text('#connection'),errors))
    def click(page,label):
        page.get_by_role('button',name=label,exact=True).first.click()
    def entry(p,name,date):
        click(p,'＋ New patient')
        p.fill('[name=firstName]',name)
        p.select_option('#companyChoice','CTG')
        p.fill('[name=date]',date)
        p.fill('[name=complaint]','Example')
    click(b,'User manual')
    assert b.locator('#managerGuide details').count()==10
    b.fill('#topicSearch','backup onedrive')
    assert b.locator('#manualTopics details:visible').count()==1
    b.click('#managerGuide details:visible summary')
    assert 'Back up now' in b.inner_text('#managerGuide')
    b.fill('#topicSearch','zzzznoresult')
    assert b.is_visible('#noTopics')
    b.fill('#topicSearch','')
    assert b.locator('#manualTopics details:visible').count()==18
    click(b,'Patient register')
    assert 'Manager' in b.inner_text('#connection')
    entry(b,'Demo','2025-12-15')
    click(b,'Save visit')
    b.wait_for_selector('.documents')
    wait_until(a,'db.visits.length===1')
    a.fill('#search','Demo')
    click(a,'Demo')
    click(a,'Edit')
    a.fill('[name=complaint]','Draft')
    a.fill('#visitReason','Clarification')
    click(b,'Edit')
    b.fill('[name=complaint]','Correction')
    click(b,'Save visit')
    assert b.locator('#visitReason:invalid').count()==1
    b.fill('#visitReason','Corrected triage transcription')
    click(b,'Save visit')
    b.wait_for_selector('.documents')
    a.get_by_text('This patient changed',exact=False).wait_for()
    assert a.input_value('[name=complaint]')=='Draft'
    click(a,'Save visit')
    a.get_by_text('Another window saved',exact=False).wait_for()
    a.once('dialog',lambda d:d.accept())
    click(a,'Cancel')
    wait_until(a,"db.visits[0].complaint==='Correction'")
    click(b,'Statistics')
    click(b,'Monthly comparison')
    b.select_option('#month0','2025-11')
    b.select_option('#month1','2025-12')
    assert b.locator('#comparison tbody tr').first.locator('td').all_inner_texts()==['Total visits','0','1','+1','—']
    click(a,'Patient register')
    entry(a,'Example','2025-12-16')
    click(a,'Save visit')
    wait_until(b,"document.querySelector('#comparison tbody tr td:nth-child(3)').textContent==='2'")
    click(b,'Activity audit')
    b.fill('#auditQuery','Edited visit')
    b.click('#auditSearch')
    wait_until(b,"document.querySelectorAll('.account-list article').length===1")
    assert 'Test Manager' in b.inner_text('.account-list')
    assert 'Chief complaint' in b.inner_text('.account-list')
    assert 'Corrected triage transcription' in b.inner_text('.account-list')
    assert 'Demo' in b.inner_text('.audit-patient')
    assert b.locator('.audit-values > div > div').all_inner_texts()==['Example','Correction']
    click(b,'Close')
    click(b,'Yearly & custom')
    b.select_option('#periodYear','2025')
    annual=b.locator('#annual tbody tr')
    assert annual.count()==13
    assert annual.last.locator('td').all_inner_texts()==['Total','2','0','+2','—']
    b.select_option('#periodMode','rolling')
    assert annual.count()==13
    b.select_option('#periodMode','custom')
    b.click('.month-picks [value="2025-12"]')
    b.select_option('#periodYear','2026')
    b.click('.month-picks [value="2026-12"]')
    assert annual.count()==3
    assert annual.nth(1).locator('td').all_inner_texts()==['December 2026','0','2','-2','-100%']
    b.select_option('#periodMeasure',label='Dental visits')
    assert annual.last.locator('td').all_inner_texts()==['Total','0','0','0','—']
    b.click('#clearMonths')
    assert not annual.count()
    click(b,'Staff access')
    click(b,'Add staff member')
    assert b.locator('#staffRole option').count()==1
    b.fill('#staffName','Test Nurse')
    b.fill('#newPin','8054')
    b.fill('#repeatPin','8054')
    b.click('#saveStaff')
    b.get_by_text('Test Nurse',exact=True).wait_for()
    click(b,'Close')
    click(b,'Switch staff')
    b.fill('#loginPin','0391')
    b.wait_for_selector('#daily')
    assert b.locator('[data-act=audit]').count()
    click(b,'Activity audit')
    assert 'Test Nurse' in b.inner_text('.account-list')
    click(b,'Close')
    click(a,'Switch staff')
    a.fill('#loginPin','8054')
    a.wait_for_selector('#daily')
    assert 'Test Nurse' in a.inner_text('#userBar')
    assert not a.locator('[data-act=audit],[data-act=accounts]').count()
    assert not a.is_visible('#backup') and not a.is_visible('[data-act=setup]')
    a.fill('#search','Demo')
    click(a,'Demo')
    a.wait_for_selector('.documents')
    assert not a.locator('[data-act=link]').count()
    click(a,'Change PIN')
    a.fill('#oldPin','8054')
    a.fill('#newPin','0338')
    a.fill('#repeatPin','0338')
    a.click('#saveStaff')
    a.wait_for_selector('dialog',state='hidden')
    click(a,'Lock')
    a.fill('#loginPin','0338')
    a.wait_for_selector('#daily')
    assert 'Test Nurse' in a.inner_text('#userBar')
    click(b,'Companies')
    click(b,'＋ Add company')
    b.locator('#companyEditor [data-company-key=name]').first.fill('test group')
    b.fill('#companyContacts [data-company-key=name]','a test')
    b.fill('#companyContacts [data-company-key=email]','Contact@EXAMPLE.test')
    b.check('#companyContacts [value=Manager]')
    b.check('#companyContacts [value=Reports]')
    b.click('#appendContact')
    b.locator('#companyContacts [data-company-key=name]').last.fill('Accounts')
    b.locator('#companyContacts [value=Invoices]').last.check()
    b.click('#saveCompany')
    b.wait_for_selector('.company-info')
    assert 'A Test · contact@example.test' in b.inner_text('.company-info')
    assert 'Send invoices to · Accounts' in b.inner_text('.company-info')
    click(b,'Edit company')
    b.fill('[data-company-key=notes]','Quarterly')
    b.click('#saveCompany')
    b.get_by_text('Quarterly',exact=False).first.wait_for()
    wait_until(a,"db.companies.includes('Test Group')")
    click(a,'Companies')
    a.fill('#companyFilter','Test Group')
    a.click('.directory details:visible summary')
    assert not a.locator('.company-info,[data-act=addCompany]').count()
    assert 'Quarterly' not in a.inner_text('main')
    click(a,'User manual')
    assert not a.locator('#managerGuide').count()
    assert a.locator('#manualTopics details').count()==8
    a.select_option('#guideCompany','SLS')
    assert 'referral' in a.inner_text('#guideText')
    click(a,'Edit requirements')
    a.fill('#guideEdit','Check referral form')
    click(a,'Save requirements')
    a.get_by_text('Check referral form',exact=True).wait_for()
    click(a,'Patient register')
    click(b,'Switch staff')
    b.fill('#loginPin','8129')
    b.wait_for_selector('#daily')
    assert not b.locator('#companyAlerts').count()
    click(a,'＋ New patient')
    a.select_option('#companyChoice','SLS')
    a.click('#visitGuide summary')
    assert 'Check referral form' in a.inner_text('#visitGuide')
    a.select_option('#companyChoice',label='＋ Add new company')
    a.fill('[name=company]','example office')
    a.fill('[name=lastName]',"o'brien")
    a.fill('[name=email]','Example@TEST.org')
    assert a.input_value('[name=lastName]')=="O'Brien"
    assert a.input_value('[name=email]')=='example@test.org'
    assert a.input_value('[name=company]')=='Example Office'
    a.fill('[name=firstName]','Fictionalxyz')
    a.fill('#age','28')
    assert a.evaluate("estimatedAge({reportedAge:'28',ageRecordedOn:'2026-12-23'},'2027-12-22')")=='28'
    assert a.evaluate("estimatedAge({reportedAge:'28',ageRecordedOn:'2026-12-23'},'2027-12-23')")=='29'
    assert a.evaluate("estimatedAge({reportedAge:'0',ageRecordedOn:'2024-02-29'},'2025-03-01')")=='1'
    a.fill('#symptomSearch','abdom')
    click(a,'Abdominal pain')
    a.locator('[name=complaint]').press_sequentially('for 2 days, cramping in nature')
    a.fill('#symptomSearch','nause')
    click(a,'Nausea')
    assert a.input_value('[name=complaint]').strip()=='Abdominal pain for 2 days, cramping in nature; Nausea'
    a.fill('#symptomSearch','Dry mouth')
    click(a,'Add “Dry mouth” to symptom list')
    a.locator('[name=complaint]').press_sequentially('since yesterday; Nausea')
    a.fill('#symptomSearch','Example only')
    click(a,'Use “Example only” for this visit only')
    a.locator('.treatment-options').get_by_label('Medications',exact=True).check()
    med=a.locator('#medRows fieldset').first
    med.locator('select').select_option(label='Paracetamol')
    med.locator('.unit').fill('tablets')
    med.locator('.used').fill('2')
    med.locator('.prescribed').fill('8')
    click(a,'Apply medications')
    a.fill('[name=diagnosis]','J00')
    click(a,'Include J00 · Acute nasopharyngitis')
    assert a.input_value('[name=diagnosis]')=='Acute nasopharyngitis [J00]'
    a.fill('[name=diagnosis]','Acute nasopharyngitis [J00]\nExample syndrome\nVisit specific text')
    a.locator('#rememberTerms input').last.uncheck()
    a.fill('[name=diagnosis]','Acute nasopharyngitis [J00]\nExample syndrome\nVisit specific text edited')
    assert not a.locator('#rememberTerms input').last.is_checked()
    click(a,'Save visit')
    a.wait_for_selector('.documents')
    assert 'Abdominal pain for 2 days, cramping in nature; Nausea' in a.inner_text('main')
    assert 'Estimated age 28' in a.inner_text('main')
    assert a.evaluate("!missingDetails(db.visits.at(-1)).some(([key])=>key==='dob')")
    click(a,'Follow up')
    assert a.input_value('#age')=='28'
    assert not a.is_visible('#reasonBlock')
    assert a.evaluate("draft().reportedAge===undefined")
    a.fill('#age','30')
    assert a.is_visible('#reasonBlock')
    a.locator('.date-control:has([name=dob]) input[type=text]').fill('15061990')
    assert not a.is_editable('#age')
    assert a.input_value('#age')==a.evaluate("ageToday('1990-06-15')")
    a.once('dialog',lambda d:d.accept())
    click(a,'Cancel')
    assert a.evaluate('db.symptomTerms')==['Dry mouth']
    assert a.evaluate("db.diagnosisTerms")==['Example syndrome']
    click(a,'Patient register')
    assert not a.locator('#companyAlerts').count()
    click(a,'User manual')
    a.select_option('#guideCompany','Example Office')
    click(a,'Edit requirements')
    a.fill('#guideEdit','Scan report')
    click(a,'Save requirements')
    a.get_by_text('Scan report',exact=True).wait_for()
    wait_until(b,"db.companyProfiles['Example Office']?.requirements==='Scan report'")
    b.wait_for_selector('#companyAlerts')
    assert 'Example Office' in b.inner_text('#companyAlerts')
    assert b.locator('#companyAlerts article').count()==1
    click(b,'Complete company details')
    b.fill('[data-company-key=fullName]','Example Office Ltd')
    click(b,'Save company')
    b.wait_for_selector('dialog',state='hidden')
    click(b,'Complete company details')
    b.locator('#companyEditor [data-company-key=email]').first.fill('desk@example.test')
    click(b,'Save company')
    b.wait_for_selector('#companyAlerts',state='detached')
    click(b,'Statistics')
    click(b,'Clear filters')
    click(b,'Symptoms')
    b.select_option('[name=company]','Example Office')
    assert b.locator('[data-term]').count()==3
    assert 'since yesterday' not in b.inner_text('#metrics')
    assert b.locator('tr').filter(has_text='Nausea').locator('td').all_inner_texts()==['Nausea','1','1','0','1']
    click(b,'Dry mouth')
    assert b.locator('#termDetail tr').last.locator('td').all_inner_texts()==['Paracetamol','tablets','2','8']
    click(b,'Diagnoses')
    assert b.locator('[data-term]').count()==2
    assert 'Visit specific text' not in b.inner_text('#metrics')
    click(b,'Acute nasopharyngitis')
    assert 'Paracetamol' in b.inner_text('#termDetail')
    click(b,'Medications')
    assert 'Paracetamol' in b.inner_text('#medReport')
    assert b.locator('.med-averages b').all_inner_texts()==['2.00','8.00']
    start=b.evaluate("previousMonth(previousMonth(today().slice(0,7)))+'-01'")
    b.get_by_label('From (DD/MM/YYYY)',exact=True).fill('/'.join(start.split('-')[::-1]))
    b.keyboard.press('Tab')
    assert b.locator('.med-averages b').all_inner_texts()==['0.67','2.67']
    months=b.locator('.med-record tbody tr')
    assert months.count()==4
    assert months.nth(1).locator('td').all_inner_texts()[1:]==['0','0']
    assert months.last.locator('td').all_inner_texts()==['Total','2','8']
    b.fill('#medFilter','missing')
    assert b.is_visible('#noMedMatch')
    b.fill('#medFilter','para')
    assert months.count()==4
    click(b,'3 months')
    assert 'No medication quantities' in b.inner_text('#medReport')
    assert b.input_value('[name=company]')=='Example Office'
    click(b,'Patient register')
    click(b,'＋ New patient')
    b.fill('#symptomSearch','dry mo')
    click(b,'Dry mouth')
    assert b.input_value('[name=complaint]').strip()=='Dry mouth'
    b.fill('[name=diagnosis]','example synd')
    click(b,'Example syndrome')
    assert b.input_value('[name=diagnosis]')=='Example syndrome'
    b.once('dialog',lambda d:d.accept())
    click(b,'Companies')
    b.fill('#companyFilter','Test Group')
    b.locator('.directory details:visible:not([open]) summary').click()
    for action in ['Archive','Restore','Delete company']:
        b.once('dialog',lambda d:d.accept())
        click(b,action)
    wait_until(b,"!db.companies.includes('Test Group')")
    assert not remote.path.exists()
    assert not errors,errors
    browser.close()
    print('Two-way refresh, edit protection, manager access and monthly totals passed')
