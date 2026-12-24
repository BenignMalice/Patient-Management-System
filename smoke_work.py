"""Local synthetic browser checks for clinic features."""
import app, tempfile, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
app.crypt=lambda data,protect:data
app.PRACTICE=True
with tempfile.TemporaryDirectory() as tmp, app.server(Path(tmp)/'practice.sqlite') as s,sync_playwright() as pw:
    threading.Thread(target=s.serve_forever,daemon=True).start()
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    p=browser.new_page()
    p.set_default_timeout(9000)
    p.on('pageerror',lambda e: print('Error',e,flush=True))
    p.clock.install()
    p.goto(s.origin+'/#'+app.TOKEN)
    p.fill('#staffName','Test Admin')
    p.fill('#newPin','0391')
    p.fill('#repeatPin','0391')
    def click(text):
        p.get_by_role('button',name=text,exact=True).first.click()
    click('Create administrator')
    p.wait_for_selector('#daily')
    click('Medication list')
    p.fill('#medPaste','Example tablet\t100 mg\nExample tablet\t200 mg\nExample tablet\t200mg')
    click('Review list')
    assert '2 new' in p.inner_text('#medPreview')
    p.check('#verifyMeds')
    p.click('#saveMeds')
    p.wait_for_selector('#saveMeds',state='hidden')
    p.click('[data-act=new]')
    p.check('.treatment-options [value=Medications]')
    p.fill('.med-search','example 200mg')
    p.click('.med-matches button')
    assert p.input_value('.strength')=='200 mg'
    p.click('.med-picker [data-act=close]')
    assert not p.locator('.file-slot[data-kind=patient]').count()
    assert p.locator('.file-slot[data-kind=romif]').count()==1
    choice=p.get_by_role('checkbox',name='No known allergies',exact=True)
    assert not choice.is_checked()
    choice.check()
    assert p.evaluate("draft().allergies")=='No known allergies'
    choice.uncheck()
    assert p.evaluate("draft().allergies")==''
    p.fill('[name=firstName]','Example')
    p.select_option('#companyChoice','CTG')
    p.fill('[name=complaint]','Example & notes')
    p.click('form details.contacts summary')
    p.fill('[name=emergencyName]','Example Contact')
    p.fill('[name=kinPhone]','012345678')
    p.fill('[name=arrival]','15:00')
    p.fill('[name=discharge]','10:00')
    p.set_input_files('.file-slot[data-kind=notes] input',dict(name='Sample.txt',mimeType='text/plain',buffer=b'Synthetic notes'))
    p.click('#confirmUpload')
    p.clock.fast_forward(31000)
    p.wait_for_selector('#draftState:has-text("Draft saved")')
    assert p.evaluate('db.visits.length')==0
    p.click('[data-act=keepDraft]')
    p.click('[data-act=drafts]')
    p.click('[data-act=resumeDraft]')
    p.wait_for_selector('form #draftState')
    assert p.input_value('[name=emergencyName]')=='Example Contact'
    assert p.input_value('[name=kinPhone]')=='012345678'
    assert p.evaluate("document.querySelector('form').staged[0].file.text()")=='Synthetic notes'
    click('Save visit')
    p.click('#confirmUpload')
    p.wait_for_selector('.clinical-tools')
    assert p.evaluate("work('draft','list').then(x=>x.items.length)") == 0
    assert p.evaluate('db.patients[patient].kinPhone')=='012345678'
    p.click('[data-act=upload]')
    assert 'Patient details' not in p.locator('dialog select option').all_text_contents()
    assert p.input_value('dialog select')=='Examination notes'
    p.click('dialog [data-act=close]')
    click('Record allergies')
    choice=p.get_by_role('checkbox',name='No known allergies',exact=True)
    choice.check()
    assert p.input_value('#allergyEntry')=='No known allergies'
    choice.uncheck()
    assert p.input_value('#allergyEntry')==''
    p.fill('#allergyEntry','Example reaction')
    assert choice.is_disabled()
    click('Save allergies')
    assert p.is_visible('#allergyReason')
    p.fill('#allergyReason','Confirmed with patient')
    click('Save allergies')
    p.wait_for_selector('.allergy.alert:has-text("Example reaction")')
    assert p.evaluate('db.visits.length')==1
    assert not p.locator('[data-act=addAllergies]').count()
    p.click('[data-act=timeline]')
    assert 'Example & notes' in p.inner_text('#patientLine')
    p.click('dialog [data-act=close]')
    p.click('[data-act=generate]')
    p.fill('#templateName','Summary')
    p.set_input_files('#wordSource','MSS-Visit-Template.docx')
    p.click('#saveTemplate')
    p.click('[data-act=fillTemplate]')
    p.check('#approveWord')
    with p.expect_download() as download:p.click('#makeWord')
    from zipfile import ZipFile
    with ZipFile(download.value.path()) as z:
        xml=z.read('word/document.xml')
        assert b'Example &amp; notes' in xml and b'{{' not in xml and b'MSS' in xml
        assert b'PAT-' in z.read('word/header1.xml')
    p.click('#attachWord')
    p.click('#confirmUpload')
    p.wait_for_selector('.documents:has-text("Documents (2)")')
    p.click('[data-act=home]')
    p.click('[data-act=quality]')
    p.wait_for_selector('#qcRows')
    assert 'Discharge before arrival' in p.inner_text('#qcRows')
    p.once('dialog',lambda d:d.accept('Overnight observation'))
    p.click('[data-act=acceptQC]')
    p.wait_for_selector('#qcRows:has-text("0 findings")')
    p.check('#acknowledged')
    assert 'Overnight observation' in p.inner_text('#qcRows')
    p.click('dialog [data-act=close]')
    p.click('[data-act=release]')
    p.wait_for_selector('dialog:has-text("1.2.0")')
    print('Shared workflow checks passed')
