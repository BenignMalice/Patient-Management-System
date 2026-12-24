"""Local synthetic browser checks for clinic features."""
import app, tempfile, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
from reportlab.pdfgen.canvas import Canvas
app.crypt=lambda data,protect:data
app.PRACTICE=True
with tempfile.TemporaryDirectory() as tmp, app.server(Path(tmp)/'practice.sqlite') as s,sync_playwright() as pw:
    threading.Thread(target=s.serve_forever,daemon=True).start()
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    p=browser.new_page()
    p.set_default_timeout(9000)
    p.on('pageerror',lambda e: print('Error',e,flush=True))
    p.goto(s.origin+'/#'+app.TOKEN)
    p.fill('#staffName','Test Admin')
    p.fill('#newPin','0391')
    p.fill('#repeatPin','0391')
    def click(text):
        p.get_by_role('button',name=text,exact=True).first.click()
    click('Create administrator')
    p.wait_for_selector('#daily')
    p.click('[data-act=worklist][data-id="9"]')
    p.fill('#stockItem','Example 30 mg tablets')
    p.fill('[name=quantity]','2')
    p.fill('[name=minimum]','5')
    p.click('#recordBalance')
    p.wait_for_selector('.tiles .attention[data-id="9"]')
    click('＋ New patient')
    p.fill('[name=firstName]','Example')
    p.fill('[name=allergies]','Fictional reaction')
    p.select_option('#companyChoice','CTG')
    p.fill('[name=complaint]','Cough')
    p.fill('[name=sickDays]','3')
    p.select_option('[name=labPending]','1')
    p.check('.treatment-options [value=Medications]')
    assert 'Fictional reaction' in p.inner_text('.med-picker')
    p.click('.med-picker [data-act=close]')
    click('Save visit')
    p.wait_for_selector('.clinical-tools')
    assert 'Fictional reaction' in p.inner_text('.allergy')
    pdf=Path(tmp)/'synthetic.pdf'
    c=Canvas(str(pdf))
    c.drawString(40,760,'Collected 20/11/2025 09:45')
    c.drawString(40,700,'Hb 10 g/dL (11-14)')
    c.save()
    click('＋ Lab results')
    p.set_input_files('#attachment',pdf)
    click('Confirm and save')
    p.wait_for_selector('#labRows fieldset')
    assert p.input_value('[name=sampleDay]')=='2025-11-20'
    p.click('#readArea')
    canvas=p.locator('.area-picker canvas').first
    canvas.scroll_into_view_if_needed()
    area=canvas.bounding_box()
    p.mouse.move(area['x']+3,area['y']+area['height']*.125)
    p.mouse.down()
    p.mouse.move(area['x']+area['width']*.65,area['y']+area['height']*.21,steps=6)
    p.mouse.up()
    click('Read selection')
    p.wait_for_selector('.area-picker',state='detached',timeout=60000)
    assert p.locator('#labRows fieldset').count()==1
    for checkbox in p.locator('dialog input[type=checkbox]').all():checkbox.check()
    click('Save reviewed results')
    p.wait_for_selector('dialog',state='hidden')
    click('Laboratory history')
    assert 'Below' in p.inner_text('dialog')
    p.click('dialog [data-act=close]')
    assert p.evaluate('''()=>{
        const old={category:'Laboratory results',id:'first'}
        const revised={...old,id:'second',prior:'first'}
        const repeat={...old,id:'third'}
        return currentLabReports([old,revised,repeat]).map(f=>f.id)
    }''')==['second','third']
    click('Patient documents')
    p.fill('#fileTerm','Collected')
    click('Search scans')
    p.wait_for_selector('#fileMatches button')
    click('Complete file')
    p.wait_for_selector('#fileMatches a')
    assert 'pages' in p.inner_text('#fileMatches')
    p.click('dialog [data-act=close]')
    click('Patient register')
    p.click('.tiles [data-id="6"]')
    p.click('[data-act=openWork]')
    click('＋ New Visit')
    assert p.input_value('[name=allergies]')=='Fictional reaction'
    p.on('dialog',lambda d:d.accept())
    click('Cancel')
    click('Statistics')
    click('Management')
    p.wait_for_selector('[data-act=printManagement]')
    assert 'Sick' in p.inner_text('#metrics') or 'sick leave' in p.inner_text('#metrics')
    print('Clinic UI passed')
