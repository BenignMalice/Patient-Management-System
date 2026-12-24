"""Synthetic offline OCR integration test. Requires Playwright, Pillow and ReportLab."""
import app,threading,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.utils import ImageReader
from PIL import Image,ImageDraw,ImageFont

def samples(out):
    im=Image.new('RGB',(1400,510),'white')
    d=ImageDraw.Draw(im)
    font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',27)
    d.text((30,20),'Laboratory Investigation Request and Results',font=font,fill='black')
    d.text((30,100),'Blood gas',font=font,fill='black')
    d.text((430,100),'CBC / FBC',font=font,fill='black')
    for j,cols in enumerate([['WBC','8.27','(5 - 11.6)'],['Gran count','67.5','%   (43.6 - 73.4)','Gran count','5.58'],['Lymph','26.1','%   (19.1 - 48.5)','Lymph','2.16'],['Mono','6.4','%   (4.36 - 7.34)','Mono','0.53'],['RBC','4.56','(3.79 - 5.78)'],['Hb','13.2','g/dl   (12 - 15)']]):
     for i,v in enumerate(cols):d.text(([430,625,740,1020,1230][i],165+j*53),v,font=font,fill='#aa2222' if i%2 else 'black')
    for x,t in [(32,'Na+'),(180,'138'),(270,'mmol/l')]:d.text((x,430),t,font=font,fill='black')
    im.save(out/'sample.png')
    pdf=Canvas(str(out/'sample.pdf'),pagesize=im.size)
    pdf.drawImage(ImageReader(im),0,0)
    pdf.save()

app.crypt=lambda data,protect:data
app.PRACTICE=True
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    out=Path(tmp)
    samples(out)
    path=out/'practice.sqlite'
    with app.server(path) as s:
        threading.Thread(target=s.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
        p=browser.new_page()
        p.set_default_timeout(30000)
        external=[]
        p.on('request',lambda r:external.append(r.url) if r.url.startswith('http') and not r.url.startswith(s.origin+'/') else None)
        p.goto(s.origin+'/#'+app.TOKEN)
        p.fill('#staffName','Test Admin')
        p.fill('#newPin','0391')
        p.fill('#repeatPin','0391')
        p.get_by_role('button',name='Create administrator',exact=True).click()
        p.wait_for_selector('#daily')
        def click(name):
            p.get_by_role('button',name=name,exact=True).first.click()
        click('＋ New patient')
        p.fill('[name=firstName]','Fictional')
        p.fill('[name=complaint]','Testing')
        p.select_option('#companyChoice','CTG')
        p.set_input_files('[data-kind=lab] input',str(out/'sample.png'))
        click('Confirm document')
        click('Save visit')
        for ext in ['png','pdf']:
            if ext=='pdf':
                click('＋ Lab results')
                p.set_input_files('#attachment',str(out/'sample.pdf'))
                click('Confirm and save')
                p.locator('#labOrder article').last.locator('summary').click()
                p.wait_for_selector('#labOrder canvas')
                p.locator('#labOrder .earlier').last.click()
                assert '.pdf' in p.locator('#labOrder article').first.inner_text()
                click('Confirm order')
            p.get_by_text('Review lab results',exact=True).wait_for()
            p.wait_for_selector('#labRows fieldset')
            tests=p.locator('#labRows [data-col=test]').evaluate_all('els=>els.map(e=>e.value)')
            values=p.locator('#labRows [data-col=value]').evaluate_all('els=>els.map(e=>e.value)')
            assert values[tests.index('WBC')]=='8.27', (tests,values)
            assert values[tests.index('Gran (%)')]=='67.5' and '5.58' in values
            click('Save reviewed results')
            assert p.locator('dialog').is_visible()
            assert 'labs' not in app.update(path,'load',b'',None)['visits'][0]['documents'][-1]
            for checkbox in p.locator('dialog input[type=checkbox]').all():checkbox.check()
            p.locator('#labRows [data-col=range]').first.fill('5 - 11.6')
            assert not p.locator('#labRows input[type=checkbox]').first.is_checked()
            p.locator('#labRows input[type=checkbox]').first.check()
            click('Save reviewed results')
            p.wait_for_selector('dialog',state='hidden')
        db=app.update(path,'load',b'',None)
        assert len(db['visits'][0]['documents'])==2
        for doc in db['visits'][0]['documents']:
            assert doc['labs']['rows'][0]['range']=='5 - 11.6'
        v=db['visits'][0]
        assert db['labOrders'][v['pid']][v['date']]==[d['id'] for d in reversed(v['documents'])]
        assert '.pdf' in p.locator('.documents [data-act=viewDoc]').first.inner_text()
        p.locator('.documents [data-act=viewDoc]').first.click()
        p.wait_for_selector('#turnLeft:enabled')
        click('Rotate left')
        p.evaluate('window.print=()=>{window.printed=true}')
        click('Print')
        p.wait_for_selector('#printDoc:enabled')
        assert p.evaluate('window.printed')
        assert p.locator('.doc-print canvas').evaluate('c=>c.height>c.width')
        p.emulate_media(media='print')
        assert not p.locator('main').is_visible()
        assert not p.locator('dialog').is_visible()
        assert p.locator('.doc-print canvas').is_visible()
        p.emulate_media(media='screen')
        click('Close')
        click('Patient register')
        click('Daily register')
        click('Tests')
        reports=p.locator('.day-scroll tbody td').nth(15).locator('button')
        assert reports.all_inner_texts()==['Laboratory report 1 of 2','Laboratory report 2 of 2']
        reports.first.click()
        p.wait_for_selector('#turnLeft:enabled')
        assert p.locator('.doc-view a').get_attribute('download').endswith('.pdf')
        assert 'Report 1 of 2' in p.inner_text('.doc-view')
        click('Close')
        click('Documents')
        p.locator('.day-files button').last.click()
        p.wait_for_selector('#turnLeft:enabled')
        assert p.locator('.doc-view a').get_attribute('download').endswith('.png')
        click('Close')
        p.locator('[data-act=dayPatient]').first.click()
        remove=p.locator('.documents [data-act=removeDocument]')
        remove.first.click()
        assert 'reviewed results' in p.inner_text('dialog')
        assert p.is_disabled('#confirmRemoval')
        p.fill('#removeReason','   ')
        assert p.is_disabled('#confirmRemoval')
        click('Cancel')
        assert remove.count()==2
        remove.first.click()
        p.fill('#removeReason','Uploaded to the wrong visit')
        click('Remove document')
        p.wait_for_selector('dialog',state='hidden')
        assert remove.count()==1
        assert '.png' in p.locator('.documents [data-act=viewDoc]').inner_text()
        assert p.locator('.lab-summary').count()==1
        click('‹ Back')
        assert reports.count()==1
        assert p.locator('.day-files button').count()==1
        click('Activity audit')
        p.fill('#auditQuery','Uploaded to the wrong visit')
        click('Search activity')
        p.get_by_text('Removed with document',exact=True).wait_for()
        assert 'Removed document' in p.inner_text('dialog')
        assert not external
        print('Image and PDF review passed offline')
        browser.close()
        s.shutdown()
