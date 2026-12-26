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
    p.set_default_timeout(45000)
    p.on('pageerror',lambda e: print('Error',e,flush=True))
    p.goto(s.origin+'/#'+app.TOKEN)
    p.fill('#staffName','Test Admin')
    p.fill('#newPin','0391')
    p.fill('#repeatPin','0391')
    def click(text):
        p.get_by_role('button',name=text,exact=True).first.click()
    click('Create administrator')
    p.wait_for_selector('#daily')
    p.click('[data-act=new]')
    p.fill('[name=firstName]','Example')
    p.select_option('#companyChoice','CTG')
    p.fill('[name=complaint]','Example & notes')
    from reportlab.pdfgen.canvas import Canvas
    p.fill('[name=weightKg]','72')
    p.fill('[name=heightCm]','180')
    assert p.inner_text('#examBMI')=='22.2'
    p.fill('[name=bp]','120/81')
    p.fill('[name=examFindings]','Fictional finding')
    click('Save visit')
    p.wait_for_selector('.clinical-tools')
    p.click('[data-act=upload]')
    file=Path(tmp)/'test.pdf'
    c=Canvas(str(file),pagesize=(520,230))
    c.setFont('Helvetica',18)
    c.drawString(15,200,'Patient name: Example')
    c.drawString(15,166,'BP: 115/75   Pulse: 80   SpO2: 96%')
    c.drawString(15,128,'Temp: 37.0 C   RR: 16   Glucose: 5.2 mmol/L')
    c.setFont('Times-Italic',42)
    c.drawString(12,38,'Pain for two days')
    c.save()
    p.set_input_files('#attachment',str(file))
    p.click('#confirmUpload')
    p.wait_for_selector('#commitExam')
    assert p.input_value('[name=check_bp]')=='115/75'
    assert p.input_value('[name=check_pulse]')=='80'
    assert p.input_value('[name=check_glucoseUnit]')=='mmol/L'
    assert not p.locator('[data-accept]:checked').count()
    assert '120/81' in p.inner_text('#clinicalChecks')
    assert p.locator('.review-state.conflict').count()>=1
    p.click('#termsPanel summary')
    p.fill('#termQuery','SOB')
    assert 'shortness of breath' in p.inner_text('#termMatches')
    p.click('#termsPanel summary')
    p.click('#selectLine')
    box=p.locator('#notePages canvas').bounding_box()
    p.mouse.move(box['x']+2,box['y']+box['height']*.65)
    p.mouse.down()
    p.mouse.move(box['x']+box['width']*.63,box['y']+box['height']*.93)
    p.mouse.up()
    p.wait_for_selector('#lineText')
    assert 'pain' in p.input_value('#lineText').lower()
    print('Synthetic italic line:',p.input_value('#lineText'),flush=True)
    p.click('#guides summary')
    p.once('dialog',lambda d:d.accept('Sample form line'))
    p.click('#newLayout')
    p.wait_for_selector('[data-crop]')
    p.click('#guides summary')
    p.fill('#lineText','SOB')
    assert p.locator('#inkState .edited').count()==1
    p.once('dialog',lambda d:d.dismiss())
    p.click('#inkTerms button')
    assert p.input_value('#lineText')=='SOB'
    p.once('dialog',lambda d:d.accept())
    p.click('#inkTerms button')
    assert p.input_value('#lineText')=='shortness of breath'
    p.fill('#lineText','Pain for two days')
    p.click('#copyLine')
    p.click('[name=check_pulse]')
    assert p.locator('#notePages canvas').evaluate('c=>parseInt(c.style.width)')>100
    for k in ['examNotes','pulse']:p.check('[data-accept='+k+']')
    p.fill('#examReason','Checked source')
    p.click('#commitExam')
    assert 'verify' in p.inner_text('#examError')
    p.check('#verifyNote')
    p.click('#commitExam')
    p.wait_for_selector('.exam-review',state='hidden')
    assert p.evaluate("db.visits[0].bp==='120/81' && db.visits[0].pulse==='80' && db.visits[0].examNotes==='Pain for two days'")
    assert 'Test Admin' in p.inner_text('.documents')
    assert p.evaluate('Object.values(db.reviewStats)[0].total')==2
    assert 'Examination notes' in p.evaluate('reviewDashboard(db.visits)')
    p.click('[data-act=follow]')
    assert p.input_value('[name=pulse]')==''
    p.fill('[name=pulse]','92')
    p.fill('[name=complaint]','Fictional return')
    click('Save visit')
    p.click('[data-act=vitalHistory]')
    p.select_option('#measure','pulse')
    assert p.locator('.vital-bars b').all_text_contents()==['80','92']
    assert p.locator('.vital-table tbody tr').count()==2
    assert p.evaluate("examIdentity('MSS20010101.99',db.patients[patient],db.visits[0]).blocked")
    assert p.evaluate("examCandidates('BP 120/80 BP 110/70').conflicts.has('bp')")
    p.click('dialog [data-act=close]')
    from PIL import Image,ImageDraw,ImageFont
    img=Image.new('RGB',(1100,380),'white')
    pen=ImageDraw.Draw(img)
    font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',44)
    for i,text in enumerate(('BP: 122/80   Pulse: 83','Respiratory rate: 18','Temperature: 37.0 C')):
        pen.text((45,35+100*i),text,fill='black',font=font)
    image=Path(tmp)/'scan.png'
    img.save(image)
    p.locator('[data-act=upload]').first.click()
    p.set_input_files('#attachment',str(image))
    p.click('#confirmUpload')
    p.wait_for_selector('#commitExam')
    assert p.input_value('[name=check_pulse]')=='83',p.inner_text('#noteReview')
    p.click('.exam-review [data-act=close]')
    assert p.evaluate("db.visits.at(-1).pulse==='92'")
    width,height,edges,rotation,reading,checks=p.evaluate(r"""async ()=>{
  const c=document.createElement('canvas')
  c.width=900;c.height=700
  const ctx=c.getContext('2d')
  ctx.fillStyle='#292929';ctx.fillRect(0,0,900,700)
  ctx.fillStyle='white'
  ctx.beginPath();ctx.moveTo(90,80);ctx.lineTo(815,38);ctx.lineTo(850,630);ctx.lineTo(55,650);ctx.fill()
  const {page,warnings}=examPhoto(c)
  const s=document.createElement('canvas')
  s.width=850;s.height=420
  const g=s.getContext('2d')
  g.fillStyle='white';g.fillRect(0,0,850,420);g.fillStyle='black';g.font='38px sans-serif'
  for(const [i,line] of ['Patient name: Alex Example','Blood pressure: 120/80','Respiratory rate: 18','Temperature: 37.0 C','Review and assessment'].entries())g.fillText(line,25,55+i*70)
  const sheet={}
  const data=await examPageText(rotateLab(s,90),()=>true,sheet)
  const checks=examChecks('Visit date: 01/01/2023\nAllergies: Penicillin\nBP 135/85\nIbuprofen 200 mg\nParacetamol 500 mg',{allergies:'No known allergies'},{date:'2025-01-01',bp:'120/80',medications:[{name:'Ibuprofen',strength:'400 mg'}]})
  return [page.width,page.height,warnings,sheet.warnings,data,checks]
}""")
    assert width<850 and height<660 and 'Page edges' in edges[0]
    assert '270' in str(rotation) and '120/80' in reading
    assert len(checks)==5,checks
    # Segmentation of low-contrast pen on uneven paper in both tilt directions.
    samples=p.evaluate("""()=>{
      const results=[]
      for(const angle of [0,5,-8])for(const color of ['#222','#a3acbf']){
        const c=document.createElement('canvas')
        c.width=820;c.height=380
        const ctx=c.getContext('2d')
        const paper=ctx.createLinearGradient(0,0,820,0)
        paper.addColorStop(0,'#e1e1e1');paper.addColorStop(1,'#ffffff')
        ctx.fillStyle=paper;ctx.fillRect(0,0,820,380)
        ctx.translate(410,190);ctx.rotate(angle*Math.PI/180);ctx.translate(-410,-190)
        ctx.fillStyle=color;ctx.font='italic 49px serif'
        ;['Pain for two days','No fever','Return tomorrow'].forEach((t,i)=>ctx.fillText(t,112,102+i*90))
        results.push([angle,color,handwritingLines(c,[0,0,820,380]).map(l=>[l.clean.width,l.clean.height])])
      }
      return results
    }""")
    assert all(len(lines)==3 for _,_,lines in samples),samples
    # A blank printed grid must never be treated as a line of handwriting.
    forms=dict(p.evaluate("""()=>{
      const results=[]
      for(const kind of ['grid','tight','blue','empty']){
        const c=document.createElement('canvas')
        c.width=1200;c.height=240
        const ctx=c.getContext('2d')
        ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height)
        ctx.fillStyle='#444'
        if(kind!=='tight'){
          for(let y=10;y<=230;y+=70)ctx.fillRect(32,y,990,3)
          for(const x of [32,1019])ctx.fillRect(x,10,5,212)
        }
        if(kind==='blue'){
          ctx.font='32px sans-serif'
          for(let i=0;i<3;i++)ctx.fillText('Label '+i,54,76+i*70)
        }
        ctx.fillStyle=kind==='blue'?'#4153ad':'#202020'
        ctx.font='italic 49px serif'
        if(kind!=='empty')['Pain for two days','No fever','Return tomorrow'].forEach((t,i)=>ctx.fillText(t,241,76+i*(kind==='tight'?46:70)))
        try{
          results.push([kind,handwritingLines(c,[0,0,1200,240],false,kind==='blue').map(l=>[l.clean.width,l.clean.height])])
        }catch(e){results.push([kind,e.message])}
      }
      return results
    }"""))
    for kind in ('grid','blue','tight'):
        assert len(forms[kind])==3 and all(w<400 for w,h in forms[kind]),forms
    assert forms['empty'].startswith('No clear writing'),forms
    assert p.evaluate("""()=>{
        const c=document.createElement('canvas')
        try{handwritingLines(c,[0,0,300,150])}catch(e){return e.message.includes('No clear writing')}
        return false
    }""")
    p.locator('[data-act=upload]').first.click()
    p.select_option('dialog [name=category]','Medical Report')
    file=Path(tmp)/'report.pdf'
    c=Canvas(str(file),pagesize=(540,210))
    c.setFont('Times-Italic',40)
    c.rect(12,18,510,176)
    c.line(12,106,522,106)
    c.setFont('Helvetica',18)
    c.drawString(24,135,'Findings')
    c.drawString(24,52,'Plan')
    c.setFillColorRGB(.18,.23,.61)
    c.setFont('Times-Italic',40)
    c.drawString(125,135,'No fever')
    c.drawString(125,52,'Return tomorrow')
    c.save()
    p.set_input_files('#attachment',str(file))
    p.click('#confirmUpload')
    click('Read handwritten notes')
    p.check('#blueInk')
    p.click('#selectLine')
    box=p.locator('#notePages canvas').bounding_box()
    p.mouse.move(box['x']+3,box['y']+3)
    p.mouse.down()
    p.mouse.move(box['x']+box['width']-3,box['y']+box['height']-3)
    p.mouse.up()
    p.wait_for_selector('#lineText')
    assert 'Line 1 of 2' in p.inner_text('#lineStatus'),p.inner_text('#lineStatus')
    assert 'Blue pen filter used' in p.inner_text('#inkChecks')
    print('Blue pen on form:',p.input_value('#lineText'),flush=True)
    assert 'fever' in p.input_value('#lineText').lower()
    p.fill('#lineText','Manual correction')
    p.click('#retryInk')
    p.wait_for_selector('#retryInk:enabled')
    assert p.input_value('#lineText')=='Manual correction'
    p.click('#copyLine')
    p.wait_for_selector('#lineText')
    assert 'Line 2 of 2' in p.inner_text('#lineStatus')
    p.click('#markLine')
    assert p.input_value('[name=check_examNotes]').endswith('Manual correction\n[illegible]')
    assert not p.is_checked('[data-accept=examNotes]')
    p.click('.exam-review [data-act=close]')
    assert p.evaluate("!db.visits.at(-1).examNotes")
    assert p.evaluate("""()=>{
      const target=document.createElement('div')
      showInkDifferences(target,'No pain at 1.5 mg','pain at 15 mg')
      return [...target.querySelectorAll('mark')].map(m=>m.textContent)
    }""")==['No','1.5','15']
    p.locator('[data-act=upload]').first.click()
    file=Path(tmp)/'long.pdf'
    c=Canvas(str(file),pagesize=(1600,280))
    c.setFont('Times-Italic',30)
    c.drawString(30,180,'Pain in the left knee for three days after a fall at work and reports no other symptoms since the visit on Monday')
    c.drawString(30,60,'No fever or cough and no shortness of breath today')
    c.save()
    p.set_input_files('#attachment',str(file))
    p.click('#confirmUpload')
    p.wait_for_selector('#commitExam')
    p.click('#selectLine')
    box=p.locator('#notePages canvas').bounding_box()
    p.mouse.move(box['x']+2,box['y']+2)
    p.mouse.down()
    p.mouse.move(box['x']+box['width']-2,box['y']+box['height']-2)
    p.mouse.up()
    p.wait_for_selector('#lineText',timeout=120000)
    print('Long PDF:',p.input_value('#lineText'),p.inner_text('#lineStatus'),flush=True)
    assert 'sections' in p.inner_text('#lineStatus')
    assert 'left' in p.inner_text('#inkChecks').lower()
    assert 'knee' in p.input_value('#lineText').lower() and 'monday' in p.input_value('#lineText').lower()
    p.click('#ignoreLine')
    p.wait_for_selector('#lineText')
    p.fill('#lineText','Staff correction')
    p.click('#sectionInk')
    p.wait_for_selector('#sectionInk:enabled',timeout=90000)
    assert 'sections' in p.inner_text('#lineStatus')
    assert p.input_value('#lineText')=='Staff correction'
    p.click('#sectionInk')
    p.click('#stopInk')
    assert p.input_value('#lineText')=='Staff correction'
    # Simulate a partial response after the worker was stopped.
    p.evaluate('''()=>{
      window.Worker=class{
        postMessage(){
          const text=this.started?'missing [incomplete]':'Partial reading'
          this.started=true
          queueMicrotask(()=>this.onmessage({data:{text}}))
        }
        terminate(){}
      }
    }''')
    p.click('#sectionInk')
    p.wait_for_selector('#sectionInk:enabled')
    assert 'could not be read completely' in p.inner_text('#lineStatus')
    assert p.input_value('#lineText')=='Staff correction'
    assert p.is_hidden('#useAlternate')
    p.click('.exam-review [data-act=close]')
    print('Examination UI passed')
