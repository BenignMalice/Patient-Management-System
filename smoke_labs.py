"""Synthetic offline OCR integration test. Requires Playwright, Pillow and ReportLab."""
import app,threading,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.utils import ImageReader
from PIL import Image,ImageDraw,ImageFont,ImageChops

def ruled_report(out):
    im=Image.new('RGB',(1400,580),'white')
    d=ImageDraw.Draw(im)
    font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',26)
    d.text((36,22),'Laboratory Investigation Request and Results',font=font,fill='black')
    xs=[24,160,262,510,676,788,942,1100,1212,1376]
    for x in xs:d.line((x,80,x,548),fill='black',width=3)
    for y in range(80,549,52):d.line((24,y,1376,y),fill='black',width=3)
    for j,row in enumerate([
    ['Blood gas','','','CBC / FBC'],
    ['pH','','(7.35 - 7.45)','WBC','8.27','10³/µl'],
    ['PCO2','','mmHg (35-45)','Gran count','67.5','%','Gran count','5.58','10³/µl'],
    ['PO2','','mmHg (80-100)','Lymph','26.1','%','Lymph','2.16','10³/µl'],
    ['BE','','(-2 to 2)','Mono','6.4','%','Mono','0.53','10³/µl'],
    ['HCO3','','mmol/L (22-26)','RBC','4.56','10⁶/µl'],
    ['Na+','138','mmol/L (135-145)','Hb','13.2','g/dL'],
    ['K+','3.9','mmol/L (3.5-5)','MCV','88','fL'],
    ['Cl','101','mmol/L (98-107)','MCH','28.6','pg']]):
     for i,t in enumerate(row):d.text((xs[i]+8,89+j*52),t,font=font,fill='#a22' if i in (1,4,7) else 'black')
    im.save(out/'grid.jpg',quality=90)

def samples(out):
    ruled_report(out)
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
    shade=Image.linear_gradient('L').rotate(90).resize(im.size).point(lambda v:75+int(v*.7))
    ImageChops.multiply(im,shade.convert('RGB')).save(out/'shade.jpg',quality=84)
    im.rotate(-7,resample=Image.Resampling.BICUBIC,expand=True,fillcolor='white').save(out/'tilted.jpg',quality=80)
    pdf=Canvas(str(out/'sample.pdf'),pagesize=im.size)
    pdf.drawImage(ImageReader(im),0,0)
    pdf.save()
    pdf=Canvas(str(out/'typed.pdf'))
    for i,line in enumerate(['MSS20261224.03RD','Blood glucose 5.3 mmol/L 3.9 - 5.6',
                             'HIV Non-reactive','Dengue NS1 Negative','CRP < 5 mg/L (< 10)',
                             'Na+ 135 - 145','WBC (5 - 11.6)','Hb 13 . 5','HIV 1 & 2']):
        pdf.drawString(40,760-30*i,line)
    pdf.showPage()
    pdf.drawString(40,760,'Blood glucose 6.7 mmol/L (3.9 - 5.6)')
    pdf.drawString(40,720,'Hb:13.2 g/dL')
    pdf.drawString(40,680,'HCO3 22 mmol/L')
    for x,label in [(40,'Test'),(120,'Result'),(210,'Previous')]:
        pdf.drawString(x,620,label)
    pdf.drawString(40,595,'RBC')
    pdf.drawString(210,595,'4.77')
    pdf.drawString(40,565,'WBC 5.2 6.7')
    pdf.showPage()
    for x,label in [(40,'Test'),(120,'18/12/2026'),(220,'23/12/2026')]:
        pdf.drawString(x,710,label)
    pdf.drawString(40,670,'WBC')
    pdf.drawString(120,670,'8.1')
    pdf.drawString(40,630,'Sodium')
    pdf.drawString(220,630,'138')
    pdf.showPage()
    for x,label in [(40,'Test'),(120,'08:15'),(220,'14:00')]:
        pdf.drawString(x,710,label)
    pdf.drawString(40,670,'Glucose')
    pdf.drawString(120,670,'5.6')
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
        p.evaluate("()=>{const el=document.createElement('input');el.type='file';el.id='scanner';document.body.append(el)}")
        p.set_input_files('#scanner',str(out/'typed.pdf'))
        result=p.evaluate('''async()=>{
            const el=document.querySelector('#scanner')
            const {rows,ids}=await scanLab(el.files[0],true,()=>true,{})
            el.remove()
            if(!rows.filter(r=>r.page>=3).every(r=>r.ambiguous&&r.header&&!r.retry&&r.strip.height>0))
                throw Error('Missing date or time column warning')
            return [[...ids],rows.map(r=>[r.page,r.test,r.value,r.unit,r.range,r.source])]
        }''')
        assert result==[['MSS20261224.03RD'],[
            [1,'Blood glucose','5.3','mmol/L','3.9 - 5.6','PDF text'],
            [1,'HIV','Non-reactive','','','PDF text'],
            [1,'Dengue NS1','Negative','','','PDF text'],
            [1,'CRP','<5','mg/L','< 10','PDF text'],
            [2,'Blood glucose','6.7','mmol/L','3.9 - 5.6','PDF text'],
            [2,'Hb','13.2','g/dL','','PDF text'],
            [2,'HCO3','22','mmol/L','','PDF text'],
            [2,'RBC','','','','PDF text'],
            [2,'WBC','','','','PDF text'],
            [3,'WBC','','','','PDF text'],
            [3,'Sodium','','','','PDF text'],
            [4,'Glucose','','','','PDF text']]], result
        expected={'WBC':'8.27','Gran (%)':'67.5','Gran':'5.58','Lymph (%)':'26.1','Lymph':'2.16',
                  'Mono (%)':'6.4','Mono':'0.53','RBC':'4.56','Hb':'13.2','Sodium':'138'}
        for photo in ['tilted.jpg','shade.jpg']:
            p.evaluate("()=>{const el=document.createElement('input');el.type='file';el.id='photo';document.body.append(el)}")
            p.set_input_files('#photo',str(out/photo))
            readings=p.evaluate("""async()=>{
                const el=document.querySelector('#photo')
                const {rows}=await scanLab(el.files[0],false,()=>true,{})
                el.remove()
                if(rows.some(r=>r.retry&&r.retry!==({'Gran (%)':'67.5','Lymph':'2.16'})[r.test]))
                    throw Error('Unexpected suggestion on photo')
                return rows.map(r=>[r.test,r.value,r.conflict])
            }""")
            assert len(readings)==len(expected) and {r[0] for r in readings}==set(expected), readings
            assert all(v==expected[k] or (not v and conflict) for k,v,conflict in readings), readings
            # The shaded sample produces both 2:16 and 2.16. Require review
            # for this punctuation disagreement as well as the conflicting Gran count.
            permitted_blanks={'Gran (%)','Lymph'} if photo=='shade.jpg' else set()
            assert {k for k,v,c in readings if not v}<=permitted_blanks, readings
        p.evaluate("()=>{const el=document.createElement('input');el.type='file';el.id='grid';document.body.append(el)}")
        p.set_input_files('#grid',str(out/'grid.jpg'))
        grid=p.evaluate("""async()=>{
            const el=document.querySelector('#grid')
            const {rows}=await scanLab(el.files[0],false,()=>true,{})
            el.remove()
            for(const r of rows.filter(r=>!r.value)){
                const host=document.createElement('div')
                labEditor(host,r)
                const button=host.querySelector('.lab-number button')
                const input=host.querySelector('[data-col=value]')
                const check=host.querySelector('[type=checkbox]')
                if(!button||input.value||r.retry!==({Hb:'13.2',Potassium:'3.9'})[r.test])
                    throw Error('Unexpected retry for '+r.test)
                check.checked=true
                button.click()
                if(input.value!==r.retry||check.checked||!button.disabled)
                    throw Error('Accepting a suggestion must reset confirmation')
            }
            return rows.map(r=>[r.test,r.value,r.unit,r.exponent,r.unclearNumber||r.conflict])
        }""")
        expected={k+(' (absolute)' if k in ('Gran','Lymph','Mono') else ''):v for k,v in expected.items()}
        expected.update(Potassium='3.9',MCV='88',Chloride='101',MCH='28.6')
        assert len(grid)==14 and {r[0] for r in grid}==set(expected),grid
        assert all(v==expected[k] or (not v and flag) for k,v,u,e,flag in grid),grid
        assert sum(bool(r[1]) for r in grid)>=12,grid
        assert any(k=='WBC' and e and not u for k,v,u,e,f in grid),grid
        assert any(k=='Sodium' and u=='mmol/L' for k,v,u,e,f in grid),grid
        assert p.evaluate('''()=>{
            const r={x:10,y:15,height:12,test:'Hb',value:'13.1',unit:'g/dL',range:'',right:60}
            const rows=[r]
            mergeLabReadings(rows,[{...r,value:'13.7'}])
            return [rows.length,r.conflict,r.value]
        }''')==[1,True,'']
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
            assert p.locator('#labRows .lab-strip').count()==len(tests)==10, (tests,values)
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
