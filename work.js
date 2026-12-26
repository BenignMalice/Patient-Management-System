'use strict'
const contactFields={companyEmergency:'Company emergency contact'}
for(const [prefix,label] of [['emergency','Emergency contact'],['kin','Next of kin']]){
  for(const [k,text] of Object.entries({Name:'name',Relationship:'relationship',Phone:'phone',Alt:'alternate phone',Email:'email',Country:'country'}))
    contactFields[prefix+k]=label+' '+text
}
function contactEditor(values){
  return '<details class="contacts"><summary>Emergency contact and next of kin</summary>'+
    ['emergency','kin','company'].map(prefix=>grid(...Object.keys(contactFields).filter(k=>k.startsWith(prefix)).map(k=>
      field(k,values[k],null,k.endsWith('Email')?'email':/Phone$|Alt$/.test(k)?'tel':'text',false,contactFields[k])))).join('')+'</details>'
}
function contactSummary(person){
  const list=Object.keys(contactFields).filter(k=>person[k])
  return '<details class="contacts"><summary>Emergency contact and next of kin</summary>'+ (list.length?
    grid(...list.map(k=>'<div><small>'+contactFields[k]+'</small><br><strong>'+esc(person[k])+'</strong></div>')):'<p>No contacts recorded.</p>')+'</details>'
}
const asBase64=file=>new Promise((resolve,reject)=>{
  const reader=new FileReader()
  reader.onload=()=>resolve(reader.result.split(',')[1])
  reader.onerror=()=>reject(Error('Could not read file'))
  reader.readAsDataURL(file)
})
const decodeFile=encoded=>Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))
const demoWorkKey='mss-work-v1'
async function work(type,op,data={}){
  if(db.demo){
    const store=JSON.parse(sessionStorage.getItem(demoWorkKey)||'{}')
    const item=store[data.key]
    if(op==='list')return {items:Object.values(store).filter(r=>r.type===type).reverse()}
    if(op==='read')return item
    if(op==='delete')delete store[data.key]
    else store[data.key]={...data,type,author:item?.author||operator.name,by:operator.name,at:today()+'T'+new Date().toTimeString().slice(0,5),rev:(item?.rev||0)+1}
    sessionStorage.setItem(demoWorkKey,JSON.stringify(store))
    return store[data.key]
  }
  const res=await staffFetch('/work',{method:'POST',headers:{'X-Session':token,'X-Version':String(db.version)},body:JSON.stringify({type,op,...data})})
  const result=await res.json()
  if(!res.ok)throw Error(result.error||'Could not save. Check the clinic connection.')
  return result
}
function workTools(){
  return '<div class="actions work-tools">'+btn('drafts','Visit drafts')+btn('templates','Word templates')+
    (canManageCompanies()?btn('medicineList','Medication list')+btn('quality','Quality control'):'')+btn('release','App updates')+'</div>'
}
async function draftCount(){
  const b=$('[data-act=drafts]')
  if(!b)return
  const {items}=await work('draft','list')
  if(b.isConnected)b.textContent='Visit drafts'+(items.length?' ('+items.length+')':'')
}
function visitSnapshot(){
  const {staged,...values}=draft()
  delete values.staged
  return {values:{...values,pid:patient,id:edit,parent},staged:[...staged]}
}
function snapshotToken({values,staged}){
  return JSON.stringify([values,staged.map(x=>x.uid)])
}
function watchDraft(item){
  const el=$('form')
  el.record={key:item?.key||'draft-'+crypto.randomUUID(),rev:item?.rev||0}
  el.lastSnapshot=snapshotToken(visitSnapshot())
  const bar=document.createElement('div')
  bar.className='draft-tools'
  bar.innerHTML='<small id="draftState" role="status">'+(item?'Draft resumed · '+esc(item.author):'Autosaves changes every 30 seconds')+'</small>'+btn('keepDraft','Save draft & exit')
  el.prepend(bar)
}
async function keepDraft(force=false){
  const el=$('form')
  if(!el?.record||window.saving)return
  if(el.pending){await el.pending;if(el.isConnected)return keepDraft(force);return}
  const snap=visitSnapshot(),hash=snapshotToken(snap),state=$('#draftState')
  if(!el.assignPatient&&hash===el.lastSnapshot&&(!force||el.record.rev))return
  const demo=db.demo
  state.textContent='Saving draft…'
  el.pending=(async()=>{
    const files=[]
    if(!demo)for(const {file,key} of snap.staged)files.push({name:file.name,category:uploadKinds[key],data:await asBase64(file)})
    if(!el.isConnected)return
    const values=snap.values
    const result=await work('draft','write',{...el.record,assignPatient:el.assignPatient,values,files,title:values.name||'Unnamed patient',day:values.date})
    el.assignPatient=false
    el.record.rev=result.rev
    el.lastSnapshot=hash
    state.textContent='Draft saved · '+displayStamp(result.at)+(demo&&snap.staged.length?' · Demo files excluded':'')
  })()
  try{await el.pending}
  catch(e){state.textContent='Draft not saved · '+e.message;throw e}
  finally{el.pending=null}
}
setInterval(()=>{if(db&&operator&&$('form')?.record)keepDraft().catch(()=>{})},30000)
document.addEventListener('visibilitychange',()=>{if(document.hidden&&db&&operator&&$('form')?.record)keepDraft().catch(()=>{})})
async function usePatient(pid,follow=''){
  const el=$('form')
  if(el.pending)await el.pending
  const data=draft(),visit=follow&&db.visits.find(x=>x.id===follow)
  if(visit){data.kind=visit.kind;data.company=data.company||visit.company}
  for(const key of personalFields)delete data[key]
  delete data.reportedAge
  form(pid,'',follow,data)
  if(el.record.rev){
    const editor=$('form')
    editor.record=el.record
    editor.assignPatient=true
    await keepDraft(true)
  }
}
async function visitDrafts(){
  const {items}=await work('draft','list')
  modal('<div class="row"><h2>Visit drafts</h2>'+btn('close','Close')+'</div><p>Shared unfinished work. Only saving a completed visit issues a number and updates reports.</p>'+
    (items.map(r=>'<article class="work-item"><b>'+esc(r.title)+'</b> · '+esc(displayDate(r.day))+
      '<div>Started by '+esc(r.author)+' · Updated by '+esc(r.by)+' · '+esc(displayStamp(r.at))+'</div>'+
      '<div class="actions">'+btn('resumeDraft','Resume',r.key,'primary')+btn('deleteDraft','Discard',r.key)+'</div></article>').join('')||'<p>No unfinished visits.</p>'))
}
async function resumeDraft(key){
  const item=await work('draft','read',{key}),v=item.values
  if(item.stale){
    modal('<h2>Patient record changed</h2><p>Review the saved record before copying any current information. This draft cannot overwrite the newer record.</p>'+
      '<div class="old-draft">'+Object.entries(v).filter(([key,value])=>value&&(labels[key]||contactFields[key]||key==='medications')).map(([key,value])=>
        '<p><b>'+esc(contactFields[key]||labels[key]||'Medications')+'</b><br>'+esc(key==='medications'?medicationText(value):['date','dob','followDate'].includes(key)?displayDate(value):value)+'</p>').join('')+'</div>'+btn('close','Close'))
    return
  }
  if(!db.demo&&item.version!==db.version){await api('load');return resumeDraft(key)}
  const staged=item.files.map(f=>({uid:crypto.randomUUID(),key:f.category==='Patient details'?'notes':Object.keys(uploadKinds).find(k=>uploadKinds[k]===f.category),file:new File([decodeFile(f.data)],f.name)}))
  form(v.pid,v.id,v.parent,{...v,staged},item)
}
async function removeWork(type,key){
  const {items}=await work(type,'list')
  const record=items.find(i=>i.key===key)
  const editReason=prompt('Explain why you are removing '+record.title+'. This will be audited.')
  if(editReason===null)return
  await work(type,'delete',{key,rev:record.rev,editReason:checkReason(editReason)})
  if(type==='draft'){await draftCount();return visitDrafts()}
  if(type==='quality')return qualityReview()
  return templateLibrary()
}
function timeline(){
  const person=db.patients[patient]
  noteView('Viewed patient timeline',person.patientNumber)
  modal('<div class="timeline-heading"><span>Patient timeline</span>'+btn('close','Close')+
    '<div><h2>'+esc(person.name)+'</h2>'+tag(person.patientNumber)+'</div></div>'+
    '<div class="actions">'+['All','Medical','Dental','Trauma','Follow-up','Vital signs','Investigations','Documents'].map(k=>'<button type="button" data-line="'+k+'">'+k+'</button>').join('')+'</div><div id="patientLine"></div>')
  function draw(filter){
    const vs=mine(patient).filter(v=>filter==='All'||filter===v.kind||filter==='Follow-up'&&v.follow||
      filter==='Vital signs'&&vitalSummary(v)||filter==='Investigations'&&(examDone(v.lab)||examDone(v.imaging)||filesFor(v).some(f=>isLab(f)||f.category==='Radiology report'))||filter==='Documents'&&filesFor(v).length)
    for(const b of dialog.querySelectorAll('[data-line]')){
      b.classList.toggle('primary',filter===b.dataset.line)
      b.onclick=()=>draw(b.dataset.line)
    }
    $('#patientLine').innerHTML=vs.map(v=>'<article><small>'+esc(displayDate(v.date)+' · '+(v.arrival||'')+' · '+v.number)+'</small><h3>'+esc(v.kind)+(v.follow?' · Follow-up':'')+'</h3><strong>'+esc(v.complaint)+'</strong><p>'+esc(v.diagnosis||'Diagnosis not recorded')+'</p>'+
     (vitalSummary(v)?'<p>'+esc(vitalSummary(v))+'</p>':'')+[v.lab,v.imaging].filter(examDone).map(x=>tag(x)).join(' ')+'<div class="actions">'+btn('openWork','Open visit',v.id)+filesFor(v).map(f=>btn('viewDoc',f.category,f.id,'link')).join('')+'</div></article>').join('')||'<p>No matching visits.</p>'
  }
  draw('All')
}
function qualityFindings(){
  const issues=[],numbers=new Map(),days=new Map(),people=new Map(),employees=new Map(),episodes=new Map()
  const add=(kind,v,reason,other)=>issues.push({kind,id:v?.id,other:other?.id,title:reason,signature:JSON.stringify([kind,v?.id,other?.id,reason])})
  const first=new Map()
  for(const v of db.visits)if(!v.follow)first.set(v.episode,v)
  for(const v of sorted(db.visits)){
    const p=db.patients[v.pid]
    if(!people.has(v.pid))people.set(v.pid,v)
    if(v.arrival&&v.discharge&&v.discharge<v.arrival)add('Times',v,'Discharge before arrival · '+v.arrival+' to '+v.discharge)
    if(v.date>today())add('Date',v,'Future visit · '+displayDate(v.date))
    if(p.dob&&(p.dob>v.date||Number(v.date.slice(0,4))-Number(p.dob.slice(0,4))>120))add('Birth date',v,'Review birth date · '+displayDate(p.dob))
    if(!v.company||isSLS(v.company)&&!v.employee)add('Company',v,'Missing company or SLS number')
    if(isSLS(v.company)&&v.employee){
      const k=norm(v.employee),prior=employees.get(k)
      if(prior&&prior.pid!==v.pid)add('Company',v,'Same SLS number on different files · '+v.employee,prior)
      else employees.set(k,v)
    }
    const root=first.get(v.episode)
    if(v.follow&&(!root||root.pid!==v.pid||root.number!==v.number||root.date>v.date))add('Follow-up',v,'Check original encounter and MSS link',root)
    if(!v.follow&&/^follow[ -]?up\b/i.test(v.complaint))add('Follow-up',v,'New episode has a follow-up complaint')
    const m=/^MSS(\d{8})\.(\d+)(?:RD?|ED?)?$/i.exec(v.number)
    if(!m){add('Number',v,'Unexpected MSS format · '+v.number);continue}
    const seq=Number(m[2]),key=m[1]+'.'+seq,prev=numbers.get(key)
    if(prev&&(prev.pid!==v.pid||prev.episode!==v.episode||!prev.follow&&!v.follow))add('Duplicate number',v,'Check shared MSS sequence · '+v.number,prev)
    else numbers.set(key,v)
    if(!v.follow){
      if(!days.has(m[1]))days.set(m[1],new Map())
      days.get(m[1]).set(seq,v)
      if(v.date.replaceAll('-','')!==m[1])add('Number',v,'Visit date differs from assigned number · '+v.number)
    }
  }
  for(const [day,entries] of days){
    let n=0
    for(const seq of [...entries.keys()].sort((a,b)=>a-b)){
      if(seq>n+1)add('Sequence gap',entries.get(seq),'MSS'+day+' · Missing '+(n+1)+(seq>n+2?'–'+(seq-1):''))
      n=seq
    }
  }
  for(const v of people.values()){
    const p=db.patients[v.pid],key=norm(p.name).replace(/(.)\1+/g,'$1')
    if(!key)continue
    const prior=episodes.get(key)
    if(prior)add('Similar name',v,'Possible duplicate patient · '+p.name,prior)
    else episodes.set(key,v)
  }
  return issues
}
async function issueId(issue){
  return 'quality-'+await fileDigest(new Blob([issue.signature]))
}
async function qualityReview(){
  if(!canManageCompanies())throw Error('Manager access required.')
  noteView('Viewed quality control')
  const {items}=await work('quality','list')
  const issues=qualityFindings()
  const known=new Map(items.map(r=>[r.key,r]))
  await Promise.all(issues.map(async r=>r.key=await issueId(r)))
  modal('<div class="row"><h2>Register quality control</h2>'+btn('close','Close')+'</div><p>Review prompts only. Check overnight visits, historical imports and retained numbers before making corrections.</p>'+
    grid(field('qcFilter','',unique(issues.map(i=>i.kind)),'select',false,'Issue type'),'<label><input type="checkbox" id="acknowledged"> Show acknowledged</label>')+'<div id="qcRows"></div>')
  function draw(){
    const filter=$('[name=qcFilter]').value
    const list=issues.filter(r=>(!filter||r.kind===filter)&&known.has(r.key)===$('#acknowledged').checked)
    const map=new Map(db.visits.map(v=>[v.id,v]))
    $('#qcRows').innerHTML='<p>'+list.length+' findings</p>'+list.map(r=>{
      const ack=known.get(r.key)
      return '<article class="work-item">'+tag(r.kind,!ack)+' '+esc(r.title)+'<div class="actions">'+[r.id,r.other].filter(Boolean).map(id=>btn('openWork',db.patients[map.get(id).pid].name+' · '+map.get(id).number,id,'link')).join('')+(ack?esc(ack.by+' · '+ack.reason)+btn('reopenQC','Reopen',r.key):btn('acceptQC','Acknowledge',r.key))+'</div></article>'
    }).join('')
  }
  $('[name=qcFilter]').onchange=$('#acknowledged').onchange=draw
  draw()
}
async function acknowledge(key){
  if(!canManageCompanies())return
  const row=Array.from(dialog.querySelectorAll('[data-act=acceptQC]')).find(b=>b.dataset.id===key)
  if(!row)return
  const reason=prompt('Explain why this finding needs no further action.')
  if(reason===null)return
  await work('quality','write',{key,editReason:checkReason(reason),reason,title:row.closest('article').textContent.slice(0,230)})
  await qualityReview()
}
function mergeFields(v={},p={}){
  const values={patientName:p.name,patientNumber:p.patientNumber,firstName:p.firstName,lastName:p.lastName,
    dob:displayDate(p.dob),age:p.dob?ageToday(p.dob,v.date||today()):estimatedAge(p),gender:p.gender,country:p.country,phone:p.phone,email:p.email,
    allergies:p.allergies,mssNumber:v.number,visitDate:displayDate(v.date),company:v.company?companyLabel(v.company):'',
    visitType:v.kind,followDate:displayDate(v.followDate),medications:medicationText(v.medications||[]),today:displayDate(today()),staff:operator.name}
  for(const k of Object.keys(contactFields))values[k]=p[k]
  for(const k of Object.keys(examLabels))values[k]=v[k]
  values.bmi=bmiOf(v)
  for(const k of ['employee','arrival','discharge','priority','complaint','diagnosis','treatment','consultant','nurse','lab','imaging','comments','sickDays'])values[k]=v[k]
  return values
}
async function wordTemplate(bytes){
  const {unzipSync,zipSync,strFromU8,strToU8}=window.fflate||await import('/ocr/browser.js')
  let size=0,count=0
  const parts=unzipSync(bytes,{filter:entry=>{
    size+=entry.originalSize
    if(++count>1000||size>32*1024*1024||/\.\.|activex|vbaproject|embeddings\/|\.bin$|__proto__/i.test(entry.name))throw Error('Use a plain DOCX file without embedded objects.')
    return true
  }})
  if(!parts['word/document.xml'])throw Error('Select a Word DOCX document.')
  const names=new Set(),paths=[],ns='http://schemas.openxmlformats.org/wordprocessingml/2006/main'
  function processPart(path,replacements){
    const xml=new DOMParser().parseFromString(strFromU8(parts[path]),'application/xml')
    if(xml.querySelector('parsererror'))throw Error('Invalid template XML.')
    for(const para of xml.getElementsByTagNameNS(ns,'p')){
      const runs=Array.from(para.getElementsByTagNameNS(ns,'t')).filter(t=>{let node=t.parentElement;while(node&&node.localName!=='p')node=node.parentElement;return node===para})
      let full=''
      const spans=runs.map(t=>{const start=full.length;full+=t.textContent;return {t,start,end:full.length}})
      for(const m of [...full.matchAll(/\{\{\s*([a-zA-Z][a-zA-Z0-9_ ]{0,60}?)\s*\}\}/g)].reverse()){
        names.add(m[1])
        if(!replacements)continue
        const finish=m.index+m[0].length
        for(const {t,start,end} of spans){
          if(end<=m.index||start>=finish)continue
          const before=start<=m.index?t.textContent.slice(0,m.index-start)+replacements[m[1]]:''
          t.textContent=before+t.textContent.slice(finish-start)
          t.setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve')
        }
      }
    }
    return strToU8(new XMLSerializer().serializeToString(xml))
  }
  for(const path of Object.keys(parts)){
    if(/\.(xml|rels)$/.test(path)&&/<!DOCTYPE|TargetMode\s*=\s*["']External|<\w+:(?:altChunk|instrText|fldSimple)\b/i.test(strFromU8(parts[path])))throw Error('Remove external links, automatic Word fields and embedded content.')
    if(/^word\/(document|header\d+|footer\d+)\.xml$/.test(path)){paths.push(path);processPart(path)}
  }
  if(!names.size||names.size>100)throw Error('Use 1–100 named placeholders, such as {{patientName}}, in the template.')
  return {names:[...names],generate:values=>{
    const output={...parts}
    for(const path of paths)output[path]=processPart(path,values)
    return zipSync(output)
  }}
}
async function templateLibrary(visitId=''){
  const {items}=await work('template','list')
  const visit=visitId&&mine(patient).find(v=>v.id===visitId)
  modal('<div class="row"><h2>Word templates</h2>'+btn('close','Close')+'</div>'+
    (visit?'<p>'+esc(db.patients[patient].name+' · '+visit.number+' · '+displayDate(visit.date))+'</p>':'<p>Open Generate document on a saved visit to fill a template.</p>')+
    items.map(item=>'<article class="work-item"><b>'+esc(item.title)+'</b><small> · '+esc(item.by)+' · '+displayDate(item.at)+'</small><div class="actions">'+
      (visit?btn('fillTemplate','Fill template',item.key,'primary'):'')+btn('downloadTemplate','Download blank',item.key)+
      (canManageCompanies()?btn('removeTemplate','Remove template',item.key):'')+'</div></article>').join('')+
    (!items.length?'<p>No templates yet. A manager or admin can add a blank DOCX.</p>':'')+
    '<details><summary>Available placeholders</summary><p>'+Object.keys(mergeFields()).map(x=>'{{'+esc(x)+'}}').join(' · ')+'</p></details>'+
    (canManageCompanies()?'<h3>Add a blank Word template</h3><p>Use approved DOCX files up to 5 MB with no patient data. Placeholders work in ordinary paragraphs, tables, headers and footers.</p><label>Template name<input id="templateName" maxlength="100"></label><input id="wordSource" type="file" accept=".docx"><button id="saveTemplate">Save template</button>':''))
  dialog.dataset.templateVisit=visitId
  if($('#saveTemplate'))$('#saveTemplate').onclick=async e=>{
    const button=e.currentTarget
    try{
      button.disabled=true
      const file=$('#wordSource').files[0],title=$('#templateName').value.trim()
      if(!file||!title||file.size>5*1024*1024)throw Error('Enter a name and select a blank DOCX file up to 5 MB.')
      await wordTemplate(new Uint8Array(await file.arrayBuffer()))
      await work('template','write',{title,content:await asBase64(file),key:'template-'+crypto.randomUUID()})
      await templateLibrary(visitId)
    }catch(err){fail(err)}finally{button.disabled=false}
  }
}
function saveWordFile(file){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(file)
  link.download=file.name
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
async function fillTemplate(key,blank=false){
  const visitId=dialog.dataset.templateVisit
  const item=await work('template','read',{key}),bytes=decodeFile(item.content)
  const template=await wordTemplate(bytes)
  if(blank)return saveWordFile(new File([bytes],item.title+'.docx',{type:docTypes.docx}))
  const visit=mine(patient).find(v=>v.id===visitId),person=db.patients[patient]
  if(!visit)throw Error('Reopen the patient visit.')
  const fields=mergeFields(visit,person)
  const keys=Object.keys(fields)
  const normalized=x=>x.toLowerCase().replace(/[ _]/g,'')
  modal('<div class="row"><h2>'+esc(item.title)+'</h2>'+btn('close','Cancel')+'</div><p>'+esc(person.name+' · '+visit.number+' · '+displayDate(visit.date))+'</p><p>Review each field. Changes apply to this document only.</p>'+
    template.names.map((name,i)=>{
      const key=keys.find(k=>normalized(k)===normalized(name))
      return grid(field('map'+i,key||'',keys,'select',false,esc(name)),field('word'+i,fields[key]??'',null,'area',false,'Document value'))
    }).join('')+'<label><input type="checkbox" id="approveWord"> I checked the patient, visit and document values.</label>'+
    '<div class="actions"><button id="makeWord" class="primary">Download Word</button><button id="attachWord">Preview and attach</button></div>')
  dialog.oninput=e=>{if(e.target.matches('[name^=word],[name^=map]')&&$('#approveWord'))$('#approveWord').checked=false}
  template.names.forEach((n,i)=>$('[name=map'+i+']').onchange=e=>{$('[name=word'+i+']').value=fields[e.target.value]??''})
  function generate(attach){
    try{
      if(!$('#approveWord').checked)throw Error('Review and confirm document values first.')
      const values=Object.fromEntries(template.names.map((name,i)=>[name,$('[name=word'+i+']').value]))
      const file=new File([template.generate(values)],person.name+' - '+visit.number+' - '+item.title+'.docx',{type:docTypes.docx})
      noteView('Generated visit document',person.patientNumber+' · '+visit.number+' · '+item.title)
      if(!attach)return saveWordFile(file)
      const target=uploadTarget(visit)
      previewUpload(file,'Other · '+item.title,target,'Confirm and save',()=>attachGenerated(visit,file)).catch(fail)
    }catch(e){fail(e)}
  }
  $('#makeWord').onclick=()=>generate(false)
  $('#attachWord').onclick=()=>generate(true)
}
async function attachGenerated(visit,file){return attach(visit.id,[file],'Other')}
async function checkLocalBuild(){
  const res=await staffFetch('/build',{method:'POST',headers:{'X-Session':token}})
  if(!res.ok)throw Error('Update check failed.')
  const info=await res.json(),button=$('[data-act=release]')
  if(button&&info.available)button.textContent='Update available · '+info.available
  return info
}
async function releaseInfo(){
  let info={version:'1.4.0',notes:'Clinical review with medical references, discrepancy checks, photo correction, source zoom and management statistics.'}
  if(!db.demo)info=await checkLocalBuild()
  modal('<div class="row"><h2>App updates</h2>'+btn('close','Close')+'</div><p>'+tag('Installed · '+info.version)+'</p><p>'+esc(info.notes)+'</p>'+
    (db.demo?'<p>Installation and rollback are available in the Windows package.</p>':
      '<h3>'+esc(info.error||(!info.trusted?'Publisher setup required':info.available?'Verified release '+info.available:'No newer package found'))+'</h3><p>'+esc(info.releaseNotes)+'</p>'+
      '<p>Checks local signed packages in '+esc(info.folder)+'. Use Manage updates.cmd on each PC after closing the app. See README for trust setup, backup and rollback.</p>'+btn('release','Check again')))
}
