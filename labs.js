'use strict'
// Offline OCR only proposes values. No ranges or diagnoses are supplied by the app.
const labLabels={
  wbc:'WBC',gran:'Gran',granulocytes:'Gran',lymph:'Lymph',lymphocytes:'Lymph',mono:'Mono',monocytes:'Mono',
  rbc:'RBC',hb:'Hb',hgb:'Hb',haemoglobin:'Hb',hemoglobin:'Hb',hct:'HCT',mcv:'MCV',mch:'MCH',mchc:'MCHC',
  plt:'Platelets',platelets:'Platelets',rdw:'RDW',mpv:'MPV',na:'Sodium',sodium:'Sodium',k:'Potassium',
  potassium:'Potassium',cl:'Chloride',chloride:'Chloride',glucose:'Glucose',urea:'Urea',creatinine:'Creatinine',
  ph:'pH',pco2:'PCO2',po2:'PO2',be:'BE',hco3:'HCO3',thb:'tHb',so2:'SO2',haematocrit:'Haematocrit'
}
function labRows(words){
  // Locate results on the same baseline, even when the OCR engine splits the columns into separate blocks.
  const rows=[]
  const used=new Set()
  const center=w=>(w.bbox.y0+w.bbox.y1)/2
  const sortedWords=words.slice().sort((a,b)=>a.bbox.x0-b.bbox.x0)
  for(const label of words){
    const key=label.text.toLowerCase().replace(/[:+%#-]+$/,'')
    if(!Object.hasOwn(labLabels,key))continue
    const height=label.bbox.y1-label.bbox.y0
    const right=sortedWords.filter(w=>w.bbox.x0>=label.bbox.x1&&w.bbox.x0-label.bbox.x1<height*19&&
      Math.abs(center(w)-center(label))<height*0.6&&!/^[|:]+$/.test(w.text))
    if(/^count$|^\(rel\)$/i.test(right[0]?.text))right.shift()
    const result=right.shift()
    if(!result||used.has(result)||!/^[-+<>]?\d+(?:[.,]\d+)?$/.test(result.text))continue
    // A bare power of ten next to a volume unit can be a misread unit on an empty row.
    if(/^10[369]?$/.test(result.text)&&/^[/^]/.test(right[0]?.text))continue
    used.add(result)
    const tail=right.map(w=>w.text).join(' ').split(/\s+(?:gran|lymph|mono|rbc|wbc|hb|hct|mcv|mch)\b/i)[0]
    const unit=tail.match(/^(%|(?:10(?:[³⁶⁹]|\^[369])|mmol|µmol|umol|mg|g)\s*\/\s*(?:[uµμ]l|dl|l)|fl|pg)(?=\s|$)/i)?.[1]||''
    const range=tail.slice(unit.length).trim().match(/^\(\s*(\d+(?:[.,]\d+)?\s*[-–]\s*\d+(?:[.,]\d+)?)\s*\)/)?.[1]||''
    const differential=['gran','lymph','mono','granulocytes','lymphocytes','monocytes'].includes(key)
    const suffix=!differential?'':unit==='%'||label.text.endsWith('%')?' (%)':unit.startsWith('10')?' (absolute)':''
    rows.push({test:labLabels[key]+suffix,value:result.text,unit,range,uncertain:Math.min(label.confidence,result.confidence)<80||(differential&&!suffix)})
  }
  return rows
}

async function* labPages(blob,pdf){
  if(pdf){
    const reader=await import('/ocr/pdf.min.mjs')
    reader.GlobalWorkerOptions.workerSrc='/ocr/pdf.worker.min.mjs'
    const task=reader.getDocument({data:new Uint8Array(await blob.arrayBuffer()),isEvalSupported:false,maxImageSize:24000000,useWasm:false})
    try{
      const doc=await task.promise
      if(doc.numPages>4)throw Error('Split the PDF into files of up to four pages.')
      for(let i=1;i<=doc.numPages;i++){
        const page=await doc.getPage(i)
        const natural=page.getViewport({scale:1})
        const viewport=page.getViewport({scale:2400/Math.max(natural.width,natural.height)})
        const canvas=document.createElement('canvas')
        canvas.width=viewport.width
        canvas.height=viewport.height
        await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise
        yield canvas
        page.cleanup()
      }
    }finally{await task.destroy()}
  }else{
    const img=await createImageBitmap(blob)
    const scale=Math.min(2,2400/Math.max(img.width,img.height))
    const canvas=document.createElement('canvas')
    canvas.width=img.width*scale
    canvas.height=img.height*scale
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='white'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.drawImage(img,0,0,canvas.width,canvas.height)
    img.close()
    yield canvas
  }
}
async function scanLab(blob,pdf,active,status,showPage){
  if(!window.Tesseract)await new Promise((resolve,reject)=>{
    const script=document.createElement('script')
    script.src='/ocr/tesseract.min.js'
    script.onload=resolve
    script.onerror=reject
    document.head.append(script)
  })
  const worker=await Tesseract.createWorker('eng',1,{
    workerPath:'/ocr/worker.min.js',workerBlobURL:false,corePath:'/ocr/tesseract-core-lstm.wasm.js',
    langPath:'/ocr',cacheMethod:'none',errorHandler:()=>{}
  })
  const rows=[],ids=new Set()
  try{
    await worker.setParameters({tessedit_pageseg_mode:'11'})
    let page=0
    for await(const canvas of labPages(blob,pdf)){
      if(!active())break
      if(showPage)showPage(canvas)
      status.textContent='Reading page '+(++page)+' on this device…'
      // Boost the contrast of the red instrument values while retaining the printed labels.
      const ctx=canvas.getContext('2d'),pixels=ctx.getImageData(0,0,canvas.width,canvas.height)
      const d=pixels.data
      for(let i=0;i<d.length;i+=4){
        if(d[i]>d[i+1]+22&&d[i]>d[i+2]+15)d[i]=d[i+1]=d[i+2]=Math.max(0,d[i+1]-65)
      }
      ctx.putImageData(pixels,0,0)
      const {data}=await worker.recognize(canvas,{}, {blocks:true,text:true})
      for(const id of data.text.match(/MSS\d{8}\.\d{2,}[A-Z]*/gi)||[])ids.add(id.toUpperCase())
      const words=(data.blocks||[]).flatMap(b=>b.paragraphs.flatMap(p=>p.lines.flatMap(l=>l.words)))
      rows.push(...labRows(words).map(r=>({...r,page})))
    }
    return {rows,ids}
  }finally{await worker.terminate()}
}

const labFields={test:'Test',value:'Result',unit:'Unit',range:'Reference range'}
const readableLab=f=>f.category==='Laboratory results'&&['png','jpg','jpeg','webp','pdf'].includes(f.ext)
const demoOrders=new Map()
const isLab=f=>f.category==='Laboratory results'
function dailyLabs(pid,day){
  const files=mine(pid).filter(v=>v.date===day).flatMap(filesFor).filter(isLab)
  const ids=db.demo?demoOrders.get(pid+':'+day):db.labOrders?.[pid]?.[day]
  const ranks=new Map((ids||[]).map((id,i)=>[id,i+1]))
  const confirmed=files.length===ranks.size&&files.every(f=>ranks.has(f.id))
  files.sort((a,b)=>(ranks.get(a.id)??Infinity)-(ranks.get(b.id)??Infinity))
  return {files,ranks,confirmed}
}
function orderedDocuments(v){
  const files=filesFor(v)
  if(!files.some(isLab))return files
  const {confirmed,ranks}=dailyLabs(v.pid,v.date)
  if(!confirmed)return files
  const labs=files.filter(isLab).sort((a,b)=>ranks.get(a.id)-ranks.get(b.id))
  let i=0
  return files.map(f=>isLab(f)?labs[i++]:f)
}
function labPosition(v,f){
  if(!isLab(f))return ''
  const {files,ranks,confirmed}=dailyLabs(v.pid,v.date)
  if(files.length<2)return ''
  return '<div class="actions">'+tag(confirmed?'Report '+ranks.get(f.id)+' of '+files.length:'Order unconfirmed',!confirmed)+
    btn('labOrder',confirmed?'Change report order':'Confirm report order',v.date,'link')+'</div>'
}
async function labBlob(f){
  let data=f.file
  if(!db.demo){
    const response=await staffFetch('/document',{method:'POST',headers:{'X-Session':token},body:f.id})
    if(!response.ok)throw Error('Could not open the lab report.')
    data=await response.blob()
  }
  return new Blob([data],{type:docTypes[f.ext]})
}
function orderLabs(day,queue=[]){
  const pid=patient
  const {files,ranks}=dailyLabs(pid,day)
  modal('<h2>Confirm lab report order</h2><p>'+esc(db.patients[pid].name)+' · '+esc(displayDate(day))+
    '</p><p>Arrange reports from first to last using the collection times on the originals. Upload times may differ.</p>'+
    '<div id="labOrder"></div>'+(ranks.size?reasonInput('orderReason'):'')+'<div class="actions">'+btn('close','Cancel')+'<button type="button" class="primary" id="confirmOrder">Confirm order</button></div>')
  dialog.scrollTop=0
  const list=$('#labOrder'),save=$('#confirmOrder')
  function refresh(){
    Array.from(list.children).forEach((el,i)=>{
      el.querySelector('b').textContent='Report '+(i+1)+' of '+files.length
      el.querySelector('.earlier').disabled=i===0
      el.querySelector('.later').disabled=i===files.length-1
    })
  }
  for(const f of files){
    const el=document.createElement('article')
    el.dataset.id=f.id
    el.innerHTML='<b></b>'+(queue.includes(f.id)?' '+tag('New'):'')+'<p>'+esc(f.filename)+'<br><small>Uploaded '+esc(displayStamp(f.created))+'</small></p>'+
      (readableLab(f)?'<details><summary>View original</summary><div></div></details>':'')+
      '<div class="actions"><button type="button" class="earlier">Move earlier</button><button type="button" class="later">Move later</button></div>'
    list.append(el)
    el.querySelector('.earlier').onclick=()=>{list.insertBefore(el,el.previousElementSibling);refresh()}
    el.querySelector('.later').onclick=()=>{list.insertBefore(el.nextElementSibling,el);refresh()}
    const preview=el.querySelector('details')
    if(preview)preview.ontoggle=async()=>{
      const area=preview.querySelector('div')
      if(!preview.open||area.hasChildNodes())return
      area.textContent='Loading…'
      try{
        const blob=await labBlob(f)
        for await(const canvas of labPages(blob,f.ext==='pdf')){
          if(!area.isConnected)return
          if(!area.childElementCount)area.replaceChildren()
          area.append(canvas)
        }
      }catch{area.textContent='Could not display this report. Check the original before confirming.'}
    }
  }
  refresh()
  save.onclick=async()=>{
    const ids=Array.from(list.children,el=>el.dataset.id)
    save.disabled=true
    try{
      const editReason=readReason('orderReason')
      if(db.demo){
        const order=keys=>keys.map((key,i)=>(i+1)+'. '+(files.find(f=>f.id===key)?.filename||key)).join('\n')
        const before=order(demoOrders.get(pid+':'+day)||[])
        demoOrders.set(pid+':'+day,ids)
        noteView('Confirmed lab order',db.patients[pid].patientNumber,editReason,'Lab report order',
          [{field:'Lab report order',before,after:order(ids)}])
      }else await api('lab-order',JSON.stringify({pid,day,ids,confirmed:true,editReason}))
      if(!dialog.open||!list.isConnected)return
      historyPage(pid)
      const pending=ids.filter(id=>queue.includes(id))
      if(pending.length)reviewLab(pending[0],pending.slice(1)).catch(fail)
      else notice('Lab report order confirmed.')
    }catch(e){fail(e)}finally{save.disabled=false}
  }
}

function reviewUploads(visitId,count){
  if(!count)return false
  const visit=mine(patient).find(v=>v.id===visitId)
  // Both upload paths append attachments in selection order. Never reopen older files on edit.
  const added=filesFor(visit).slice(-count).filter(isLab)
  if(!added.length)return false
  const queue=added.filter(readableLab).map(f=>f.id)
  if(dailyLabs(patient,visit.date).files.length>1){
    orderLabs(visit.date,queue)
    return true
  }
  if(!queue.length)return false
  reviewLab(queue[0],queue.slice(1)).catch(fail)
  return true
}
function labSummary(f){
  if(f.category!=='Laboratory results')return ''
  if(!readableLab(f))return '<p>To extract results, attach a JPEG, PNG, WebP or PDF.</p>'
  const summary=f.labs?'<p>Reviewed lab results · '+esc(displayStamp(f.labs.confirmedAt))+'</p>'+
    table(Object.values(labFields),f.labs.rows.map(row=>Object.keys(labFields).map(k=>esc(row[k]||'—')))):''
  return '<div class="lab-summary">'+summary+btn('extractLab',f.labs?'Edit reviewed results':'Extract results',f.id,'primary')+'</div>'
}
function labEditor(container,r){
  const row=document.createElement('fieldset')
  row.innerHTML='<legend>'+esc(r.page?'Page '+r.page+' · OCR suggestion':'Manual review')+'</legend>'+
    (r.uncertain?'<small>Uncertain reading or column. Check against the original.</small>':'')+
    '<div class="lab-inputs">'+Object.entries(labFields).map(([k,title])=>
      '<label>'+title+'<input autocomplete="off" maxlength="100" data-col="'+k+'" value="'+esc(r[k])+'" '+(['test','value'].includes(k)?'required':'')+'></label>').join('')+
    '</div><div class="row"><label><input type="checkbox" required>Checked against report</label><button type="button" class="link">Remove</button></div>'
  row.querySelector('button').onclick=()=>row.remove()
  row.querySelector('.lab-inputs').oninput=()=>row.querySelector('[type=checkbox]').checked=false
  container.append(row)
}
async function reviewLab(id,remaining=[]){
  const v=mine(patient).find(x=>filesFor(x).some(d=>d.id===id))
  const f=filesFor(v).find(d=>d.id===id)
  const {files,ranks,confirmed}=dailyLabs(v.pid,v.date)
  if(files.length>1&&!confirmed)return orderLabs(v.date,[id,...remaining])
  const position=files.length>1?'Report '+ranks.get(id)+' of '+files.length+' · ':''
  const person=db.patients[v.pid]
  const next=()=>reviewLab(remaining[0],remaining.slice(1)).catch(fail)
  modal('<div class="lab-review"><div class="row"><h2>Review lab results</h2>'+
    (remaining.length?'<button type="button" id="skipLab">Skip to next report</button>':btn('close','Cancel'))+'</div>'+
    '<p>'+position+esc(f.filename)+(remaining.length?' · '+remaining.length+' more to review':'')+'</p>'+
    '<p>Check each result before saving. Skipping or cancelling keeps the report without saving these changes.</p>'+
    '<p>'+esc([person.name,person.patientNumber,v.number,displayDate(v.date)].join(' · '))+'</p>'+
    '<div class="lab-layout"><div id="labSource"></div><div><p id="labState" role="status">Opening report…</p><div id="labRows"></div></div></div></div>')
  dialog.scrollTop=0
  const list=$('#labRows'),status=$('#labState'),source=$('#labSource')
  if(remaining.length)$('#skipLab').onclick=next
  const active=()=>dialog.open&&list.isConnected
  const blob=await labBlob(f)
  if(!active())return
  releaseDoc()
  docUrl=URL.createObjectURL(blob)
  const pdf=f.ext==='pdf'
  source.innerHTML=pdf?'<iframe title="Original laboratory report" src="'+docUrl+'"></iframe>':
    '<img alt="Original laboratory report" src="'+docUrl+'"><button type="button">Zoom image</button>'
  if(!pdf)source.querySelector('button').onclick=()=>source.classList.toggle('zoom')
  // Mobile browsers often cannot display embedded PDFs. Keep a copy of each original page before contrast processing.
  let showPage
  if(pdf&&db.demo){
    source.innerHTML='<button type="button">Zoom report</button>'
    source.querySelector('button').onclick=()=>source.classList.toggle('zoom')
    showPage=canvas=>{
      const copy=document.createElement('canvas')
      copy.width=canvas.width
      copy.height=canvas.height
      copy.getContext('2d').drawImage(canvas,0,0)
      source.insertBefore(copy,source.lastChild)
    }
    if(f.labs){
      for await(const canvas of labPages(blob,true)){
        if(!active())return
        showPage(canvas)
      }
    }
  }
  let rows=f.labs?.rows,warning='Check the patient identity and every field against the original. Remove incorrect rows.'
  if(!rows){
    status.textContent='Starting offline recognition…'
    try{
      const scan=await scanLab(blob,pdf,active,status,showPage)
      if(!active())return
      if([...scan.ids].some(n=>n!==v.number.toUpperCase())){
        status.textContent='Possible MSS number mismatch. Check the original and patient file before proceeding.'
        return
      }
      rows=scan.rows
      if(!scan.ids.size)warning='MSS number not verified. '+warning
      if(!rows.length)warning='No supported results detected. Enter values manually. '+warning
    }catch{
      rows=[]
      warning='Could not read this file automatically. Enter results manually only if the report is legible. '+warning
    }
  }
  if(!active())return
  status.textContent=warning
  const controls=document.createElement('div')
  controls.innerHTML=(f.labs?reasonInput('labReason'):'')+'<button type="button" class="link">＋ Add row</button><p><label><input type="checkbox" required>I verified the patient and visit against the original report.</label></p><button class="primary" type="button">Save reviewed results</button>'
  list.after(controls)
  for(const row of rows)labEditor(list,row)
  const add=()=>labEditor(list,{})
  if(!rows.length)add()
  controls.querySelector('button').onclick=add
  const save=controls.querySelector('.primary')
  save.onclick=async()=>{
    if(!list.children.length){status.textContent='Add at least one result.';return}
    for(const input of dialog.querySelectorAll('input'))if(!input.reportValidity())return
    const data=Array.from(list.children,row=>Object.fromEntries(Array.from(row.querySelectorAll('[data-col]'),input=>[input.dataset.col,input.value.trim()])))
    save.disabled=true
    const skip=$('#skipLab')
    if(skip)skip.disabled=true
    try{
      const editReason=readReason('labReason')
      if(db.demo){
        if(data.some(r=>!r.test||!r.value))throw Error('Enter each test name and result.')
        const changes=[]
        const previous=f.labs?.rows||[]
        if(f.labs)for(let i=0;i<Math.max(previous.length,data.length);i++){
          const a=previous[i]||{},b=data[i]||{}
          for(const [k,field] of Object.entries(labFields)){
            if((a[k]||'')!==(b[k]||''))changes.push({field,context:'Row '+(i+1)+' · '+(a.test||b.test),before:a[k]||'',after:b[k]||''})
          }
        }
        noteView('Saved reviewed lab results',db.patients[v.pid].patientNumber+' · '+v.number,editReason,'Laboratory results',changes)
        f.labs={rows:data,confirmedAt:today()+'T'+new Date().toTimeString().slice(0,5)}
      }else await api('confirm-labs',JSON.stringify({pid:v.pid,visit:v.id,document:id,confirmed:true,rows:data,editReason}))
      if(active()){
        historyPage(v.pid)
        document.getElementById('visit-'+v.id)?.scrollIntoView()
        if(remaining.length){next();return}
        notice(db.demo?'Reviewed results kept in this tab until refresh.':'Reviewed results saved with the lab report.')
      }
    }catch(e){fail(e)}finally{save.disabled=false;if(skip)skip.disabled=false}
  }
}
