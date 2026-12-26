'use strict'
function allergyNotice(text,allowEntry=false){
  const value=(text||'').trim()
  return '<div class="allergy '+(!value?'unknown':value.toLowerCase()==='no known allergies'?'clear':'alert')+'"><b>Allergies</b> '+esc(value||'Not recorded · Check with the patient before prescribing')+
    (!value&&allowEntry?' '+btn('addAllergies','Record allergies','','link'):'')+'</div>'
}
function allergyEditor(value='',quick=false){
  return '<div class="allergy-editor"><label>Allergies and reactions<textarea '+
    (quick?'id="allergyEntry" required':'name="allergies"')+' maxlength="2000" placeholder="Enter the substance and reaction">'+esc(value)+'</textarea></label>'+
    '<label class="allergy-choice"><input type="checkbox">No known allergies</label>'+
    '<small>Tick only after checking with the patient. '+(quick?'Cancel if unknown.':'Leave both blank if unknown.')+'</small></div>'
}
function bindAllergyChoice(input){
  const box=input.closest('.allergy-editor').querySelector('input')
  const none='No known allergies'
  function sync(){
    const value=input.value.trim()
    box.checked=value.toLowerCase()===none.toLowerCase()
    box.disabled=!!value&&!box.checked
    input.readOnly=box.checked
    if(input.name==='allergies')$('#visitAllergyStatus').innerHTML=allergyNotice(value)
  }
  input.addEventListener('input',sync)
  box.onchange=()=>{
    if(box.checked&&input.value.trim())return sync()
    input.value=box.checked?none:''
    input.dispatchEvent(new Event('input',{bubbles:true}))
  }
  sync()
}
function addAllergies(){
  const pid=patient,p=db.patients[pid]
  if(!p||p.allergies?.trim())throw Error('Reopen the patient record to check the current allergy status.')
  modal('<div class="row"><h2>Record allergies</h2>'+tag(p.patientNumber)+'</div><h3>'+esc(p.name)+'</h3>'+
    allergyEditor('',true)+
    reasonInput('allergyReason')+'<div class="actions">'+btn('close','Cancel')+'<button type="button" class="primary" id="saveAllergies">Save allergies</button></div>')
  const input=$('#allergyEntry'),save=$('#saveAllergies')
  bindAllergyChoice(input)
  input.focus()
  save.onclick=async()=>{
    try{
      const allergies=input.value.trim()
      if(!allergies){input.focus();throw Error('Enter the allergy status or cancel.')}
      const editReason=readReason('allergyReason')
      save.disabled=true
      if(db.demo){
        const state=JSON.parse(sessionStorage.getItem('clinicExtras')||'{}')
        state[pid]={...state[pid],allergies}
        sessionStorage.setItem('clinicExtras',JSON.stringify(state))
        p.allergies=allergies
        noteView('Recorded allergies',p.patientNumber,editReason,'Allergies',[{field:'Allergies',before:'',after:allergies}])
      }else await api('record-allergies',JSON.stringify({pid,allergies,editReason}))
      if(patient===pid&&operator){
        historyPage(pid)
        notice('Allergies saved to the patient record')
      }
    }catch(error){fail(error)}finally{save.disabled=false}
  }
}
function currentLabReports(files){
  const superseded=new Set(files.filter(isLab).map(f=>f.prior).filter(Boolean))
  return files.filter(f=>isLab(f)&&!superseded.has(f.id))
}
function labOutstanding(v){
  const reports=currentLabReports(filesFor(v))
  return v.labPending==='1'||reports.some(f=>!f.labs)||(examDone(v.lab)&&!reports.length&&v.labPending!=='0')
}
function missingPapers(v){
  const docs=filesFor(v)
  const expected=['Examination notes']
  if(examDone(v.lab))expected.push('Laboratory results')
  if(examDone(v.imaging))expected.push('Radiology report')
  return expected.filter(k=>!docs.some(f=>f.category===k))
}
function workload(){
  const day=today(),all=db.visits,visits=all.filter(v=>v.date===day)
  return [
    ['Medical',visits.filter(v=>v.kind!=='Dental')],
    ['Dental',visits.filter(v=>v.kind==='Dental')],
    ['Follow-ups',visits.filter(v=>v.follow)],
    ['No discharge time',visits.filter(v=>!v.discharge)],
    ['Due today',all.filter(v=>isScheduled(v)&&v.followDate===day)],
    ['Overdue',all.filter(v=>isScheduled(v)&&v.followDate<day)],
    ['Pending labs',all.filter(labOutstanding)],
    ['Missing files today',visits.filter(v=>missingPapers(v).length)],
    ['Incomplete today',visits.filter(v=>missingDetails(v).length)],
    ['Low stock',(db.stockCounts||[]).filter(s=>s.quantity<=s.minimum)]
  ]
}
function operations(){
  return '<section class="ops"><div class="row"><h2>Clinic activity</h2><small>Today · Pending labs and overdue returns cover all dates</small></div><div class="tiles">'+workload().map(([label,rows],i)=>
    '<button type="button" data-act="worklist" data-id="'+i+'" class="'+(i>=5&&rows.length?'attention':'')+'"><strong>'+rows.length+'</strong>'+esc(label)+'</button>').join('')+'</div></section>'
}
function worklist(i){
  if(i===9)return stockCounts()
  const [label,rows]=workload()[i]
  modal('<div class="row"><h2>'+esc(label)+' · '+rows.length+'</h2>'+btn('close','Close')+'</div>'+
    (i===7?'<p>Checks for examination notes and reports for recorded procedures. Review company requirements separately.</p>':'')+
    (i===6?'<p>Includes tests without a report, reports awaiting review and visits marked pending.</p>':'')+
    (rows.length?sorted(rows).map(v=>'<article class="work-item">'+btn('openWork',db.patients[v.pid].name,v.id,'link')+
    '<div>'+esc(v.number+' · '+displayDate(v.date)+' · '+companyLabel(v.company))+'</div><small>'+esc(i===7?missingPapers(v).join(', '):i===6?v.lab||'Review attached report':i===8?missingDetails(v).map(g=>g[1]).join(', '):[4,5].includes(i)?'Due '+displayDate(v.followDate):v.complaint)+'</small></article>').join(''):'<p>No visits here.</p>'))
}
function tally(values){
  const counts=new Map()
  for(const key of values)counts.set(key,(counts.get(key)||0)+1)
  return [...counts].sort((a,b)=>b[1]-a[1])
}
function clinicTable(headers,rows){
  return rows.length?'<div class="clinic-table">'+table(headers,rows)+'</div>':'<p>No matching entries.</p>'
}
function management(vs){
  if(!canManageCompanies())return
  const destination=$('#metrics')
  const block=(name,body)=>'<section><h2>'+esc(name)+'</h2>'+body+'</section>'
  const times=v=>/^\d\d:\d\d$/.test(v)?Number(v.slice(0,2))*60+Number(v.slice(3)):NaN
  const minutes=vs.map(v=>times(v.discharge)-times(v.arrival)).filter(n=>n>=0)
  const days=['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
  const matrix=Array.from({length:24},()=>Array(7).fill(0))
  const diagnoses=visitTermReader(false),symptoms=visitTermReader(true)
  const groups=new Map(),monthly=new Map(),returns=[0,0,0],last=new Map()
  for(const v of sorted(vs).reverse()){
    const t=times(v.arrival)
    if(t>=0&&t<1440)matrix[Math.floor(t/60)][new Date(v.date).getUTCDay()]++
    const gap=(Date.parse(v.date)-last.get(v.pid))/86400000
    ;[7,14,30].forEach((limit,i)=>{if(gap>=0&&gap<=limit)returns[i]++})
    last.set(v.pid,Date.parse(v.date))
    const m=v.date.slice(0,7)
    if(!monthly.has(m))monthly.set(m,{med:0,dental:0,follow:0,dx:[],sym:[]})
    const month=monthly.get(m)
    month[v.kind==='Dental'?'dental':'med']++
    if(v.follow)month.follow++
    const dx=[...diagnoses(v)]
    if(!dx.length&&v.diagnosis)dx.push(v.diagnosis)
    month.dx.push(...dx)
    const sx=[...symptoms(v)]
    if(!sx.length&&v.complaint)sx.push(v.complaint)
    month.sym.push(...sx)
    for(const [type,key] of [['Company',companyLabel(v.company)],['Country',db.patients[v.pid].country]]){
      const group=type+' · '+(key||'Unspecified')
      if(!groups.has(group))groups.set(group,{total:0,leave:0,dx:[]})
      const g=groups.get(group)
      g.total++
      g.leave+=Number(v.sickDays||0)
      g.dx.push(...dx)
    }
  }
  const top=list=>esc(tally(list).slice(0,3).map(([name,n])=>name+' ('+n+')').join(', ')||'—')
  const months=[...monthly.keys()].sort()
  const seasonal=unique(months.map(m=>m.slice(5))).map(key=>{
    const entries=months.filter(m=>m.slice(5)===key).map(m=>monthly.get(m))
    return [new Date(2000,Number(key)-1,1).toLocaleDateString('en-GB',{month:'long'}),entries.length,top(entries.flatMap(x=>x.dx)),top(entries.flatMap(x=>x.sym))]
  })
  const end=filters.to?.slice(0,7)||today().slice(0,7)
  const recent=previousMonth(end),past=[recent,previousMonth(recent),previousMonth(previousMonth(recent))]
  const forecast=medicationTotals(vs.filter(v=>past.includes(v.date.slice(0,7)))).rows
  const signals=[]
  for(const k of ['sym','dx']){
    const baseline=new Map(tally(past.slice(1).flatMap(m=>monthly.get(m)?.[k]||[])))
    for(const [name,n] of tally(monthly.get(recent)?.[k]||[])){
      const mean=(baseline.get(name)||0)/2
      if(n>=3&&n>=2*mean)signals.push([k==='sym'?'Symptom':'Diagnosis',esc(name),n,mean])
    }
  }
  destination.innerHTML='<div class="row"><p>'+vs.length+' visits in filter · Returns count visits after a previous matching visit for the same patient, including same-day visits.</p>'+btn('printManagement','Print / Save PDF')+'</div>'+
    grid(...['7 days','14 days','30 days','Mean time in clinic'].map((x,i)=>'<div class="card"><small>'+x+'</small><b>'+(i<3?returns[i]:minutes.length?Math.round(minutes.reduce((a,b)=>a+b,0)/minutes.length)+' min':'—')+'</b></div>'))+
    '<small>Duration uses '+minutes.length+' visits with both times and same-day discharge.</small>'+
    reviewDashboard(vs)+
    block('Monthly and annual workload',clinicTable(['Period','Medical','Dental','Follow-ups','Top diagnoses','Top symptoms'],
      [...unique(months.map(m=>m.slice(0,4))),...months].map(m=>{
        const entries=months.filter(x=>x.startsWith(m)).map(x=>monthly.get(x))
        return [m.length===4?m:monthName(m),...['med','dental','follow'].map(k=>entries.reduce((a,b)=>a+b[k],0)),top(entries.flatMap(x=>x.dx)),top(entries.flatMap(x=>x.sym))]
      })))+
    block('Seasonal patterns',clinicTable(['Calendar month','Years represented','Top diagnoses','Top symptoms'],seasonal))+
    block('Arrival times',clinicTable(['Hour',...days],matrix.map((a,i)=>[String(i).padStart(2,'0')+':00',...a]).filter(a=>a.slice(1).some(Boolean))))+
    block('Diagnosis and sick leave',clinicTable(['Group','Visits','Days issued','Common diagnoses'],[...groups].map(([g,x])=>[esc(g),x.total,x.leave,top(x.dx)])))+
    block('Activity to review','<p>'+monthName(recent)+' · At least three visits and twice the preceding two-month average. Filtered or incomplete months may distort counts. This is a review prompt only.</p>'+clinicTable(['Type','Term','Visits','Earlier mean'],signals))+
    block('Monthly medication forecast','<p>Average across '+past.map(monthName).join(', ')+'. Months outside the filter or without entries contribute zero. Used and prescribed quantities may overlap.</p>'+clinicTable(['Medication','Unit','Used','Prescribed'],forecast.map(r=>[esc(r.name+' '+r.strength),esc(r.unit),esc(monthlyAverage(r.used,3)),esc(monthlyAverage(r.prescribed,3))])))
}
function labTrends(){
  const sets=new Map()
  for(const v of mine(patient)){
    for(const f of currentLabReports(orderedDocuments(v))){
      if(!f.labs)continue
      for(const r of f.labs.rows){
        const key=JSON.stringify([r.test.trim().toLowerCase(),r.unit.trim()])
        if(!sets.has(key))sets.set(key,[])
        sets.get(key).push({...r,when:f.labs.collected||v.date,number:v.number,report:f,order:dailyLabs(patient,v.date).ranks.get(f.id)||0})
      }
    }
  }
  const numeric=s=>/^[+−-]?\d+(?:[.,]\d+)?$/.test(s)?Number(s.replace(',','.').replace('−','-')):NaN
  noteView('Opened patient',db.patients[patient].patientNumber)
  const content=[...sets.values()].map(rows=>{
    rows.sort((a,b)=>a.when.slice(0,10).localeCompare(b.when.slice(0,10))||a.order-b.order||a.when.localeCompare(b.when))
    const points=rows.map(r=>numeric(r.value)),lo=Math.min(...points),hi=Math.max(...points)
    const graph=points.length>1&&Number.isFinite(lo)&&rows[0].unit?
      '<svg class="trend" viewBox="0 0 300 60" role="img" aria-label="Results in order from oldest to newest"><polyline fill="none" stroke="currentColor" stroke-width="2" points="'+points.map((n,i)=>(6+288*i/(points.length-1))+','+(hi===lo?30:54-48*(n-lo)/(hi-lo))).join(' ')+'"/></svg>':''
    return '<section><h3>'+esc(rows[0].test)+' · '+esc(rows[0].unit||'No unit recorded')+'</h3>'+graph+
      clinicTable(['Collection or visit','Result','Change','Reviewed range','Report'],rows.map((r,i)=>{
        const n=points[i],m=r.range.replace(/−/g,'-').replace(/,/g,'.').match(/^\s*(-?\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(-?\d+(?:\.\d+)?)\s*$/i)
        const flag=m&&+m[1]<=+m[2]&&(n<+m[1]?'Below':n>+m[2]?'Above':'')
        const diff=n-points[i-1]
        return [r.when.length>10?displayStamp(r.when):displayDate(r.when)+' · visit',esc(r.value)+(flag?' '+tag(flag,true):''),r.unit&&Number.isFinite(diff)?(diff>0?'+':'')+Number(diff.toPrecision(6)):'—',esc(r.range),btn('viewDoc',r.number,r.report.id,'link')]
      }))
  }).join('')
  modal('<div class="row"><h2>Laboratory history</h2>'+btn('close','Close')+'</div><b>'+esc(db.patients[patient].name)+'</b><p>Oldest first. Each step is one reviewed result. Superseded reports are excluded. Compare only matching methods and units. Flags use confirmed two-sided ranges. Check original reports, especially where times are missing.</p>'+ (content||'<p>No reviewed results.</p>'))
}
function specimenStamps(text,stamps){
  const pattern=/(?:collected|collection|sampled|drawn|specimen taken)(?:\s+(?:date|time|on|at|and|\/)){0,5}\s*[:=-]?\s*(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})[ ,T]+(?:at\s+)?(\d\d?):(\d\d)(?!\d|\s*[ap]m)/gi
  for(const [,a,b,c,h,m] of text.matchAll(pattern)){
    const [year,day]=a.length===4?[a,c]:[c,a]
    const iso=[year,b.padStart(2,'0'),day.padStart(2,'0')].join('-')+'T'+h.padStart(2,'0')+':'+m
    if(year.length===4&&Number.isFinite(Date.parse(iso+'Z'))&&new Date(iso+'Z').toISOString().slice(0,16)===iso)stamps.add(iso)
  }
}
async function selectLabArea(blob,pdf,list,active,status,fileId){
  const panel=document.createElement('div')
  panel.className='area-picker'
  panel.dataset.file=fileId
  panel.innerHTML='<p>Drag a rectangle around complete rows, including the test names, values and units. Check the date and columns against the full report.</p><div class="actions"><button type="button" disabled>Read selection</button><button type="button">Cancel selection</button></div>'
  list.before(panel)
  const [read,cancel]=panel.querySelectorAll('button')
  cancel.onclick=()=>panel.remove()
  let selection,box
  for await(const source of labPages(blob,pdf)){
    if(!active()||!panel.isConnected)return
    const c=document.createElement('canvas'),ctx=c.getContext('2d')
    c.width=source.width;c.height=source.height
    ctx.drawImage(source,0,0)
    panel.append(c)
    const coords=e=>{
      const b=c.getBoundingClientRect()
      return [Math.max(0,Math.min(c.width,(e.clientX-b.left)*c.width/b.width)),Math.max(0,Math.min(c.height,(e.clientY-b.top)*c.height/b.height))]
    }
    c.onpointerdown=e=>{
      if(selection)selection.c.getContext('2d').drawImage(selection.source,0,0)
      c.setPointerCapture(e.pointerId)
      selection={c,source,start:coords(e)}
      read.disabled=true
    }
    c.onpointermove=e=>{
      if(!c.hasPointerCapture(e.pointerId)||selection?.c!==c)return
      const [x,y]=coords(e),[a,b]=selection.start
      box=[Math.min(x,a),Math.min(y,b),Math.abs(x-a),Math.abs(y-b)]
      ctx.drawImage(source,0,0)
      ctx.fillStyle='#00887830';ctx.strokeStyle='#00675d';ctx.lineWidth=c.width/180
      ctx.fillRect(...box);ctx.strokeRect(...box)
      read.disabled=box[2]<40||box[3]<14
    }
  }
  panel.scrollIntoView({block:'center'})
  read.onclick=async()=>{
    read.disabled=true
    try{
      const crop=document.createElement('canvas')
      crop.width=box[2];crop.height=box[3]
      crop.getContext('2d').drawImage(selection.source,...box,0,0,crop.width,crop.height)
      const result=await scanLab(await new Promise(resolve=>crop.toBlob(resolve)),false,()=>active()&&panel.isConnected,status)
      if(!active()||!panel.isConnected)return
      const visit=mine(patient).find(v=>filesFor(v).some(f=>f.id===panel.dataset.file))
      if(!visit||[...result.ids].some(n=>n!==visit.number.toUpperCase()))throw Error('Check the MSS number on the selected report.')
      const known=new Set(Array.from(list.querySelectorAll('[data-col=test]'),e=>termKey(e.value)))
      let added=0
      for(const row of result.rows){
        if(known.has(termKey(row.test))||list.children.length>=100)continue
        if(list.children.length===1&&Array.from(list.querySelectorAll('[data-col]')).every(i=>!i.value))list.replaceChildren()
        labEditor(list,{...row,page:0,uncertain:true,source:'Selected area'})
        known.add(termKey(row.test));added++
      }
      status.textContent=added+' new rows from selection. Existing tests skipped. Check patient identity, dates and every value.'
      panel.remove()
    }catch(e){read.disabled=false;fail(e)}
  }
}
async function fileDigest(blob){
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('')
}
async function duplicateUpload(file){
  const digest=await fileDigest(file)
  if(db.visits.some(v=>v.pid!==patient&&filesFor(v).some(f=>f.digest===digest)))
    return {number:'Also attached to a different patient. Check identity',date:today()}
  for(const v of mine(patient))for(const f of filesFor(v)){
    if(f.size===file.size&&(f.digest||await fileDigest(await labBlob(f)))===digest)return v
  }
  for(const item of $('form')?.staged||[])if(item.file!==file&&item.file.size===file.size&&await fileDigest(item.file)===digest)return {date:today(),number:'Current form'}
}
function docHistory(v,f){
  const docs=filesFor(v),old=docs.find(d=>d.id===f.prior),next=docs.find(d=>d.prior===f.id)
  return '<div class="actions file-history">'+(old?btn('viewDoc','Previous · '+displayStamp(old.created),old.id,'link'):f.prior?tag('Previous version removed'):'')+
    (next?btn('viewDoc','Newer · '+displayStamp(next.created),next.id,'link'):'')+
    (!f.prior&&docs.slice(0,docs.indexOf(f)).some(d=>d.category===f.category&&!docs.some(o=>o.prior===d.id))?btn('versionFile','Link previous version',f.id):'')+
    (!db.practice?btn('sentFile','Record as sent',f.id):'')+
    (f.sent||[]).map(s=>'<small>Sent · '+esc(displayStamp(s.at)+' · '+s.recipient+' · Confirmed by '+s.by)+'</small>').join('')+'</div>'
}
function documentRecord(id,sent){
  const visit=mine(patient).find(v=>filesFor(v).some(d=>d.id===id)),files=filesFor(visit),doc=files.find(d=>d.id===id)
  const candidates=files.slice(0,files.indexOf(doc)).filter(d=>d.category===doc.category&&!files.some(o=>o.prior===d.id))
  modal('<h2>'+ (sent?'Confirm sent email':'Link a previous version')+'</h2><p>'+esc(doc.filename)+'</p>'+
    (sent?'<p>Verify in Outlook Sent Items first. This entry records a staff confirmation only.</p>'+field('sentTo',managerEmail,null,'email',true,'Recipient')+grid(field('sentDay',today(),null,'date',true,'Date sent'),field('sentTime',new Date().toTimeString().slice(0,5),null,'time',true,'Time sent')):
    '<label>Earlier file<select id="prior">'+candidates.map(d=>'<option value="'+esc(d.id)+'">'+esc(d.filename+' · '+displayStamp(d.created))+'</option>').join('')+'</select></label>'+reasonInput('revisionReason'))+
    '<div class="actions">'+btn('close','Cancel')+'<button class="primary" id="recordDoc">Save record</button></div>')
  dateControls(dialog)
  $('#recordDoc').onclick=async()=>{
    try{
      if(![...dialog.querySelectorAll('input')].every(i=>i.reportValidity()))return
      const values=sent?{recipient:$('[name=sentTo]').value,sent:$('[name=sentDay]').value+'T'+$('[name=sentTime]').value}:{prior:$('#prior').value,editReason:readReason('revisionReason')}
      if(db.demo){if(!sent){doc.prior=values.prior;noteView('Linked document revision',doc.filename,values.editReason)}}
      else await api(sent?'sent-record':'revision-link',JSON.stringify({...values,visit:visit.id,document:id}))
      openDayVisit(visit.id)
    }catch(e){fail(e)}
  }
}
async function* documentImages(file,ext){
  if(ext==='pdf'){
    const lib=await import('/ocr/pdf.min.mjs')
    lib.GlobalWorkerOptions.workerSrc='/ocr/pdf.worker.min.mjs'
    const task=lib.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,maxImageSize:24000000})
    try{
      const pdf=await task.promise
      for(let i=1;i<=pdf.numPages;i++){
        const pg=await pdf.getPage(i),original=pg.getViewport({scale:1})
        const viewport=pg.getViewport({scale:1900/Math.max(original.width,original.height)})
        const canvas=document.createElement('canvas')
        canvas.width=viewport.width;canvas.height=viewport.height
        await pg.render({canvasContext:canvas.getContext('2d'),viewport}).promise
        yield {canvas,text:(await pg.getTextContent()).items.map(t=>t.str).join(' ')}
        pg.cleanup()
      }
    }finally{await task.destroy()}
  }else if(sheetTypes.includes(ext)||['txt','docx','heic'].includes(ext)){
    const pages=await documentPages(file,ext)
    try{for(let n=1;n<=pages.numPages;n++)yield {canvas:await pages.render(n)}}
    finally{pages.destroy?.()}
  }else for await(const canvas of labPages(file,false))yield {canvas}
}
function improveScan(canvas){
  const angle=labTilt(canvas)
  const clean=correctLabLighting(angle?rotateLab(canvas,angle):canvas)
  // Trim only blank outer margins, keeping a border around all detected marks.
  const {width:w,height:h}=clean,ctx=clean.getContext('2d')
  const pixels=ctx.getImageData(0,0,w,h).data
  let left=w,right=0,top=h,bottom=0
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4
    if(pixels[i+3]&&Math.min(pixels[i],pixels[i+1],pixels[i+2])<244){
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y)
    }
  }
  if(left>=right||top>=bottom)return clean
  const copy=document.createElement('canvas')
  copy.width=right-left+61;copy.height=bottom-top+61
  const c=copy.getContext('2d')
  c.fillStyle='white';c.fillRect(0,0,copy.width,copy.height)
  c.drawImage(clean,30-left,30-top)
  return copy
}
function patientDocuments(){
  const pid=patient,p=db.patients[pid],visits=mine(pid),all=visits.flatMap(v=>filesFor(v).map(f=>({v,f})))
  modal('<div class="row"><h2>Patient documents</h2>'+btn('close','Close')+'</div><p>'+esc(p.name+' · '+p.patientNumber)+'</p>'+
    '<div class="actions"><input id="fileTerm" type="search" placeholder="Search text in files">'+btn('scanDocs','Search scans')+'</div>'+
    '<p id="fileState" role="status">Search reads files on this device. Printed text recognition may miss words.</p><div id="fileMatches"></div>'+
    '<h3>Export PDF</h3><p>Includes active files only. Office previews may omit formatting or content. Check the PDF before sharing. Store downloads securely.</p>'+
    '<label><input type="checkbox" id="enhance" checked> Straighten photos, correct lighting and trim margins on export</label>'+
    '<div class="actions">'+btn('exportFull','Complete file','','primary')+btn('exportSome','Combine selected')+'</div>'+
    '<div class="file-list">'+all.map(({v,f},i)=>'<label><input type="checkbox" data-file="'+i+'">'+esc(displayDate(v.date)+' · '+f.filename)+'</label>').join('')+'</div>')
  const state=$('#fileState'),result=$('#fileMatches')
  async function run(mode){
    if(state.dataset.busy)return
    const active=()=>dialog.open&&state.isConnected&&patient===pid
    const term=$('#fileTerm').value.trim().toLowerCase()
    const selection=mode==='exportSome'?Array.from(dialog.querySelectorAll('[data-file]:checked'),e=>all[e.dataset.file]):all
    if(mode==='scanDocs'&&!term){state.textContent='Enter a search term.';return}
    if(!selection.length&&mode!=='exportFull'){state.textContent='No documents selected.';return}
    state.dataset.busy='1'
    result.replaceChildren()
    let worker,pdf,missed=0
    try{
      const search=mode==='scanDocs',improve=$('#enhance').checked
      if(search)noteView('Searched patient documents',p.patientNumber)
      if(!search){
        if(!window.PDFLib)await loadLocalScript('pdf-lib.min.js')
        pdf=await PDFLib.PDFDocument.create()
        if(mode==='exportFull')await clinicalPages(pdf,p,visits)
      }
      for(const [index,{f,v}] of selection.entries()){
        if(!active())return
        state.textContent=(search?'Searching ':'Preparing ')+(index+1)+' / '+selection.length
        let match=f.filename.toLowerCase().includes(term)
        try{
          const blob=await labBlob(f)
          for await(const {canvas,text} of documentImages(blob,f.ext)){
            if(!active())return
            if(search){
              if(!match&&!text?.toLowerCase().includes(term)){
                if(!window.Tesseract)await loadLocalScript('tesseract.min.js')
                worker??=await Tesseract.createWorker('eng',1,{workerPath:'/ocr/worker.min.js',workerBlobURL:false,corePath:'/ocr/tesseract-core-lstm.wasm.js',langPath:'/ocr',cacheMethod:'none',errorHandler:()=>{}})
                const scan=await worker.recognize(improveScan(canvas))
                match=scan.data.text.toLowerCase().includes(term)
              }else match=true
              if(match)break
            }else await pdfImage(pdf,improve&&docTypes[f.ext].startsWith('image/')?improveScan(canvas):canvas)
          }
        }catch(e){if(!search)throw Error('Export stopped. Check '+f.filename);missed++}
        if(search&&match)result.insertAdjacentHTML('beforeend',btn('viewDoc',displayDate(v.date)+' · '+f.filename,f.id,'link'))
      }
      if(!active())return
      if(search)state.textContent=result.children.length+' matches · '+missed+' files could not be read.'
      else{
        const bytes=await pdf.save()
        if(!active())return
        const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}))
        const link=document.createElement('a')
        link.download=p.patientNumber+' - '+today()+'.pdf';link.href=url
        link.textContent='Download PDF · '+pdf.getPageCount()+' pages'
        link.onclick=()=>noteView('Exported patient PDF',p.patientNumber)
        result.append(link)
        dialog.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true})
        state.textContent='PDF ready. Review every page before use.'
      }
    }catch(e){state.textContent=e.message}
    finally{delete state.dataset.busy;await worker?.terminate()}
  }
  for(const a of ['scanDocs','exportFull','exportSome'])dialog.querySelector('[data-act="'+a+'"]').onclick=e=>{e.stopPropagation();run(a)}
}
function loadLocalScript(file){
  return new Promise((resolve,reject)=>{
    const el=document.createElement('script')
    el.src='/ocr/'+file;el.onload=resolve;el.onerror=()=>reject(Error('Offline component unavailable.'))
    document.head.append(el)
  })
}
async function pdfImage(pdf,c){
  const buffer=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.94))
  const image=await pdf.embedJpg(await buffer.arrayBuffer())
  const page=pdf.addPage(c.width>c.height?[842,595]:[595,842])
  const size=image.scaleToFit(page.getWidth()-30,page.getHeight()-30)
  page.drawImage(image,{...size,x:15,y:page.getHeight()-15-size.height})
}
async function clinicalPages(pdf,p,vs){
  const c=document.createElement('canvas')
  c.width=1190;c.height=1684
  const ctx=c.getContext('2d')
  let y
  function start(){
    ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height)
    ctx.fillStyle='#10475a';ctx.font='bold 32px Arial'
    ctx.fillText('MSS   /   Confidential patient file   ·   '+p.patientNumber,60,80)
    y=145
  }
  start()
  const lines=[p.name,demographics(p),p.formerNumbers?.join(', '),'Allergies · '+(p.allergies||'Not recorded')]
  for(const v of vs){
    lines.push('#'+displayDate(v.date)+'   '+v.number+'   '+companyLabel(v.company))
    for(const [k,title] of Object.entries({...labels,...examLabels,sickDays:'Sick days',labPending:'Lab status'})){
      if(typeof v[k]==='string'&&v[k]&&k!=='stock')lines.push(title+' · '+(k==='labPending'?(v[k]==='1'?'Pending':'Complete'):k==='followDate'?displayDate(v[k]):v[k]))
    }
    lines.push(v.follow?'Follow-up':'New visit',v.followDate?'Planned return · '+displayDate(v.followDate)+(v.attendedVisit?' · Attended':v.missed?' · Did not attend':''):'',medicationText(v.medications))
    for(const f of filesFor(v)){
      lines.push('Attachment · '+f.filename)
      if(filesFor(v).some(d=>d.prior===f.id))lines.push('Superseded version · See newer attachment')
      if(f.labs){
        if(f.labs.collected)lines.push('Collected · '+displayStamp(f.labs.collected))
        lines.push('Reviewed by '+(f.labs.reviewer||'Unknown')+' · '+displayStamp(f.labs.confirmedAt))
        for(const r of f.labs.rows)lines.push([r.test,r.value,r.unit,r.range].join(' '))
      }
    }
  }
  for(const line of lines.filter(Boolean)){
    const title=line.startsWith('#')
    ctx.font=title?'bold 28px Arial':'24px Arial'
    ctx.fillStyle=title?'#00675d':'#19314a'
    if(title)y+=26
    for(const part of line.split('\n')){
      let text=''
      for(const char of part+'\n'){
        if(char==='\n'||ctx.measureText(text+char).width>1050){
          if(y>1610){await pdfImage(pdf,c);start();ctx.font='24px Arial'}
          ctx.fillText(text,60,y);y+=36;text=''
        }
        text+=char
      }
    }
  }
  await pdfImage(pdf,c)
}

function stockCounts(){
  const stock=db.stockCounts||[]
  modal('<div class="row"><h2>Stock checks</h2>'+btn('close','Close')+'</div><p>Manually recorded balances. Medication records do not change these counts.</p>'+
    clinicTable(['Item','Remaining','Minimum','Last counted'],stock.slice().sort((a,b)=>(a.quantity-a.minimum)-(b.quantity-b.minimum)).map(s=>
      [esc(s.name),tag(String(s.quantity),s.quantity<=s.minimum),s.minimum,displayDate(s.date)]))+
    (canManageCompanies()?'<h3>Record current balance</h3><label>Medication, strength and unit<input id="stockItem" list="stockItems" maxlength="160" required></label><datalist id="stockItems">'+stock.map(s=>'<option value="'+esc(s.name)+'"></option>').join('')+'</datalist>'+
    grid(field('quantity','',null,'number',true,'Remaining'),field('minimum','',null,'number',true,'Alert at or below'))+'<button class="primary" id="recordBalance">Record count</button>':''))
  if(!canManageCompanies())return
  $('#stockItem').onchange=()=>{
    const s=stock.find(x=>x.name===$('#stockItem').value)
    $('[name=minimum]').value=s?.minimum??''
  }
  $('#recordBalance').onclick=async()=>{
    const name=$('#stockItem').value.trim(),quantity=$('[name=quantity]').value,minimum=$('[name=minimum]').value
    if(!name||![quantity,minimum].every(n=>/^\d{1,9}$/.test(n)))return fail(Error('Enter the item and two non-negative whole numbers.'))
    try{
      if(db.demo){
        db.stockCounts=[...stock.filter(x=>x.name.toLowerCase()!==name.toLowerCase()),{name,quantity:+quantity,minimum:+minimum,date:today()}]
        sessionStorage.setItem('clinicCounts',JSON.stringify(db.stockCounts))
      }else await api('stock-count',JSON.stringify({name,quantity,minimum}))
      home()
    }catch(e){fail(e)}
  }
}
