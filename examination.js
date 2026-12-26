'use strict'
const vitalLabels={vitalTime:'Observation time',bp:'Blood pressure (mmHg)',pulse:'Pulse (bpm)',respRate:'Respiratory rate (/min)',spo2:'SpO₂ (%)',tempC:'Temperature (°C)',glucose:'Blood glucose reading',glucoseUnit:'Glucose unit',weightKg:'Weight (kg)',heightCm:'Height (cm)'}
const narrativeLabels={examHistory:'Clinical history',examFindings:'Examination findings',examPlan:'Assessment and plan',examNotes:'Clinical transcription'}
const examLabels={...vitalLabels,...narrativeLabels}
const glucoseUnits=['mmol/L','mg/dL']
const bmiOf=v=>+v.heightCm>0&&+v.weightKg>0?(+v.weightKg/(+v.heightCm/100)**2).toFixed(1):''
const vitalKeys=Object.keys(vitalLabels).filter(k=>!['vitalTime','glucoseUnit'].includes(k))
function examInput(k,value='',name=k){
  const type=k==='glucoseUnit'?'select':k==='vitalTime'?'time':k in narrativeLabels?'area':'text'
  const html=field(name,value,type==='select'?glucoseUnits:null,type,false,examLabels[k])
  if(type!=='text')return html
  return html.replace('<input ',k==='bp'?'<input placeholder="120/80" maxlength="7" pattern="[0-9]{1,3}/[0-9]{1,3}" ':
    '<input inputmode="decimal" maxlength="8" pattern="'+(['pulse','respRate'].includes(k)?'[0-9]{1,3}':'[0-9]{1,4}([.][0-9]{1,3})?')+'" ')
}
function examinationForm(v){
  return '<section class="observations"><div class="row"><h2>Vital signs</h2>'+(patient?btn('vitalHistory','Vital signs history'):'')+'</div>'+
    '<p>Record one set for this visit. Leave unmeasured values blank.</p><div class="vital-grid">'+
    Object.keys(vitalLabels).map(k=>examInput(k,v[k])).join('')+'<div class="bmi-box">BMI (kg/m²)<strong id="examBMI"></strong></div></div>'+
    '</section><section><h2>Clinical examination</h2>'+grid(...Object.keys(narrativeLabels).map(k=>examInput(k,v[k])))+
    '<small>Upload examination notes beside the chief complaint. Review suggested text after saving the visit.</small></section>'
}
function bindVitals(){
  const el=$('form').elements
  const update=()=>{
    $('#examBMI').textContent=bmiOf({weightKg:el.weightKg.value,heightCm:el.heightCm.value})||'—'
    const incomplete=!!el.glucose.value!==!!el.glucoseUnit.value
    el.glucoseUnit.setCustomValidity(incomplete?'Record blood glucose and its unit together.':'')
    el.spo2.setCustomValidity(+el.spo2.value>100?'Check oxygen saturation. Maximum 100%.':'')
  }
  $('form').addEventListener('input',update)
  update()
}
function vitalSummary(v){
  const units={bp:'mmHg',pulse:'bpm',tempC:'°C',spo2:'%',respRate:'/min',glucose:v.glucoseUnit,weightKg:'kg',heightCm:'cm'}
  return vitalKeys.filter(k=>v[k]).map(k=>vitalLabels[k].split(' (')[0]+' '+v[k]+' '+units[k]).join(' · ')
}
function examDetails(v,fieldFn,group){
  const items=Object.keys(vitalLabels).filter(k=>v[k]).map(k=>fieldFn(k,v[k],vitalLabels[k]))
  if(bmiOf(v))items.push(fieldFn('bmi',bmiOf(v),'BMI (kg/m²)'))
  const text=Object.keys(narrativeLabels).filter(k=>v[k]).map(k=>fieldFn(k,v[k],narrativeLabels[k]))
  return (items.length?group('Vital signs','M2 12h5l3-8 4 16 3-8h5',items.join(''),'visit-pair'):'')+
    (text.length?group('Clinical examination','M5 3h14v18H5ZM8 8h8M8 12h8M8 16h5',text.join(''),'visit-care'):'')
}
function vitalHistory(){
  const p=db.patients[patient]
  noteView('Viewed vital signs history',p.patientNumber)
  const vs=mine(patient).filter(v=>vitalKeys.some(k=>v[k])).sort((a,b)=>(b.date+(b.vitalTime||b.arrival)).localeCompare(a.date+(a.vitalTime||a.arrival)))
  const series=[...new Set(vs.flatMap(v=>vitalKeys.filter(k=>v[k]).flatMap(k=>k==='bp'?['Systolic','Diastolic']:k==='glucose'?['Glucose · '+v.glucoseUnit]:[k])))]
  modal('<div class="lab-review"><div class="row"><h2>Vital signs history</h2>'+btn('close','Close')+'</div><p>'+esc(p.name+' · '+p.patientNumber)+'</p>'+
    (!vs.length?'<p>No observations recorded yet.</p>':'<label>Measurement<select id="measure">'+series.map(k=>'<option value="'+esc(k)+'">'+esc(vitalLabels[k]||k+(k.includes('Glucose')?'':' (mmHg)'))+'</option>').join('')+'</select></label><div id="vitalTrend"></div>'+
    '<div class="vital-table"><table><thead><tr><th>Visit</th>'+vitalKeys.map(k=>'<th>'+vitalLabels[k]+'</th>').join('')+'<th>BMI</th></tr></thead><tbody>'+
    vs.map(v=>'<tr><td>'+esc(displayDate(v.date)+' '+(v.vitalTime||''))+'<br>'+($('form')?esc(v.number):btn('openWork',v.number,v.id,'link'))+'</td>'+
      vitalKeys.map(k=>'<td>'+esc(v[k]?v[k]+(k==='glucose'?' '+v.glucoseUnit:''):'—')+'</td>').join('')+'<td>'+(bmiOf(v)||'—')+'</td></tr>').join('')+'</tbody></table></div>')+'</div>')
  if(!vs.length)return
  function chart(){
    const key=$('#measure').value
    const rows=vs.map(v=>[v,key==='Systolic'||key==='Diastolic'?v.bp?.split('/')[key==='Systolic'?0:1]:key==='Glucose · '+v.glucoseUnit?v.glucose:v[key]]).filter(r=>r[1]).slice(0,10).reverse()
    const max=Math.max(1,...rows.map(r=>+r[1]))
    $('#vitalTrend').innerHTML='<small>Latest '+rows.length+' readings · oldest first</small><div class="vital-bars">'+rows.map(([v,value])=>'<div><b>'+esc(value)+'</b><i style="height:'+Math.round(value/max*85)+'px"></i><small>'+esc(displayDate(v.date))+'<br>'+esc(v.vitalTime||'')+'</small></div>').join('')+'</div>'
  }
  $('#measure').onchange=chart
  chart()
}
const readableExam=f=>['Examination notes','Medical Report','Doctor report','Radiology report'].includes(f.category)&&['png','jpg','jpeg','webp','bmp','heic','pdf'].includes(f.ext)
function examButton(f){
  if(!readableExam(f))return ''
  const r=f.examReview
  return '<div class="actions">'+btn('readExam',r?'Review again':f.category==='Examination notes'?'Read examination notes':'Read handwritten notes',f.id)+
    (r?'<small>'+esc('Reviewed by '+r.reviewer+' · '+displayStamp(r.confirmedAt)+' · '+r.fields.map(k=>examLabels[k]).join(', '))+'</small>':'')+'</div>'
}
// Capture only numbers next to explicit labels. Never correct digits or infer units.
function examCandidates(text){
  const result={},conflicts=new Set()
  const put=(k,x)=>{
    if(result[k]&&result[k]!==x)conflicts.add(k)
    result[k]=x
  }
  const rules={
    bp:/\b(?:BP|B\/P|blood pressure)\s*[:=-]?\s*(\d{1,3}\s*\/\s*\d{1,3})\b/gi,
    pulse:/\b(?:pulse(?: rate)?|HR|heart rate|PR)\s*[:=-]?\s*(\d{1,3})\b(?!\.\d)/gi,
    respRate:/\b(?:RR|resp(?:iratory)? rate)\s*[:=-]?\s*(\d{1,3})\b(?!\.\d)/gi,
    spo2:/\b(?:SpO[2₂]|O2 sat|saturation)\s*[:=-]?\s*(\d{1,3}(?:\.\d+)?)\s*%/gi,
    tempC:/\b(?:temperature|temp|T)\s*[:=-]?\s*(\d{2}(?:\.\d+)?)\s*°?\s*C\b/gi,
    weightKg:/\b(?:weight|wt)\s*[:=-]?\s*(\d+(?:\.\d+)?)\s*kg\b/gi,
    heightCm:/\b(?:height|ht)\s*[:=-]?\s*(\d+(?:\.\d+)?)\s*cm\b/gi,
    glucose:/\b(?:blood glucose|glucose|BGL|RBS|CBG)\s*[:=-]?\s*(\d+(?:\.\d+)?)\s*(mmol\/l|mg\/dl)\b/gi
  }
  for(const line of text.split('\n'))for(const [k,re] of Object.entries(rules)){
    for(const m of line.matchAll(re)){
      put(k,m[1].replaceAll(' ',''))
      if(k==='glucose')put('glucoseUnit',m[2].toLowerCase()==='mg/dl'?'mg/dL':'mmol/L')
    }
  }
  if(conflicts.has('glucose')||conflicts.has('glucoseUnit')){conflicts.add('glucose');conflicts.add('glucoseUnit')}
  for(const k of conflicts)delete result[k]
  return {result,conflicts}
}
// Conservative page detector for a light sheet on a darker, visible background.
// Require a continuous border on all four sides before rectifying the image.
function examPhoto(page){
  const scale=Math.min(1,800/Math.max(page.width,page.height))
  const c=document.createElement('canvas'),w=c.width=Math.round(page.width*scale),h=c.height=Math.round(page.height*scale)
  const ctx=c.getContext('2d')
  ctx.drawImage(page,0,0,w,h)
  const d=ctx.getImageData(0,0,w,h).data
  const light=(x,y)=>d[4*(y*w+x)+1]
  const border=[]
  for(let x=0;x<w;x++)border.push(light(x,0),light(x,h-1))
  for(let y=0;y<h;y++)border.push(light(0,y),light(w-1,y))
  const bg=border.sort((a,b)=>a-b)[Math.floor(border.length*.9)]
  let edges=0,strong=0,white=0,dim=0
  const corners=[null,null,null,null],scores=[-Infinity,-Infinity,-Infinity,-Infinity]
  const boundary=[]
  for(let y=1;y<h-1;y++){
    let left=w,right=0
    for(let x=1;x<w-1;x++){
      const v=light(x,y)
      if(v>=254)white++
      if(v>130&&v<225)dim++
      const delta=Math.abs(v-light(x-1,y))+Math.abs(v-light(x,y-1))
      if(delta>10)edges++
      if(delta>65)strong++
      if(v>Math.max(bg+34,145)){
        left=Math.min(left,x);right=x
      }
    }
    if(right-left<.05*w)continue
    boundary.push([y,left,right])
    const vals=[-left/w-y/h,right/w-y/h,right/w+y/h,-left/w+y/h]
    vals.forEach((v,i)=>{
      if(v>scores[i]){scores[i]=v;corners[i]=[i===0||i===3?left:right,y]}
    })
  }
  const warnings=[]
  if(edges<w*h*.001||strong<edges*.08)warnings.push('Possible blur or low detail. Check focus.')
  if(white>w*h*.04&&dim>w*h*.18)warnings.push('Possible glare. Retake if writing is washed out.')
  let output=page
  if(bg<175&&boundary.length>.55*h){
    const [a,b,e,f]=corners
    const span=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1])
    const side=(p,q,y)=>p[0]+(q[0]-p[0])*(y-p[1])/(q[1]-p[1])
    const aligned=boundary.filter(([y,l,r])=>Math.abs(l-side(a,f,y))<w*.025&&Math.abs(r-side(b,e,y))<w*.025)
    if(aligned.length>boundary.length*.65&&Math.min(b[0]-a[0],e[0]-f[0])>w*.5&&Math.min(f[1]-a[1],e[1]-b[1])>h*.5){
      const out=document.createElement('canvas')
      const W=out.width=Math.round(Math.max(span(a,b),span(f,e))/scale)
      const H=out.height=Math.round(Math.max(span(a,f),span(b,e))/scale)
      const dest=out.getContext('2d'),image=dest.createImageData(W,H)
      const src=page.getContext('2d').getImageData(0,0,page.width,page.height).data
      // Project the unit square onto the measured page quadrilateral.
      const dx=b[0]-e[0],dy=b[1]-e[1],ex=f[0]-e[0],ey=f[1]-e[1]
      const sx=a[0]-b[0]+e[0]-f[0],sy=a[1]-b[1]+e[1]-f[1],det=dx*ey-ex*dy
      const g=(sx*ey-ex*sy)/det,k=(dx*sy-sx*dy)/det
      if(Math.abs(g)+Math.abs(k)<.8){
        for(let y=0;y<H;y++)for(let x=0;x<W;x++){
          const u=x/W,v=y/H,z=scale*(1+g*u+k*v)
          const px=Math.min(page.width-1,Math.round((a[0]+u*((1+g)*b[0]-a[0])+v*((1+k)*f[0]-a[0]))/z))
          const py=Math.min(page.height-1,Math.round((a[1]+u*((1+g)*b[1]-a[1])+v*((1+k)*f[1]-a[1]))/z))
          const i=4*(py*page.width+px),j=4*(y*W+x)
          image.data[j]=src[i];image.data[j+1]=src[i+1];image.data[j+2]=src[i+2];image.data[j+3]=255
        }
        dest.putImageData(image,0,0)
        output=out
        warnings.push('Page edges adjusted. Check margins against the original.')
      }
    }
  }
  const lit=correctLabLighting(output)
  if(lit!==output)warnings.push('Uneven lighting adjusted.')
  return {page:lit,warnings}
}
async function orientExam(page,worker,active){
  const c=document.createElement('canvas')
  const scale=Math.min(1,1050/Math.max(page.width,page.height))
  c.width=page.width*scale;c.height=page.height*scale
  c.getContext('2d').drawImage(page,0,0,c.width,c.height)
  const scores=[]
  for(const angle of [0,90,180,270]){
    if(!active())return 0
    const {data}=await worker.recognize(angle?rotateLab(c,angle):c,{}, {blocks:true,text:true})
    const words=data.blocks?.flatMap(b=>b.paragraphs.flatMap(p=>p.lines.flatMap(l=>l.words)))||[]
    const count=words.filter(w=>w.confidence>=72&&/[a-z]{2}/i.test(w.text)).length
    if(!angle&&count>=5)return 0
    scores.push({angle,count})
  }
  scores.sort((a,b)=>b.count-a.count)
  return scores[0].count>=3&&scores[0].count>=2*scores[1].count+1?scores[0].angle:0
}
const examAbbr={SOB:'shortness of breath',DOE:'dyspnoea on exertion',HTN:'hypertension',DM:'diabetes mellitus',T2DM:'type 2 diabetes mellitus',URTI:'upper respiratory tract infection',UTI:'urinary tract infection',BP:'blood pressure',HR:'heart rate',RR:'respiratory rate',NKDA:'no known drug allergies',NKA:'no known allergies',LOC:'loss of consciousness',GCS:'Glasgow Coma Scale',ECG:'electrocardiogram',CXR:'chest X-ray',CBC:'complete blood count',FBC:'full blood count',NAD:'no abnormality detected or no acute distress',RTA:'road traffic accident',Hx:'history',Dx:'diagnosis',Rx:'treatment or prescription'}
// Stable vocabulary for anonymous correction counts. Never store free-text OCR in metrics.
const trackedTerms=[...Object.keys(examAbbr),'fever','cough','nausea','vomiting','headache','pain','asthma','diarrhoea','infection','diabetes','allergy','paracetamol','ibuprofen','amoxicillin','metronidazole','esomeprazole','left','right','no','without','negative','positive']
function termCount(text,term){
  return norm(text).split(' ').filter(x=>x===norm(term)).length
}
function examReferences(text,guides,search='',medicines=medicationChoices()){
  const entries=[...Object.entries(examAbbr),...guides.filter(g=>g.term).map(g=>[g.title,g.term]),
    ...symptomChoices().map(([x])=>[x,'Symptom']),
    ...diagnosisTerms.concat((db.diagnosisTerms||[]).map(x=>[x])).map(([x,code])=>[x,code||'Diagnosis']),
    ...new Set(medicines.map(m=>m.name.split(' (')[0]))].map(x=>typeof x==='string'?[x,'Medication']:x)
  const q=norm(search),hay=' '+norm(text)+' '
  const matches=entries.filter(([x,y])=>q?norm(x+' '+y).includes(q):hay.includes(' '+norm(x)+' '))
  return matches.slice(0,14).map(([x,y])=>'<li><b>'+esc(x)+'</b> · '+esc(y)+'</li>').join('')||'<li>No matching references</li>'
}
function examChecks(text,person,v,medicines=medicationChoices()){
  const alerts=new Set()
  for(const m of text.matchAll(/\b(?:visit date|date of visit|consultation date|date)\s*:\s*(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/gi)){
    const date=m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0')
    if(date!==v.date)alerts.add('Document date '+displayDate(date)+' differs from visit '+displayDate(v.date))
  }
  const {result,conflicts}=examCandidates(text)
  for(const key of conflicts)alerts.add('Multiple readings for '+examLabels[key])
  for(const [key,value] of Object.entries(result)){
    if(v[key]&&String(v[key])!==value)alerts.add(examLabels[key]+' · Document '+value+' · Saved '+v[key])
  }
  const saved=person.allergies||''
  for(const match of text.matchAll(/\b(?:allerg(?:ies|y)\s*[:=-]\s*([^\n|]{1,100})|NKDA|NKA|no known (?:drug )?allergies)\b/gi)){
    const value=(match[1]||match[0]).trim()
    if(norm(saved)!==norm(value)&&!(norm(saved)==='no known allergies'&&norm(value)==='nka'))
      alerts.add('Check allergies · Document '+value+' · Saved '+(saved||'unknown'))
  }
  const meds=v.medications||[]
  for(const m of text.matchAll(/\b([a-z][a-z-]{3,})\s+(\d+(?:\.\d+)?\s*(?:mg|mcg|µg|g|ml)\b(?:\s*\/\s*\d*\s*ml\b)?)/gi)){
    const name=m[1].toLowerCase()
    const matches=row=>norm(row.name).split(' ').includes(name)
    const recorded=meds.filter(matches)
    if(!recorded.length&&!medicines.some(matches))continue
    const key=s=>s.toLowerCase().replace(/\s/g,'')
    if(!recorded.some(r=>key(r.strength||'')===key(m[2])))
      alerts.add('Check medication · Document '+m[0]+' · Saved '+(recorded.length?recorded.map(r=>r.name+' '+r.strength).join(', '):'no matching medication'))
  }
  return [...alerts]
}
function reviewDashboard(vs){
  if(!canManageCompanies())return ''
  const groups=new Map(),terms=new Map()
  for(const v of vs)for(const f of filesFor(v)){
    const r=db.reviewStats?.[f.id]
    if(!r)continue
    const row=groups.get(f.category)||{docs:0,total:0,changed:0,illegible:0}
    row.docs++;row.total+=r.total;row.changed+=r.changed;row.illegible+=r.illegible
    groups.set(f.category,row)
    for(const i of r.terms)terms.set(trackedTerms[i],(terms.get(trackedTerms[i])||0)+1)
  }
  const top=[...terms].sort((a,b)=>b[1]-a[1]).slice(0,10)
  return '<section id="recognitionStats"><h2>Document recognition</h2><p>Latest confirmed review per attached document since version 1.4. Counts include selected vital suggestions and appended handwriting lines. Correction rates measure staff edits. Clinical accuracy requires independent validation.</p>'+
    (groups.size?'<p><strong>'+[...groups.values()].reduce((n,g)=>n+g.docs,0)+' documents reviewed</strong></p>'+clinicTable(['Document type','Reviewed','Suggestions','Corrected','Correction rate','Illegible passages'],[...groups].map(([k,r])=>[esc(k),r.docs,r.total,r.changed,r.total?(100*r.changed/r.total).toFixed(1)+'%':'—',r.illegible])):'<p>No confirmed reviews in these visits.</p>')+
    '<p>Terms changed during review (documents) · '+(top.map(([t,n])=>esc(t)+' ('+n+')').join(', ')||'None recorded')+'</p></section>'
}
async function examPageText(page,active,sheet){
  const embedded=page.textItems?.map(x=>x.str+(x.hasEOL?'\n':' ')).join('').trim()
  page.noteWords=page.textWords||[]
  if(embedded&&!page.hasImages)return embedded
  if(!window.Tesseract)await new Promise((resolve,reject)=>{
    const script=document.createElement('script')
    script.src='/ocr/tesseract.min.js';script.onload=resolve;script.onerror=reject
    document.head.append(script)
  })
  if(!active())return ''
  const worker=await Tesseract.createWorker('eng',1,{workerPath:'/ocr/worker.min.js',workerBlobURL:false,
    corePath:'/ocr/tesseract-core-lstm.wasm.js',langPath:'/ocr',cacheMethod:'none',errorHandler:()=>{}})
  try{
    await worker.setParameters({tessedit_pageseg_mode:'6'})
    if(!page.textItems&&sheet){
      const processed=examPhoto(page)
      const angle=await orientExam(processed.page,worker,active)
      if(!active())return ''
      page=angle?rotateLab(processed.page,angle):processed.page
      if(angle)processed.warnings.push('Automatic rotation '+angle+'°. Check orientation.')
      sheet.warnings=processed.warnings
      const tilt=labTilt(page)
      if(tilt)page=rotateLab(page,tilt)
      page.noteWords=[]
      sheet.source=page
    }
    const tilt=page.textItems?labTilt(page):0
    const copy=sheet?.warnings?.some(w=>w.includes('glare'))?inkContrast(page):correctLabLighting(tilt?rotateLab(page,tilt):page)
    const {data}=await worker.recognize(copy,{}, {blocks:true,text:true})
    if(!tilt)page.noteWords.push(...(data.blocks||[]).flatMap(b=>b.paragraphs.flatMap(p=>p.lines.flatMap(l=>l.words))))
    const lines=data.blocks?.flatMap(b=>b.paragraphs.flatMap(p=>p.lines.map(l=>l.words.map(w=>w.confidence<55?'[unclear]':w.text).join(' '))))
    return [embedded,lines?.join('\n')||data.text].filter(Boolean).join('\n')
  }finally{await worker.terminate()}
}
function examIdentity(text,person,v){
  const ids=new Set()
  labIds(text,ids)
  const pats=text.match(/\bPAT-\d{6,}\b/gi)||[]
  const dates=[...text.matchAll(/\b(?:DOB|date of birth)\s*:?\s*(\d{2})[./-](\d{2})[./-](\d{4})\b/gi)].map(m=>m[3]+'-'+m[2]+'-'+m[1])
  const names=[...text.matchAll(/\bpatient name\s*:\s*([^\n|]{2,80})/gi)].map(x=>x[1].split(/\b(?:DOB|date of birth|patient #|age|sex)\b/i)[0].trim())
  return {blocked:[...ids].some(n=>n!==v.number.toUpperCase())||pats.some(n=>n.toUpperCase()!==person.patientNumber.toUpperCase()),
    warning:dates.some(d=>person.dob&&d!==person.dob)||names.some(n=>norm(n)!==norm(person.name)),found:[...ids,...pats,...names,...dates.map(d=>displayDate(d))].join(' · ')}
}
// Derive line regions from local contrast. Never change the stored source.
function inkCrop(source,box,pad=0){
  const c=document.createElement('canvas')
  c.width=Math.ceil(box[2])+2*pad;c.height=Math.ceil(box[3])+2*pad
  const ctx=c.getContext('2d',{willReadFrequently:true})
  ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height)
  ctx.drawImage(source,...box,pad,pad,box[2],box[3])
  return c
}
function inkContrast(source,blueOnly){
  const w=source.width,h=source.height
  const c=rotateLab(source,0),ctx=c.getContext('2d')
  const im=ctx.getImageData(0,0,w,h),d=im.data
  // Use the darkest channel to retain blue or red pen. Interpolate the paper
  // brightness between tiles so a shadow does not become an extra text line.
  const tile=48,nx=Math.ceil(w/tile),ny=Math.ceil(h/tile)
  const paper=new Float32Array(nx*ny),hist=new Uint32Array(256)
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
    hist.fill(0)
    let count=0
    for(let y=j*tile;y<Math.min(h,(j+1)*tile);y++)for(let x=i*tile;x<Math.min(w,(i+1)*tile);x++){
      const k=(y*w+x)*4
      // Blue isolation is opt-in. Black ink is indistinguishable from printed labels.
      d[k]=blueOnly?255-Math.max(0,d[k+2]-Math.max(d[k],d[k+1])-6):Math.min(d[k],d[k+1],d[k+2])
      hist[d[k]]++;count++
    }
    let level=255,left=count*.12
    while(level>0&&(left-=hist[level])>0)level--
    paper[j*nx+i]=level
  }
  hist.fill(0)
  for(let y=0;y<h;y++){
    const v=Math.max(0,Math.min(ny-1,(y+.5)/tile-.5)),j=Math.floor(v),a=j*nx,b=Math.min(j+1,ny-1)*nx
    for(let x=0;x<w;x++){
      const u=Math.max(0,Math.min(nx-1,(x+.5)/tile-.5)),i=Math.floor(u),j2=Math.min(i+1,nx-1)
      const top=paper[a+i]+(paper[a+j2]-paper[a+i])*(u-i)
      const bottom=paper[b+i]+(paper[b+j2]-paper[b+i])*(u-i)
      const k=(y*w+x)*4
      d[k]=top+(bottom-top)*(v-j)-d[k]
      hist[d[k]]++
    }
  }
  let peak=255,left=Math.max(16,w*h*.008)
  while(peak>0&&(left-=hist[peak])>0)peak--
  const gain=240/Math.max(32,peak-7)
  for(let k=0;k<d.length;k+=4)d[k]=d[k+1]=d[k+2]=255-(d[k]-7)*gain
  ctx.putImageData(im,0,0)
  return c
}
// Suppress long straight form borders on the model input only. Preserve crossings
// when ink continues on both sides, so descenders can pass through a rule.
function removeFormRules(canvas){
  const w=canvas.width,h=canvas.height,ctx=canvas.getContext('2d')
  const im=ctx.getImageData(0,0,w,h),d=im.data
  function erase(length,rows,step,stride,min){
    if(length<min)return
    const bands=[]
    for(let i=0;i<rows;i++){
      let start=0
      for(let j=0;j<=length;j++){
        if(j<length&&d[i*stride+j*step]<190)continue
        if(j-start>=min){
          const prev=bands.at(-1)
          if(prev&&prev.end===i-1&&Math.min(j,prev.b)-Math.max(start,prev.a)>min*.8){
            prev.end=i;prev.a=Math.min(start,prev.a);prev.b=Math.max(j,prev.b)
          }else bands.push({begin:i,end:i,a:start,b:j})
        }
        start=j+1
      }
    }
    for(const {begin,end,a,b} of bands){
      if(end-begin>Math.max(5,Math.round(length*.014)))continue
      for(let j=a;j<b;j++){
        const k=j*step
        if(begin>0&&end+1<rows&&d[k+(begin-1)*stride]<160&&d[k+(end+1)*stride]<160)continue
        for(let i=begin;i<=end;i++){
          const p=i*stride+k
          d[p]=d[p+1]=d[p+2]=255
        }
      }
    }
  }
  erase(w,h,4,w*4,Math.max(85,Math.ceil(w*.52)))
  erase(h,w,w*4,4,Math.max(90,Math.ceil(h*.72)))
  ctx.putImageData(im,0,0)
}
// TrOCR takes a fixed square input. On wide lines, preserve letter detail by
// cutting only at wide whitespace valleys. Never cut through visible strokes.
function inkSections(src){
  const w=src.width,h=src.height
  if(w<15*h)return [src]
  const d=src.getContext('2d').getImageData(0,0,w,h).data
  const gaps=[]
  let start=0
  for(let x=0;x<w;x++){
    let y=0
    while(y<h&&d[4*(y*w+x)]>222)y++
    if(y===h)continue
    if(x-start>=Math.max(4,h*.14))gaps.push({mid:Math.floor((start+x)/2),size:x-start})
    start=x+1
  }
  const cuts=[0],n=Math.min(5,Math.ceil(w/(11*h)))
  for(let i=1;i<n;i++){
    const target=i*w/n
    let best=Infinity,cut
    for(const {mid,size} of gaps){
      if(mid-cuts.at(-1)<4*h||w-mid<4*h||Math.abs(target-mid)>3*h)continue
      const cost=Math.abs(target-mid)-Math.min(size,h*.5)*3
      if(cost<best){best=cost;cut=mid}
    }
    if(cut)cuts.push(cut)
  }
  if(cuts.length===1)return [src]
  cuts.push(w)
  return cuts.slice(1).map((end,i)=>inkCrop(src,[cuts[i],0,end-cuts[i],h]))
}
function handwritingLines(source,box,single=false,blueOnly=false){
  const raw=inkCrop(source,box),contrast=inkContrast(raw,blueOnly)
  // Pad narrow selections for the shared skew estimator.
  const pad=Math.ceil(Math.max(0,(raw.width*.14-raw.height)/2))
  const tilt=labTilt(pad?inkCrop(contrast,[0,0,raw.width,raw.height],pad):contrast)
  const clean=tilt?rotateLab(contrast,tilt):contrast
  removeFormRules(clean)
  const original=tilt?rotateLab(raw,tilt):raw
  const w=clean.width,h=clean.height,pixels=clean.getContext('2d').getImageData(0,0,w,h).data
  const counts=new Uint32Array(h),left=new Uint32Array(h).fill(w),right=new Uint32Array(h)
  // Ignore long printed rules for segmentation only, retaining the original marks.
  for(let y=0;y<h;y++){
    for(let x=0;x<w;x++){
      if(pixels[4*(y*w+x)]>170)continue
      counts[y]++;left[y]=Math.min(x,left[y]);right[y]=x
    }
    if(counts[y]>w*.8)counts[y]=0
  }
  const spans=[],gap=Math.max(3,Math.min(14,Math.round(w*.005)))
  const threshold=Math.max(2,Math.ceil(w*.004))
  // A narrow blank gap between two substantial bodies of writing can separate
  // tightly spaced lines. Keep detached dots and accents with their neighbours.
  let last
  for(let y=0;y<h;y++)if(counts[y]>=threshold){
    let split=last&&y>last.bottom+gap
    if(last&&!single&&!split&&y-last.bottom>=2&&last.bottom-last.top>=15){
      let depth=0
      while(depth<15&&counts[y+depth]>=threshold)depth++
      split=depth===15
    }
    if(!last||(!single&&split)){
      last={top:y,bottom:y,x0:w,x1:0,ink:0}
      spans.push(last)
    }
    last.bottom=y;last.ink+=counts[y]
    last.x0=Math.min(last.x0,left[y]);last.x1=Math.max(last.x1,right[y])
  }
  const lines=[]
  for(const s of spans){
    const height=s.bottom-s.top+1,width=s.x1-s.x0+1
    if(height<7||width<14||s.ink<35||s.ink<.009*height*width)continue
    const margin=Math.max(3,Math.round(height*.12))
    const rect=[s.x0,s.top,width,height]
    lines.push({blueOnly,original:inkCrop(original,rect,margin),clean:inkCrop(clean,rect,margin)})
  }
  if(lines.length>10)throw Error('Select up to ten lines in one column at a time.')
  if(!lines.length)throw Error('No clear writing found. Select a closer area or transcribe manually.')
  // Single-line mode also permits a direct reading of the whole untrimmed crop.
  if(lines.length===1)lines[0].original=raw
  return lines
}
// Align the two machine readings, never the staff member's editable text.
// Exact tokens retain differences in decimal points, case, units and negation.
function showInkDifferences(target,first,second){
  const a=first.split(/\s+/),b=second.split(/\s+/)
  const n=a.length,m=b.length
  const common=Array.from({length:n+1},()=>new Uint16Array(m+1))
  for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--){
    common[i][j]=a[i]===b[j]?1+common[i+1][j+1]:Math.max(common[i+1][j],common[i][j+1])
  }
  const before=document.createElement('div'),after=document.createElement('div')
  before.textContent='First reading · '
  after.textContent='Alternative · '
  function changed(row,word){
    const mark=document.createElement('mark')
    mark.textContent=word
    row.append(mark,' ')
  }
  let i=0,j=0
  while(i<n||j<m){
    if(i<n&&j<m&&a[i]===b[j]){
      before.append(a[i++]+' ');after.append(b[j++]+' ')
    }else if(i<n&&(j===m||common[i+1][j]>=common[i][j+1]))changed(before,a[i++])
    else changed(after,b[j++])
  }
  target.replaceChildren(before,after)
}
async function readExam(id,remaining=[]){
  const v=mine(patient).find(x=>filesFor(x).some(d=>d.id===id))
  const f=v&&filesFor(v).find(d=>d.id===id)
  if(!f||!readableExam(f))throw Error('Reopen the visit and select an examination scan.')
  const person=db.patients[v.pid]
  noteView('Opened examination review',person.patientNumber)
  modal('<div class="lab-review exam-review"><div class="row"><h2>Review '+esc(f.category.toLowerCase())+'</h2><div class="actions">'+
    (remaining.length?'<button id="nextNote">Skip to next document</button>':'')+btn('close','Close')+'</div></div>'+
    '<p><strong>'+esc(person.name)+'</strong> · '+esc([person.patientNumber,v.number,displayDate(v.date),person.dob&&'DOB '+displayDate(person.dob),companyLabel(v.company)].filter(Boolean).join(' · '))+'</p>'+
    '<div class="lab-layout"><div class="note-source"><div class="actions"><button id="noteMinus">− Zoom</button><button id="notePlus">+ Zoom</button><button disabled id="noteTurn">Rotate</button><button hidden id="photoOriginal">Show original</button>'+
    (!db.demo?'<button disabled id="selectLine">Select handwriting</button><label><input id="singleInk" type="checkbox">Keep as one line</label><label title="Hides black and grey writing. Check all colours on the original."><input id="blueInk" type="checkbox">Blue pen only</label>':'')+'</div>'+
    '<small id="photoWarning"></small><div id="notePages"></div><small id="lineStatus" role="status">'+(db.demo?'The Windows app also reads selected handwritten lines.':'Select up to ten lines in one column. Check that the crop includes every word.')+'</small>'+
    '<canvas hidden id="linePreview" aria-label="Original selected writing"></canvas><button hidden id="stopInk">Stop reading</button>'+
    '<div id="lineResult" hidden><span id="inkState"></span><small id="inkChecks"></small><label>Unverified handwriting suggestion<textarea rows="2" id="lineText"></textarea></label><div id="inkTerms"></div><div id="alternateInk"></div>'+
    '<div class="actions"><button id="retryInk">Compare original</button><button hidden id="sectionInk">Compare sections</button><button hidden id="useAlternate">Use alternative</button><button id="copyLine" class="primary">Append corrected line</button><button id="markLine">Illegible</button><button id="ignoreLine">Skip line</button></div></div></div>'+
    '<div id="noteReview"><p id="noteStatus" role="status">Reading on this device…</p><div id="identityWarning"></div>'+
    '<p>Check the original. Recognition can invent words or digits. Only ticked fields will be saved. Patient details stay unchanged.</p>'+
    '<div id="clinicalChecks" role="status"></div><details id="termsPanel"><summary>Medical terminology · possible meanings</summary><p>Confirm meaning with the clinician before expanding any abbreviation.</p><input id="termQuery" type="search" placeholder="Search terms or abbreviations" aria-label="Search clinical references"><ul id="termMatches"></ul></details><div id="noteFields"></div></div></div></div>')
  dialog.scrollTop=0
  const pages=$('#notePages'),status=$('#noteStatus'),fields=$('#noteFields'),lineStatus=$('#lineStatus')
  const active=()=>pages.isConnected&&dialog.open
  const next=()=>readExam(remaining[0],remaining.slice(1)).catch(fail)
  if(remaining.length)$('#nextNote').onclick=()=>{clearTimeout(timeout);clearWorker();next()}
  let zoom=100,selecting=false,worker,busy=false,lastCrop,guideRows=[]
  const sheets=[],acceptedLines=[],medicines=medicationChoices()
  let currentRegion,originalView=false
  function badge(kind,label){
    return '<span class="review-state '+kind+'">'+esc(label)+'</span>'
  }
  function refreshReview(){
    if(!active())return
    const saved=$('[name=check_examNotes]')?.value||''
    const draft=$('#lineResult').hidden?'':$('#lineText').value
    const source=[text,saved,draft].join('\n')
    $('#termMatches').innerHTML=examReferences(source,guideRows,$('#termQuery').value,medicines)
    const alerts=examChecks(source,person,v,medicines)
    if(draft||saved){
      const identity=examIdentity(saved+'\n'+draft,person,v)
      if(identity.blocked)alerts.unshift('Different MSS or patient number in transcription.')
      if(identity.warning)alerts.unshift('Check patient name or birth date in transcription.')
    }
    const terms=$('#inkTerms')
    terms.replaceChildren()
    for(const [abbr,meaning] of Object.entries(examAbbr)){
      const re=new RegExp('\\b'+abbr+'\\b','i')
      if(!re.test(draft))continue
      if(meaning.includes(' or ')){
        terms.append(abbr+' may mean '+meaning+'. Verify with clinician. ')
        continue
      }
      const expand=document.createElement('button')
      expand.textContent=abbr+' → '+meaning+'?'
      expand.onclick=()=>{
        if(!confirm('Have you verified that '+abbr+' means “'+meaning+'” here? Replace the first occurrence?'))return
        const editor=$('#lineText')
        editor.value=editor.value.replace(re,meaning)
        editor.dispatchEvent(new Event('input'))
      }
      terms.append(expand)
    }
    $('#clinicalChecks').innerHTML=alerts.length?'<div class="review-alert"><strong>Verify against the saved record</strong><ul>'+alerts.map(a=>'<li>'+esc(a)+'</li>').join('')+'</ul></div>':''
    return source
  }
  function resetSource(){
    originalView=false
    $('#photoOriginal').textContent='Show original'
    for(const s of sheets){s.source=s.processed;draw(s)}
  }
  const clearWorker=()=>{worker?.terminate();worker=null}
  dialog.addEventListener('close',()=>{clearTimeout(timeout);clearWorker()},{once:true})
  function resize(delta){
    zoom=Math.min(400,Math.max(75,zoom+delta))
    for(const s of sheets)s.canvas.style.width=zoom+'%'
  }
  $('#noteMinus').onclick=()=>resize(-25)
  $('#notePlus').onclick=()=>resize(25)
  $('#photoOriginal').onclick=()=>{
    if(busy)return
    if(originalView)return resetSource()
    originalView=true
    $('#photoOriginal').textContent='Show enhanced'
    for(const s of sheets){s.source=s.original;draw(s)}
  }
  $('#noteTurn').onclick=()=>{
    if(busy||lines.length){lineStatus.textContent='Finish reviewing the current selection before rotating.';return}
    for(const s of sheets){s.source=rotateLab(s.source,90);draw(s)}
  }
  function draw(s){
    s.canvas.width=s.source.width;s.canvas.height=s.source.height
    s.canvas.style.width=zoom+'%'
    s.canvas.getContext('2d').drawImage(s.source,0,0)
  }
  function selection(on){
    selecting=on
    pages.classList.toggle('drawing',on)
    $('#selectLine').textContent=on?'Cancel selection':'Select handwriting'
    lineStatus.textContent=on?'Drag around one block of writing. Exclude neighbouring columns.':'Select one or more handwritten lines.'
  }
  if(!db.demo){
    $('#selectLine').onclick=()=>{if(!busy)selection(!selecting)}
    $('#blueInk').onchange=()=>{
      lineStatus.textContent=$('#blueInk').checked?'Next selection hides black and grey ink. Check the original for missing information.':'Next selection reads all ink colours.'
    }
  }
  function outline(s,rect){
    for(const other of sheets)draw(other)
    resize(Math.max(150,Math.min(350,75*s.canvas.width/rect[2]))-zoom)
    const ctx=s.canvas.getContext('2d')
    ctx.strokeStyle='#007a73';ctx.lineWidth=s.canvas.width/300
    ctx.strokeRect(...rect)
    pages.scrollTop=s.canvas.offsetTop-sheets[0].canvas.offsetTop+rect[1]*s.canvas.clientHeight/s.canvas.height-pages.clientHeight/3
    pages.scrollLeft=rect[0]*s.canvas.clientWidth/s.canvas.width-pages.clientWidth/4
    pages.scrollIntoView({block:'nearest'})
  }
  let lines=[],lineIndex=0,timeout
  const stopReading=()=>{
    clearTimeout(timeout)
    busy=false
    clearWorker()
    $('#stopInk').hidden=true
  }
  function finishLine(result,compare){
    clearTimeout(timeout)
    busy=false
    if(!active())return
    $('#stopInk').hidden=true
    const line=lines[lineIndex]
    if(!line)return
    const suggestion=result.text||''
    const sectionNote=(compare==='sections'||(!compare&&line.split))?' Check joins across '+line.parts.length+' sections.':''
    const warning=result.uncertain?' Uncertain wording.':''
    const numeric=/\d/.test(suggestion)?' Check every digit, decimal and unit.':''
    const discrepancy=compare&&suggestion&&suggestion!==line.first
    if(!compare){
      line.first=suggestion
      $('#lineText').value=suggestion
    }
    const checks=new Set([...(line.checks||[]),...(result.checks||[])])
    line.checks=[...checks]
    $('#inkChecks').textContent=(line.blueOnly?'Blue pen filter used. Check for omitted black ink. ':'')+
      (checks.size?'Double-check in the source · '+line.checks.join(' · '):'')
    $('#lineResult').hidden=false
    const edited=$('#lineText').value!==line.first
    $('#inkState').innerHTML=(edited?badge('edited','Manually changed'):'')+
      (!suggestion||discrepancy?badge('conflict',suggestion?'Conflicting readings':'Unreadable'):
        compare?badge('agree','Readings agree'):badge('uncertain',result.uncertain?'Uncertain wording':'Single reading'))
    refreshReview()
    $('#retryInk').disabled=$('#sectionInk').disabled=false
    $('#sectionInk').hidden=line.split||line.parts.length<2
    if(discrepancy)showInkDifferences($('#alternateInk'),line.first,suggestion)
    $('#useAlternate').hidden=!discrepancy
    $('#useAlternate').onclick=()=>{$('#lineText').value=suggestion;$('#lineText').dispatchEvent(new Event('input'));$('#lineText').focus()}
    lineStatus.textContent='Line '+(lineIndex+1)+' of '+lines.length+' · '+(suggestion?
      (discrepancy?'Readings differ. Check the original.':compare?'Both readings match. Still verify the original.':'Verify against the original.')+warning+numeric+sectionNote:
      result.partial?'A section could not be read completely. Compare the original or transcribe manually.':
      result.error?'Local reader unavailable. Retry or transcribe manually.':'No reliable suggestion. Try another crop, type manually or mark illegible.')
  }
  function runLine(compare=false){
    const line=lines[lineIndex]
    if(!active()||!line||busy)return
    if(!line.parts)line.parts=inkSections(line.clean)
    const split=compare?compare==='sections':line.clean.width>=26*line.clean.height
    const parts=split?line.parts:[compare?line.original:line.clean]
    const results=[]
    busy=true
    $('#stopInk').hidden=false
    if(!compare){
      line.split=parts.length>1
      $('#lineResult').hidden=true
      const preview=$('#linePreview')
      preview.width=line.original.width;preview.height=line.original.height
      preview.getContext('2d').drawImage(line.original,0,0)
      preview.hidden=false
    }
    $('#retryInk').disabled=$('#sectionInk').disabled=true
    $('#alternateInk').replaceChildren()
    $('#useAlternate').hidden=true
    function failRead(){
      clearWorker()
      finishLine({error:true},compare)
    }
    function readPart(){
      const part=results.length
      lineStatus.textContent='Reading line '+(lineIndex+1)+' of '+lines.length+
        (parts.length>1?' · Section '+(part+1)+' of '+parts.length:'')+' locally…'
      try{
        const c=document.createElement('canvas');c.width=c.height=384
        const ctx=c.getContext('2d')
        ctx.imageSmoothingQuality='high'
        ctx.drawImage(parts[part],0,0,384,384)
        worker??=new Worker('/handwriting.js',{type:'module'})
        worker.onmessage=e=>{
          clearTimeout(timeout)
          if(!active()||!busy)return
          const result=e.data
          // Do not silently join around an unreadable or truncated section.
          if(!result.text||result.text.endsWith('[incomplete]'))return finishLine(parts.length>1?{partial:true}:result,compare)
          results.push(result)
          if(results.length<parts.length)return readPart()
          finishLine({
            text:results.map(r=>r.text).join(' '),
            checks:results.flatMap(r=>r.checks||[]),
            uncertain:results.some(r=>r.uncertain)
          },compare)
        }
        worker.onerror=failRead
        timeout=setTimeout(failRead,60000)
        const data=ctx.getImageData(0,0,384,384).data
        worker.postMessage(data,[data.buffer])
      }catch{failRead()}
    }
    readPart()
  }
  function recognize(source,box){
    if(busy)return
    if(lines.length&&!confirm('Discard the remaining unreviewed lines and read a new selection?'))return
    try{
      lines=handwritingLines(source,box,$('#singleInk').checked,$('#blueInk').checked)
      currentRegion={sheet:sheets.find(s=>s.source===source),source,box}
      lineIndex=0
      runLine()
    }catch(error){lineStatus.textContent=error.message}
  }
  function nextLine(){
    if(busy)return
    $('#lineResult').hidden=true
    refreshReview()
    if(++lineIndex<lines.length)return runLine()
    lines=[]
    $('#linePreview').hidden=true
    lineStatus.textContent='Selection reviewed. Check the transcription before saving.'
  }
  if(!db.demo){
    $('#retryInk').onclick=()=>runLine(true)
    $('#sectionInk').onclick=()=>runLine('sections')
    $('#stopInk').onclick=()=>{
      stopReading()
      if(!$('#lineResult').hidden){
        $('#retryInk').disabled=$('#sectionInk').disabled=false
        lineStatus.textContent='Comparison stopped. Your corrections are unchanged.'
        return
      }
      lines=[]
      $('#linePreview').hidden=$('#lineResult').hidden=true
      lineStatus.textContent='Reading stopped. Previously appended text is unchanged.'
    }
  }
  function show(source){
    const canvas=document.createElement('canvas'),s={canvas,source,original:source,processed:source}
    sheets.push(s);draw(s);pages.append(canvas)
    let start
    const pos=e=>{
      const rect=canvas.getBoundingClientRect()
      return [Math.max(0,Math.min(canvas.width,(e.clientX-rect.left)*canvas.width/rect.width)),Math.max(0,Math.min(canvas.height,(e.clientY-rect.top)*canvas.height/rect.height))]
    }
    const box=e=>{
      const [x,y]=pos(e),[a,b]=start
      return [Math.min(x,a),Math.min(y,b),Math.abs(x-a),Math.abs(y-b)]
    }
    canvas.onpointerdown=e=>{
      if(!selecting||busy)return
      canvas.setPointerCapture(e.pointerId);start=pos(e)
    }
    canvas.onpointermove=e=>{
      if(!start||!canvas.hasPointerCapture(e.pointerId))return
      const ctx=canvas.getContext('2d')
      ctx.drawImage(s.source,0,0);ctx.strokeStyle='#007a73';ctx.lineWidth=canvas.width/240
      ctx.strokeRect(...box(e))
    }
    canvas.onpointerup=e=>{
      if(!start||!selecting)return
      const crop=box(e);start=null;selection(false)
      if(crop[2]>25&&crop[3]>10){
        lastCrop=crop.map((n,i)=>n/(i%2?canvas.height:canvas.width))
        recognize(s.source,crop)
      }
    }
    canvas.onpointercancel=()=>{start=null}
  }
  let text='',failed=false
  try{
    const blob=await labBlob(f)
    for await(const page of labPages(blob,f.ext==='pdf',true)){
      if(!active())return
      show(page)
      status.textContent='Reading page '+sheets.length+' on this device…'
      const sheet=sheets.at(-1)
      try{text+='\n'+await examPageText(page,active,sheet)}catch{failed=true}
      if(!active())return
      sheet.processed=sheet.source
      draw(sheet)
    }
  }catch{failed=true}
  if(!active())return
  if(!sheets.length||failed){
    status.textContent='The scan could not be read completely. Open the original and use Edit for manual entry. Split longer PDFs into files of up to four pages.'
    if(!sheets.length)return
  }
  $('#noteTurn').disabled=false
  $('#photoOriginal').hidden=!sheets.some(s=>s.original!==s.processed)
  $('#photoWarning').textContent=sheets.flatMap((s,i)=>(s.warnings||[]).map(w=>'Page '+(i+1)+' · '+w)).join(' ')
  const identity=examIdentity(text,person,v),{result,conflicts}=examCandidates(text)
  if(!failed)status.textContent=sheets.length+' page(s) · '+Object.keys(result).length+' suggested fields. '+(conflicts.size?'Conflicting measurements omitted. Check the observation time.':'')
  $('#identityWarning').innerHTML=(identity.found?'<p>Detected on document · '+esc(identity.found)+'</p>':'<p>Identity not detected. Check the name and number manually.</p>')+
    (identity.warning?tag('Possible patient name or birth date mismatch. Check the original.',true):'')
  if(identity.blocked){
    fields.innerHTML='<p class="warn">Different patient or MSS number detected. Review the original and the visit. Import blocked.</p>'
    clearWorker()
    return
  }
  const keys=['examNotes',...Object.keys(vitalLabels),'examHistory','examFindings','examPlan']
  fields.innerHTML=(!db.demo?'<details id="guides"><summary>Form layouts and terminology</summary><div id="guideTools"></div></details>':'')+'<details><summary>Unverified page text</summary><pre class="old-draft">'+esc(text.trim()||'No text found')+'</pre><button id="copyScan">Append page text for correction</button></details>'+
    keys.map(k=>'<div class="note-field">'+examInput(k,result[k]??v[k]??'','check_'+k)+
      (v[k]?'<small>Currently saved · '+esc(v[k])+'</small>':'')+
      '<label><input type="checkbox" data-accept="'+k+'"> '+(result[k]?'Verify suggestion':'Include field')+'</label></div>'+
      (k==='examNotes'?'<button id="illegible">Mark illegible passage</button>':'')).join('')+
    (identity.warning?'<label><input type="checkbox" id="verifiedIdentity"> I resolved the apparent identity difference against the original document.</label>':'')+reasonInput('examReason')+'<label><input type="checkbox" id="verifyNote"> I checked the patient, visit, units and selected values against the original.</label>'+
    '<button class="primary" id="commitExam">Save verified fields</button><p role="status" id="examError"></p>'
  const input=k=>$('[name=check_'+k+']'),tick=k=>$('[data-accept="'+k+'"]')
  $('#termQuery').oninput=refreshReview
  $('#lineText').oninput=()=>{
    $('#inkState').innerHTML=badge('edited','Manually changed')
    refreshReview()
  }
  refreshReview()
  for(const k of keys){
    const el=input(k)
    const label=document.createElement('span')
    el.parentElement.after(label)
    const conflict=conflicts.has(k)||result[k]&&v[k]&&v[k]!==result[k]
    const initial=input(k).value
    label.innerHTML=conflict?badge('conflict','Check discrepancy'):result[k]?badge('uncertain','Unverified suggestion'):''
    el.addEventListener('input',()=>{
      label.innerHTML=el.value!==initial?badge('edited','Staff entry'):conflict?badge('conflict','Check discrepancy'):result[k]?badge('uncertain','Unverified suggestion'):''
      if(k==='examNotes')refreshReview()
    })
  }
  for(const [key,value] of Object.entries(result)){
    const target=key==='glucoseUnit'?result.glucose:value
    const hits=[]
    for(const s of sheets)for(const word of s.source.noteWords||[]){
      if(word.text.replace(/^[^0-9]+|(?:%|°C|kg|cm|bpm|mmHg|mmol\/L|mg\/dL)$/gi,'')===target)hits.push({s,word})
    }
    if(!hits.length)continue
    let hitIndex=0
    const locate=document.createElement('button')
    locate.textContent=hits.length===1?'Locate on page '+(sheets.indexOf(hits[0].s)+1):'Cycle through '+hits.length+' possible matches'
    locate.onclick=()=>{
      const {s,word}=hits[hitIndex++%hits.length],{x0,x1,y0,y1}=word.bbox
      if(s.source!==s.processed)resetSource()
      outline(s,[x0-6,y0-6,x1-x0+12,y1-y0+12])
    }
    input(key).parentElement.after(locate)
    input(key).addEventListener('click',()=>locate.click())
  }
  async function renderGuides(){
    const {items}=await work('guide','list')
    if(!active())return
    guideRows=items
    refreshReview()
    const manage=canManageCompanies()
    $('#guideTools').innerHTML='<p>Use only with the same form, framing and orientation. Check the highlighted area. Reference terms never replace clinical text.</p>'+
      '<label>Page<select id="guidePage">'+sheets.map((s,i)=>'<option value="'+i+'">'+(i+1)+'</option>').join('')+'</select></label>'+
      items.map((g,i)=>'<div class="work-item">'+(g.box?'<button data-crop="'+i+'">'+esc(g.title)+'</button>':'<strong>'+esc(g.title)+'</strong> · '+esc(g.term))+
        (manage?' <button data-forget="'+i+'">Remove</button>':'')+'</div>').join('')+
      (manage?'<p>Use generic labels only. Never add patient information.</p><button id="newLayout">Remember last line position</button> <button id="newTerm">Add reference term</button>':'')
  }
  if(!db.demo){
    $('#selectLine').disabled=false
    $('#guideTools').onclick=async e=>{
      const b=e.target.closest('button')
      if(!b)return
      try{
        if(b.dataset.crop!==undefined){
          if(busy)return
          const s=sheets[Number($('#guidePage').value)],box=guideRows[b.dataset.crop].box.map((n,i)=>n*(i%2?s.source.height:s.source.width))
          outline(s,box)
          recognize(s.source,box)
          return
        }
        if(b.dataset.forget!==undefined){
          const g=guideRows[b.dataset.forget],reason=prompt('Reason for removing '+g.title)
          if(reason===null)return
          await work('guide','delete',{key:g.key,rev:g.rev,editReason:checkReason(reason)})
        }else{
          const layout=b.id==='newLayout'
          if(layout&&!lastCrop)throw Error('Select a handwritten line on the form first.')
          const title=prompt(layout?'Generic form and line name':'Abbreviation or common recognition error')
          if(!title?.trim())return
          const entry=layout?{box:lastCrop}:{term:prompt('Verified meaning or spelling. No patient information.')}
          if(!layout&&!entry.term?.trim())return
          await work('guide','write',{title,key:'guide-'+crypto.randomUUID(),...entry})
        }
        await renderGuides()
      }catch(error){lineStatus.textContent=error.message}
    }
    renderGuides().catch(()=>{if(active())$('#guideTools').textContent='Reference list unavailable.'})
  }
  const append=value=>{
    input('examNotes').value=[input('examNotes').value,value].filter(Boolean).join('\n')
    input('examNotes').dispatchEvent(new Event('input',{bubbles:true}))
  }
  fields.oninput=e=>{
    if(e.target.id!=='verifyNote')$('#verifyNote').checked=false
    if(e.target.name?.startsWith('check_'))tick(e.target.name.slice(6)).checked=false
  }
  $('#copyScan').onclick=()=>append(text.trim())
  $('#illegible').onclick=()=>append('[illegible]')
  $('#copyLine').onclick=()=>{
    if(busy||!$('#lineText').value.trim())return
    const final=$('#lineText').value.trim()
    acceptedLines.push({first:lines[lineIndex].first,final})
    append(final)
    const region=currentRegion
    const link=document.createElement('button')
    link.textContent='Locate handwriting '+acceptedLines.length
    link.onclick=()=>{
      originalView=region.source===region.sheet.original&&region.source!==region.sheet.processed
      $('#photoOriginal').textContent=originalView?'Show enhanced':'Show original'
      region.sheet.source=region.source
      outline(region.sheet,region.box)
    }
    $('#illegible').before(link)
    nextLine()
  }
  $('#markLine').onclick=()=>{if(!busy){append('[illegible]');nextLine()}}
  $('#ignoreLine').onclick=nextLine
  $('#commitExam').onclick=async e=>{
    const button=e.currentTarget
    button.disabled=true
    try{
      if(lines.length||busy)throw Error('Append or skip each selected line before saving.')
      const values={}
      for(const k of keys)if(tick(k).checked){
        if(!input(k).reportValidity()||!input(k).value.trim())throw Error('Check '+examLabels[k])
        values[k]=input(k).value.trim()
      }
      if(identity.warning&&!$('#verifiedIdentity').checked)throw Error('Resolve the identity warning first.')
      if(!Object.keys(values).length||!$('#verifyNote').checked)throw Error('Select and verify at least one field.')
      if(!!values.glucose!==!!values.glucoseUnit)throw Error('Select the glucose value and unit together.')
      if(+values.spo2>100)throw Error('Check SpO₂.')
      const editReason=readReason('examReason')
      const reviewed=Object.keys(values).filter(k=>result[k]&&k!=='glucoseUnit')
      const included=values.examNotes?acceptedLines.filter(r=>r.first):[]
      const stats={
        total:reviewed.length+included.length,
        changed:reviewed.filter(k=>values[k]!==result[k]||(k==='glucose'&&values.glucoseUnit!==result.glucoseUnit)).length+
          included.filter(r=>r.first!==r.final||!values.examNotes.includes(r.final)).length,
        illegible:(values.examNotes?.match(/\[illegible\]/gi)||[]).length,
        terms:trackedTerms.flatMap((term,i)=>included.some(r=>termCount(r.first,term)!==termCount(r.final,term))?[i]:[])
      }
      const check=examIdentity([values.examNotes,values.examHistory,values.examFindings,values.examPlan].filter(Boolean).join('\n'),person,v)
      if(check.blocked)throw Error('Different patient or MSS number in transcription. Check the source.')
      if(check.warning&&!confirm('Possible name or birth date mismatch in transcription. Have you verified the original?'))return
      if(!db.demo)await api('confirm-exam',JSON.stringify({pid:v.pid,visit:v.id,document:id,confirmed:true,values,editReason,stats}))
      else{
        const state=JSON.parse(sessionStorage.getItem('clinicExtras')||'{}')
        state[v.id]={...state[v.id],...values}
        sessionStorage.setItem('clinicExtras',JSON.stringify(state))
        noteView('Reviewed examination notes',person.patientNumber+' · '+v.number,editReason,'Examination',Object.keys(values).map(k=>({field:examLabels[k],before:v[k]||'',after:values[k]})))
        Object.assign(v,values)
        db.reviewStats??={}
        db.reviewStats[id]=stats
        f.examReview={reviewer:operator.name,confirmedAt:today()+'T'+new Date().toTimeString().slice(0,5),fields:Object.keys(values)}
      }
      if(active()){
        clearWorker()
        openDayVisit(v.id)
        if(remaining.length)next()
        else notice('Verified examination saved')
      }
    }catch(err){if(active())$('#examError').textContent=err.message}finally{button.disabled=false}
  }
}
