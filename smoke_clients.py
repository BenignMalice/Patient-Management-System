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
    def click(text):
        p.get_by_role('button',name=text,exact=True).first.click()
    click('Client reports')
    assert 'No SLS visits' in p.inner_text('main')
    for client,name in [('SLS','Sampletest'),('DOS','Differentxyz')]:
        click('Patient register')
        click('＋ New patient')
        p.fill('[name=firstName]',name)
        p.select_option('#companyChoice',client)
        if client=='SLS':p.fill('[name=employee]','123')
        p.fill('[name=complaint]','Secret complaint')
        click('Save visit')
        p.wait_for_selector('.documents')
    click('Client reports')
    assert 'Sampletest' in p.inner_text('#clientPaper') and 'Differentxyz' not in p.inner_text('#clientPaper')
    click('Edit')
    p.fill('[data-report-key=notes]','Report only')
    p.fill('#clientReason','Client request')
    click('Save report')
    p.wait_for_selector('dialog',state='hidden')
    p.click('button[data-client=DOS]')
    assert 'Sampletest' not in p.inner_text('#clientPaper')
    p.click('button[data-client=SLS]')
    assert 'Report only' in p.inner_text('#clientPaper')
    with p.expect_download() as download:
        click('Download Word')
    from test_client_reports import contents
    assert 'Report only' in contents(download.value.path().read_bytes())
    p.emulate_media(media='print')
    assert not p.locator('header').is_visible()
    assert p.locator('#clientPaper').is_visible()
    assert not p.locator('#reportNotes').is_visible()
    p.emulate_media(media='screen')
    click('Email report')
    p.fill('#clientRecipient','review@example.test')
    click('Open Outlook draft')
    p.wait_for_selector('dialog',state='hidden')
    assert drafts[0][0]=='review@example.test'
    assert 'Report only' in contents(drafts[0][1][0][1])
    assert not errors,errors
    print('Client reports UI passed')
    browser.close()
    s.shutdown()
