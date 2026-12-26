'use strict'

// Format typed or pasted values before validation, duplicate checks and visit previews.
function formatEntry(event){
  const input=event.target
  if(event.isComposing||!(input instanceof HTMLInputElement)||input.readOnly)return
  const email=input.type==='email'
  if(!email&&!input.matches('[name=emergencyName],[name=kinName],[name=kinCountry],[name=emergencyCountry],#staffName,[name=firstName],[name=lastName],[name=country],[name=consultant],[name=nurse],[name=company],[data-company-key=name],[data-company-key=fullName],[data-company-key=title]'))return
  const original=input.value
  let value=email?original.toLowerCase():original.replace(/(^|[\s'’\-])\p{L}/gu,s=>s.toUpperCase())
  if(input.name==='company'||(input.dataset.companyKey==='name'&&!input.closest('fieldset'))){
    const code=value.trim().toUpperCase()
    if(['SLS','DOS','CTG'].includes(code))value=value.replace(/\S+/,code)
  }
  if(original===value)return
  const start=input.selectionStart,end=input.selectionEnd
  input.value=value
  if(start!==null)input.setSelectionRange(start,end)
}
document.addEventListener('input',formatEntry,true)
document.addEventListener('change',formatEntry,true)

const $=s=>document.querySelector(s), main=$('main'), dialog=$('dialog')
let token=location.hash.slice(1), db, patient, edit, parent, timer, section='Overview', filters={}
history.replaceState(null,'','/')
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const btn=(a,t,id='',cls='')=>`<button type="button" class="${cls}" data-act="${a}" data-id="${esc(id)}">${esc(t)}</button>`
const tag=(s,w=false)=>`<span class="tag ${w?'warn':''}">${esc(s)}</span>`
const grid=(...s)=>'<div class="grid">'+s.join('')+'</div>'
const head=(t,buttons='')=>`<div class="row"><h1>${esc(t)}</h1><div class="actions">${buttons}</div></div>`
const table=(cols,rows)=>`<table><thead><tr>${cols.map(x=>'<th>'+x+'</th>').join('')}</tr></thead><tbody>${rows.map(r=>'<tr>'+r.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')}</tbody></table>`
const sorted=vs=>vs.slice().reverse().sort((a,b)=>(b.date+b.arrival).localeCompare(a.date+a.arrival))
const mine=id=>sorted(db.visits.filter(v=>v.pid===id))
const unique=a=>[...new Set(a.filter(Boolean))].sort()
const today=()=>{let d=new Date();return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)}
const displayDate=iso=>iso?iso.slice(0,10).split('-').reverse().join('/'):''
const displayStamp=iso=>displayDate(iso)+' '+iso.slice(11,16)
const localStamp=d=>displayDate(new Date(+d-d.getTimezoneOffset()*60000).toISOString())+' '+d.toTimeString().slice(0,5)
const calendarIcon='<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4m8-4v4M8 14h2m4 0h2m-8 3h2"/></svg>'
const monthLabels=Array.from({length:12},(_,m)=>new Date(2024,m,1).toLocaleString('en-GB',{month:'long'}))
function periodControl(input){
  const title=input.getAttribute('aria-label')||input.closest('label').firstChild.textContent.trim()
  const wrap=document.createElement('span'),button=document.createElement('button')
  wrap.className='period-control'
  input.before(wrap)
  wrap.append(input,button)
  input.tabIndex=-1
  input.setAttribute('aria-hidden','true')
  button.type='button'
  button.setAttribute('aria-haspopup','dialog')
  const sync=()=>{
    const label=input.id==='periodYear'?input.value:monthName(input.value)
    button.innerHTML=calendarIcon+'<span>'+esc(label)+'</span><i></i>'
    button.setAttribute('aria-label',title+', '+label)
  }
  sync()
  input.addEventListener('change',sync)
  button.onclick=()=>openDateMenu(input,button,title)
}

// The native input remains the source of truth for validation and saved values.
function openDateMenu(input,trigger,title){
  if(input.disabled)return
  const yearOnly=input.id==='periodYear'
  const dayMode=input.type==='date'
  const options=input.options?Array.from(input.options,o=>o.value):null
  const now=today(),selected=input.value
  const min=input.min||'0001-01-01',max=input.max||'9999-12-31'
  const candidate=selected||(input.id==='calJump'&&calendarMonth?calendarMonth:now)
  const initial=candidate<min.slice(0,candidate.length)?min:candidate>max.slice(0,candidate.length)?max:candidate
  let year=Number(initial.slice(0,4)),month=Number(initial.slice(5,7))||1
  let view=yearOnly?'years':dayMode?'days':'months'
  const limits=options?.slice().sort()
  const earliest=limits?.[0]||min,latest=limits?.at(-1)||max
  const low=Number(earliest.slice(0,4)),high=Number(latest.slice(0,4))
  const firstYear=Math.min(low,9988),lastStart=Math.max(firstYear,high-11)
  const clampStart=value=>Math.max(firstYear,Math.min(lastStart,value))
  let start=clampStart(year-5)
  const menu=document.createElement('dialog')
  menu.className='date-menu'
  menu.setAttribute('aria-label',title)
  document.body.append(menu)
  trigger.setAttribute('aria-expanded','true')
  window.addEventListener('resize',position)
  menu.onclose=()=>{
    window.removeEventListener('resize',position)
    trigger.setAttribute('aria-expanded','false')
    menu.remove()
  }
  const pad=(n,size=2)=>String(n).padStart(size,'0')
  const ym=()=>pad(year,4)+'-'+pad(month)
  const valid=value=>options?options.some(x=>x.startsWith(value)):value>=min.slice(0,value.length)&&value<=max.slice(0,value.length)
  function commit(value){
    if(value&&!valid(value))return
    menu.close()
    if(!input.isConnected||input.disabled)return
    input.value=value
    input.dispatchEvent(new Event('input',{bubbles:true}))
    input.dispatchEvent(new Event('change',{bubbles:true}))
  }
  function position(){
    const anchor=trigger.getBoundingClientRect(),width=menu.offsetWidth,height=menu.offsetHeight
    const below=anchor.bottom+7,above=anchor.top-height-7
    const compact=innerWidth<600
    const x=compact?(innerWidth-width)/2:Math.min(innerWidth-width-12,Math.max(12,anchor.right-width))
    const y=compact?(innerHeight-height)/2:below+height<innerHeight-10?below:above>10?above:(innerHeight-height)/2
    menu.style.left=x+'px'
    menu.style.top=y+'px'
  }
  function choice(value,label,description){
    const checked=selected.startsWith(value),current=now.startsWith(value)
    return '<button data-value="'+value+'" aria-label="'+description+'" aria-pressed="'+checked+'"'+
      (current?' aria-current="date"':'')+(valid(value)?'':' disabled')+'>'+label+'</button>'
  }
  function draw(focus=''){
    const years=view==='years',days=view==='days'
    const range=yearOnly?options.slice().sort().reverse():Array.from({length:12},(_,i)=>pad(start+i,4))
    const heading=years?(yearOnly?'Choose year':start+' – '+(start+11)):
      (days?'<button data-op="months" aria-label="Choose month">'+monthLabels[month-1]+'</button>':'')+
      '<button data-op="years" aria-label="Choose year">'+year+'</button>'
    const period=days?'month':years?'12 years':'year'
    const atStart=years?start<=firstYear:days?ym()<=earliest.slice(0,7):year<=low
    const atEnd=years?start>=lastStart:days?ym()>=latest.slice(0,7):year>=high
    const arrow=(delta,label)=>'<button data-step="'+delta+'" aria-label="'+(delta<0?'Previous ':'Next ')+period+'"'+
      ((delta<0?atStart:atEnd)?' disabled':'')+'>'+label+'</button>'
    let grid=''
    if(years){
      grid=range.map(y=>choice(y,Number(y),y)).join('')
    }else if(!days){
      grid=monthLabels.map((name,i)=>choice(pad(year,4)+'-'+pad(i+1),name.slice(0,3),name+' '+year)).join('')
    }else{
      const first=new Date(ym()+'-01T12:00:00')
      const offset=(first.getDay()+6)%7
      first.setMonth(first.getMonth()+1,0)
      grid=['Mo','Tu','We','Th','Fr','Sa','Su'].map(day=>'<span>'+day+'</span>').join('')+'<b></b>'.repeat(offset)
      for(let d=1;d<=first.getDate();d++)grid+=choice(ym()+'-'+pad(d),d,d+' '+monthLabels[month-1]+' '+year)
    }
    const target=now.slice(0,yearOnly?4:dayMode?10:7)
    const clear=dayMode&&!input.required&&input.id!=='dayDate'&&input.id!=='calJump'
    menu.innerHTML='<div class="date-top"><strong>'+esc(title)+'</strong><button data-op="close" aria-label="Close picker">×</button></div>'+
      '<div class="date-heading">'+(yearOnly?'':arrow(-1,'‹'))+'<div aria-live="polite">'+heading+'</div>'+(yearOnly?'':arrow(1,'›'))+'</div>'+
      (years&&!yearOnly?'<div class="year-jump"><input inputmode="numeric" maxlength="4" placeholder="Enter year" aria-label="Enter year"><button data-op="jump">Go</button></div>':'')+
      '<div class="date-options '+view+'">'+grid+'</div>'+
      '<div class="date-bottom">'+(clear?'<button data-op="clear">Clear</button>':'')+
      '<button data-op="today"'+(valid(target)?'':' disabled')+'>'+(dayMode?'Today':yearOnly?'This year':'This month')+'</button></div>'
    if(!menu.open)menu.showModal()
    position()
    const active=focus&&menu.querySelector(focus)
    const fallback=menu.querySelector('[aria-pressed=true]:enabled')||menu.querySelector('[aria-current]:enabled')||menu.querySelector('[data-value]:enabled')||menu.querySelector('button')
    const nextFocus=active&&!active.disabled?active:fallback
    nextFocus.focus({preventScroll:true})
  }
  function jump(){
    const field=menu.querySelector('input')
    if(!/^\d{4}$/.test(field.value)||!Number(field.value)||!valid(field.value)){
      field.setCustomValidity('Enter an available four-digit year.')
      field.reportValidity()
      field.oninput=()=>field.setCustomValidity('')
      return
    }
    choose(field.value)
  }
  function choose(value){
    if(yearOnly||value.length===10||(!dayMode&&value.length===7))return commit(value)
    year=Number(value.slice(0,4))
    if(value.length===4){
      view='months'
      draw('[data-value="'+ym()+'"]')
    }else{
      month=Number(value.slice(5))
      view='days'
      draw()
    }
  }
  menu.onclick=e=>{
    if(e.target===menu){
      const r=menu.getBoundingClientRect()
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)menu.close()
      return
    }
    const button=e.target.closest('button')
    if(!button)return
    const {op,step,value}=button.dataset
    if(value)return choose(value)
    if(op==='close')return menu.close()
    if(op==='clear')return commit('')
    if(op==='today')return commit(now.slice(0,yearOnly?4:dayMode?10:7))
    if(op==='jump')return jump()
    if(step){
      if(view==='years')start=clampStart(start+12*Number(step))
      else if(view==='months')year+=Number(step)
      else{
        month+=Number(step)
        if(month===13){year++;month=1}
        if(month===0){year--;month=12}
      }
      draw('[data-step="'+step+'"]')
    }else{
      view=op
      start=clampStart(year-5)
      draw(view==='years'?'[data-value="'+pad(year,4)+'"]':'[data-value="'+ym()+'"]')
    }
  }
  menu.onkeydown=e=>{
    if(e.target.matches('input')&&e.key==='Enter'){e.preventDefault();jump();return}
    if(!e.target.dataset.value)return
    const cols=view==='days'?7:3
    const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-cols,ArrowDown:cols}[e.key]
    if(!delta)return
    e.preventDefault()
    const cells=[...menu.querySelectorAll('[data-value]')]
    cells[cells.indexOf(e.target)+delta]?.focus()
  }
  draw()
}

function dateControls(root=main){
  for(const field of root.querySelectorAll('input[type=month]'))periodControl(field)
  for(const picker of root.querySelectorAll('input[type=date]')){
    const title=picker.closest('label').textContent.trim()
    const box=document.createElement('span')
    box.className='date-control'
    picker.before(box)
    const text=document.createElement('input')
    text.type='text'
    text.inputMode='numeric'
    const pattern='DD/MM/YYYY'
    text.placeholder=pattern
    text.autocomplete='off'
    text.setAttribute('aria-label',title+' ('+pattern+')')
    picker.setAttribute('aria-label','Choose '+title+' from calendar')
    const icon=document.createElement('button')
    icon.type='button'
    icon.className='date-icon'
    icon.setAttribute('aria-label','Choose '+title+' from calendar')
    icon.setAttribute('aria-haspopup','dialog')
    icon.innerHTML=calendarIcon
    icon.onclick=()=>openDateMenu(picker,icon,title)
    picker.tabIndex=-1
    picker.setAttribute('aria-hidden','true')
    text.onkeydown=e=>{
      if(e.key==='ArrowDown'&&e.altKey){e.preventDefault();icon.click()}
    }
    box.append(text,icon,picker)
    picker.className='date-picker'
    const show=()=>{
      text.value=displayDate(picker.value)
      text.setCustomValidity('')
    }
    show()
    picker.addEventListener('input',show)
    picker.addEventListener('change',show)
    picker.addEventListener('click',e=>{e.preventDefault();icon.click()})
    function read(e){
      e.stopPropagation()
      const raw=text.value.trim()
      const digits=raw.replace(/[ .\/-]/g,'')
      const iso=/^\d{8}$/.test(digits)?digits.slice(4)+'-'+digits.slice(2,4)+'-'+digits.slice(0,2):''
      picker.value=iso
      text.setCustomValidity(raw&&!picker.value?'Enter a valid date as '+pattern+'.':'')
      if(!raw||picker.value){
        if(e.type==='change'||raw===digits)show()
        picker.dispatchEvent(new Event(e.type,{bubbles:true}))
      }else if(e.type==='change')text.reportValidity()
      else if(picker.form)picker.form.oninput?.({target:picker})
    }
    text.oninput=read
    text.onchange=read
    picker.syncDisabled=()=>{icon.disabled=text.disabled=picker.disabled}
    picker.syncDisabled()
  }
}

function notice(msg){
  clearTimeout(timer)
  const n=$('#notice')
  n.hidden=false;n.textContent=msg;timer=setTimeout(()=>n.hidden=true,5500)
}
function modal(html){
  dialog.innerHTML=html+'<p role="alert"></p>'
  if(!dialog.open)dialog.showModal()
}
// Keep navigation in this staff session only. Rebuild from current data on return.
const backStack=[]
let currentRoute='',goingBack=false
function rememberPage(route){
  const state={route,y:scrollY,label:route.startsWith('patient:')?'Patient record':main.querySelector('h1')?.textContent||'Previous page'}
  const value=id=>document.getElementById(id)?.value||''
  if(route==='day'){
    state.day=$('#dayRegister').dataset.day
    state.label='Daily register · '+displayDate(state.day)
  }else if(route==='home'){
    state.search=value('search')
    state.gaps=value('gapFilter')
    state.expanded=$('#incomplete')?.open
  }else if(route==='companies'){
    state.query=value('companyFilter')
    state.mode=value('companyStatus')
    state.opened=Array.from(main.querySelectorAll('.directory details[open] summary'),s=>s.firstChild.textContent)
  }else if(route==='calendar'){
    state.month=calendarMonth
    state.day=selectedDay
  }else if(route==='clients'){
    Object.assign(state,$('#clientReports').dataset)
  }else if(route==='manual'){
    state.company=value('guideCompany')
    state.opened=Array.from(main.querySelectorAll('#manualTopics details')).flatMap((el,i)=>el.open?[i]:[])
  }else if(route==='archive'){
    state.date=value('reportDate')
    state.search=value('reportSearch')
  }else if(route==='stats'){
    state.section=section
    state.filters={...filters}
  }
  const grid=main.querySelector('.day-scroll,.gap-list,.client-scroll')
  if(grid)state.position={left:grid.scrollLeft,top:grid.scrollTop}
  return state
}
function goBack(){
  const state=backStack.pop()
  if(!state)return home()
  function restoreInput(id,value){
    const el=document.getElementById(id)
    if(!el||!value)return
    el.value=value
    el.dispatchEvent(new Event('input'))
  }
  goingBack=true
  try{
    switch(state.route){
      case 'day':dayRegister(state.day,state.position);break
      case 'companies':
        companyDirectory('',state.mode,state.query)
        for(const el of main.querySelectorAll('.directory details summary')){
          if(state.opened.includes(el.firstChild.textContent)){
            el.parentElement.open=true
            el.parentElement.ontoggle()
          }
        }
        break
      case 'calendar':
        calendarMonth=state.month
        selectedDay=state.day
        plannedCalendar()
        break
      case 'clients':clientReports(state.client,state.month);break
      case 'manual':userManual(state.company,state.opened);break
      case 'stats':section=state.section;filters=state.filters;stats();break
      case 'archive':
        reportArchive()
        restoreInput('reportDate',state.date)
        restoreInput('reportSearch',state.search)
        $('#reportDate').onchange()
        break
      default:{
        const pid=state.route.startsWith('patient:')&&state.route.slice(8)
        if(pid&&db.patients[pid])historyPage(pid)
        else{
          home()
          restoreInput('search',state.search)
          if(state.expanded&&$('#incomplete'))$('#incomplete').open=true
          restoreInput('gapFilter',state.gaps)
        }
      }
    }
    if(state.position)main.querySelector('.client-scroll,.gap-list')?.scrollTo(state.position)
    scrollTo(0,state.y)
  }finally{goingBack=false}
}
function page(html,tab='home',route=tab){
  // A discarded or submitted visit form must never reappear via Back.
  if(!goingBack&&currentRoute&&currentRoute!==route){
    if(currentRoute==='form'){
      if(backStack.at(-1)?.route===route)backStack.pop()
    }else{
      backStack.push(rememberPage(currentRoute))
      if(backStack.length>40)backStack.shift()
    }
  }
  $('.date-menu[open]')?.close()
  currentRoute=route
  const previous=backStack.at(-1)
  if(previous)html='<div class="page-return">'+btn('back','‹ Back','','back-button')+'<span>'+esc(previous.label)+'</span></div>'+html
  dialog.close()
  main.innerHTML=(db?.practice?'<p>'+tag('PRACTICE • Use fictional data only',true)+'</p>':'')+html
  dateControls()
  document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.act===tab))
  scrollTo(0,0)
}
async function api(action,body=''){
  const resp=await staffFetch('/'+action,{method:'POST',headers:{'X-Session':token,'X-Version':String(db?.version??0)},body})
  const data=await resp.json()
  if(!resp.ok)throw Error(data.error||'Session ended. Relaunch the app.')
  if(token && action!=='email' && !action.startsWith('backup-') && action!=='preview' && action!=='ping')db=data
  if(['load','save','save-files','merge','appointment'].includes(action))syncCalendar()
  return data
}
function fail(e){
  const msg=e.message||'Relaunch the app.'
  if(dialog.open)dialog.querySelector('[role=alert]').textContent=msg
  else notice(msg)
}
const norm=s=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
function similar(x,y){
  let a=norm(x),b=norm(y)
  if(!a||!b)return false
  if(a===b)return true
  const close=(s,t)=>{
    if(s===t)return true
    let limit=Math.min(s.length,t.length)<4?0:Math.min(s.length,t.length)<9?1:2
    if(Math.abs(s.length-t.length)>limit)return false
    let prev=Array.from({length:t.length+1},(_,i)=>i)
    for(let i=1;i<=s.length;i++){
      let row=[i]
      for(let j=1;j<=t.length;j++)row.push(Math.min(row[j-1]+1,prev[j]+1,prev[j-1]+(s[i-1]!==t[j-1])))
      prev=row
    }
    return prev[t.length]<=limit
  }
  return close(a,b)||a.split(' ').every(s=>b.split(' ').some(t=>close(s,t)))
}
const patientRef=p=>'Patient '+p.patientNumber
function numberMatch(q,p){
  const key=q.toUpperCase().replace(/[\s-]/g,'')
  return key.startsWith('PAT')&&[p.patientNumber,...(p.formerNumbers||[])].some(n=>n.replace('-','').startsWith(key))
}
const matches=(q,p)=>numberMatch(q,p)||norm(p.name).includes(norm(q))||similar(q,p.name)||similar(p.name,q)
function missingDetails(v,includePatient=true){
  const p=db.patients[v.pid], gaps=[]
  const blank=x=>!String(x??'').trim()
  if(includePatient){
    if(blank(p.name))gaps.push(['firstName','Name'])
    if(blank(p.dob)&&estimatedAge(p)==='')gaps.push(['dob','Date of birth or age'])
    if(blank(p.gender))gaps.push(['gender','Gender'])
    if(blank(p.country))gaps.push(['country','Country'])
  }
  if(blank(v.company))gaps.push(['companyChoice','Company'])
  if(isSLS(v.company)&&blank(v.employee))gaps.push(['employee','SLS company number'])
  for(const key of ['date','arrival','discharge','kind','priority','complaint','diagnosis','treatment']){
    if(key==='treatment'&&!blank(v.treatmentChoices))continue
    if(blank(v[key]))gaps.push([key,labels[key]])
  }
  if(blank(v.consultant)&&blank(v.nurse))gaps.push(['consultant','Consultant or RN / ALS / ILS'])
  return gaps
}
function incompleteNotice(){
  const checked=new Set(),issues=[]
  for(const v of sorted(db.visits)){
    const gaps=missingDetails(v,!checked.has(v.pid))
    checked.add(v.pid)
    if(gaps.length)issues.push({v,gaps})
  }
  if(!issues.length)return ''
  const count=new Set(issues.map(i=>i.v.pid)).size
  return `<details id="incomplete"><summary>${count} incomplete patient ${count===1?'file':'files'} · Review details</summary><label class="gap-filter">Filter incomplete records<input id="gapFilter" type="search" placeholder="Name, number or missing detail" autocomplete="off"></label><p id="noGaps" hidden>No matching incomplete records.</p><div class="gap-list">${issues.map(({v,gaps})=>{
    const p=db.patients[v.pid]
    return `<article><div><b>${esc(p.name)} · ${esc(p.patientNumber)}</b><br><small>${esc(dashboardDate(v.date))} · ${esc(v.number)} · ${esc(companyLabel(v.company))}</small><p>Missing — ${esc(gaps.map(g=>g[1]).join(', '))}</p></div>${btn('completeVisit','Complete record',v.id)}</article>`
  }).join('')}</div></details>`
}
function completeVisit(id){
  const v=db.visits.find(x=>x.id===id)
  form(v.pid,id)
  const gaps=missingDetails(v)
  const el=$('form').elements
  for(const [key] of gaps)el.namedItem(key)?.classList.add('needs-detail')
  if(gaps.length){
    const first=el.namedItem(gaps[0][0])
    first.focus({preventScroll:true})
    first.scrollIntoView({block:'center'})
  }
}

const managerEmail='dms.mia.somalia@mssteam.net'
function dailyReports(){
  if(db.sitreps)return db.sitreps
  // The phone demo uses the visits in this temporary session.
  const reports={[today()]:[]}
  const value=s=>s?.trim().replace(/\s+/g,' ')||'Not recorded'
  for(const v of db.visits){
    const rows=reports[v.date]??=[]
    rows.push({kind:v.kind,complaint:value(v.complaint),company:value(v.company),country:value(db.patients[v.pid].country),follow:v.follow})
  }
  return reports
}
const followCount=rows=>rows.filter(r=>r.follow).length
function reportGroups(rows){
  const medical=[],dental=[]
  for(const row of rows){
    if(row.kind?.trim().toLowerCase()==='dental')dental.push(row)
    else medical.push(row)
  }
  return [['Medical',medical],['Dental',dental]]
}
function reportSection([name,visits]){
  const heading='<h3>'+name+' visits: '+visits.length+' · Follow-ups: '+followCount(visits)+'</h3>'
  if(!visits.length)return heading
  return heading+'<div class="daily-rows">'+table(['Presenting problem','Company','Country'],visits.map((r,i)=>[
    (i+1)+') '+esc(r.complaint)+(r.follow?' '+tag('Follow-up'):''),esc(r.company),esc(r.country)
  ]))+'</div>'
}
function reportCard(day,archive=false){
  const rows=dailyReports()[day]||[]
  const title=day===today()?'Today’s SITREP':'Daily SITREP'
  return `<div class="row"><h2>${title} ${archive?'<small>'+esc(displayDate(day))+'</small>':''}</h2><div class="actions">
    ${archive?'':btn('reports','Search archive')}${btn('reportEmail','Email SITREP',day,'primary')}</div></div>
    <div class="daily-totals"><span>Total visits <b>${rows.length}</b></span><span>Follow-up visits <b>${followCount(rows)}</b></span>
    ${archive?'':'<button class="planned" data-act="calDay" data-id="'+esc(day)+'">Scheduled today <b>'+db.visits.filter(v=>v.followDate===day&&isScheduled(v)).length+'</b></button>'}</div>
    ${reportGroups(rows).map(reportSection).join('')}
    ${rows.length?'':'<div class="no-visits"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M8 5H5v16h14V5h-3M9 3h6v4H9zM8 11h8m-8 4h5"/></svg>No visits recorded for this date.</div>'}
    ${temperatureSummary(day)}`
}
function reportArchive(){
  const days=dailyReports()
  page(head('SITREP archive')+
    '<section>'+grid('<label>Report date<input type="date" id="reportDate"></label>','<label>Search reports<input type="search" id="reportSearch" placeholder="Problem, company, country or date"></label>')+
    '<div class="actions">'+btn('resetReports','Clear filters','','link')+'</div><p id="reportCount"></p><div id="reportList"></div></section>','home','archive')
  function filter(){
    const q=$('#reportSearch').value.trim().toLowerCase(),day=$('#reportDate').value
    const dates=Object.keys(days).sort().reverse().filter(d=>(!day||d===day)&&(!q||displayDate(d).includes(q)||d.includes(q)||days[d].some(r=>
      [r.complaint,r.company,r.country,r.follow?'follow-up':''].join(' ').toLowerCase().includes(q))))
    $('#reportCount').textContent=dates.length+' matching daily reports · Open a date to see the entire day.'
    $('#reportList').innerHTML=dates.map(d=>`<div class="report-day">${btn('dayReport',displayDate(d),d,'link')}<span>${days[d].length} visits · ${followCount(days[d])} follow-ups</span></div>`).join('')
  }
  $('#reportSearch').oninput=filter
  $('#reportDate').onchange=filter
  filter()
}
const sensors={medFridge:'Medication fridge',medLogger:'Medication logger',bloodFridge:'Bloods fridge',bloodLogger:'Bloods logger'}
function savedReadings(day){
  if(db.demo)return JSON.parse(sessionStorage.getItem('demoTemperatures')||'{}')[day]||{}
  return db.temperatures?.[day]||{}
}
function temperatureGrid(readings,editable){
  return '<div class="temp-grid"><b>Temperatures (°C)</b><b>AM</b><b>PM</b>'+
    Object.entries(sensors).map(([key,label])=>'<span>'+label+'</span>'+['AM','PM'].map(period=>{
      const field=key+period,value=readings[field]
      return editable?`<input data-reading="${field}" aria-label="${label} ${period} in °C" inputmode="decimal" maxlength="12" autocomplete="off" placeholder="—" value="${esc(value??'')}">`:
        '<span>'+esc(value??'Not recorded')+'</span>'
    }).join('')).join('')+'</div>'
}
function temperatureSummary(day){
  const readings=savedReadings(day)
  return '<details class="temp-summary"><summary>Fridge temperatures · '+Object.keys(readings).length+'/8 recorded</summary>'+
    temperatureGrid(readings,false)+btn('reportEmail','Edit readings',day,'link')+'</details>'
}
function readTemperatures(){
  const readings={}
  for(const field of dialog.querySelectorAll('[data-reading]')){
    const value=field.value.trim().replace(',','.')
    const valid=!value||/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value)
    field.setCustomValidity(valid?'':'Enter a number in °C or leave blank.')
    if(value&&valid)readings[field.dataset.reading]=value
  }
  return readings
}
async function saveReport(day,draft){
  const panel=$('#readingPanel')
  const readings=readTemperatures()
  for(const field of panel.querySelectorAll('input'))if(!field.reportValidity())return
  panel.disabled=true
  try{
    if(db.demo){
      const all=JSON.parse(sessionStorage.getItem('demoTemperatures')||'{}')
      all[day]=readings
      sessionStorage.setItem('demoTemperatures',JSON.stringify(all))
    }else if(JSON.stringify(readings)!==JSON.stringify(savedReadings(day))){
      await api('temperatures',JSON.stringify({day,readings}))
    }
    const card=$('#daily')
    if(card?.dataset.day===day)card.innerHTML=reportCard(day)
    if(draft)await api('email',JSON.stringify({sitrep:day}))
    dialog.close()
    notice(draft?'SITREP draft opened in Outlook for review.':'Temperatures saved for '+displayDate(day))
  }finally{panel.disabled=false}
}
function previewReport(day){
  const rows=dailyReports()[day]||[]
  const subject='MSS SITREP - '+displayDate(day)
  const lines=[subject,'','Total visits: '+rows.length,'Follow-up visits: '+followCount(rows)]
  for(const [name,visits] of reportGroups(rows)){
    lines.push('',name+' visits: '+visits.length,name+' follow-up visits: '+followCount(visits))
    if(visits.length)lines.push('Presenting problem | Company | Country')
    visits.forEach((r,i)=>lines.push((i+1)+') '+[r.complaint,r.company,r.country].join(' | ')+(r.follow?' | Follow-up':'')))
  }
  if(!rows.length)lines.push('','No visits recorded.')
  modal('<h2>Review SITREP email</h2><p>To '+managerEmail+'<br>Subject: '+esc(subject)+'</p>'+
    '<fieldset id="readingPanel">'+temperatureGrid(savedReadings(day),true)+
    '<p>Leave unavailable readings blank. They will appear as “Not recorded”.</p><div class="report-body"></div>'+
    '<p>Check presenting problems for identifying details before sharing.</p>'+
    (db.practice?'<p>Practice preview only. No email will be created.</p>':'')+
    '<div class="actions">'+btn('close','Close')+btn('saveReadings','Save readings',day)+
    (db.practice?'':btn('reportDraft','Open Outlook draft',day,'primary'))+'</div></fieldset>')
  const refresh=()=>{
    const readings=readTemperatures()
    const temps=Object.entries(sensors).map(([key,label])=>[label,readings[key+'AM']??'Not recorded',readings[key+'PM']??'Not recorded'].join(' | '))
    $('.report-body').textContent=[...lines,'','Temperatures (°C) | AM | PM',...temps].join('\n')
  }
  $('#readingPanel').oninput=refresh
  refresh()
  dialog.scrollTop=0
}
const fullDate=new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'long',year:'numeric'})
const dashboardDate=iso=>iso?fullDate.format(new Date(iso+'T12:00:00')):''
function updateDashboard(){
  const clock=$('#clock')
  if(!clock)return
  const now=new Date()
  clock.textContent=now.toTimeString().slice(0,8)
  $('#today').textContent=fullDate.format(now)
  checkReportDate()
}
function checkReportDate(){
  const card=$('#daily')
  if(!card||!db||dialog.open||card.dataset.day===today())return
  if($('.ops'))$('.ops').outerHTML=operations()
  card.dataset.day=today()
  card.innerHTML=reportCard(today())
  if(!db.demo)pollRegister()
}
setInterval(updateDashboard,1000)
window.addEventListener('focus',updateDashboard)

function companyNeedsContact(p){
  return p.addedByStaff&&!p.archived&&!p.phone&&!p.email&&!p.contacts?.some(c=>c.phone||c.email)
}
function companyAlerts(){
  if(!canManageCompanies())return ''
  const pending=Object.entries(db.companyProfiles||{}).filter(([,p])=>companyNeedsContact(p))
  if(!pending.length)return ''
  return '<section id="companyAlerts" role="status"><h2>'+pending.length+
    (pending.length===1?' new company needs contact details':' new companies need contact details')+'</h2>'+
    pending.map(([name,p])=>'<article><div><b>'+esc(companyLabel(name))+'</b><br><small>Added by '+esc(p.addedByStaff)+'</small></div>'+
      btn('editCompany','Complete company details',name)+'</article>').join('')+'</section>'
}
function home(){
  page(`<div class="register-title"><h1>Patient register</h1><div class="local-time"><span id="today"></span><time id="clock" aria-label="Local time"></time></div></div>
    <section class="lookup"><div class="search-row"><label><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6"/></svg><input type="search" aria-label="Find a patient" id="search" autocomplete="off" placeholder="Name, company or number" title="Search by name, company, company number, PAT or MSS number"></label>
    ${btn('dayList','Daily register')}${btn('new','＋ New patient','','primary')}</div>
    <p id="count" role="status"></p><div id="results"></div></section>`+
  (!db.lists.country&&operator.role!=='Staff'?'<section><h2>Set up your register</h2><p>Import the original workbook before adding visits, or load only the country and staff lists for testing.</p>'+btn('setup','Choose workbook')+'</section>':'')+
  workTools()+operations()+companyAlerts()+'<div id="mailWarnings">'+mailWarnings()+'</div>'+incompleteNotice()+
  `<section class="daily" id="daily" data-day="${db.demo?today():db.sitrepThrough}">${reportCard(today())}</section>`)
  draftCount().catch(()=>notice('Draft list unavailable'))
  updateDashboard()
  const filter=$('#gapFilter')
  if(filter)filter.oninput=()=>{
    const term=filter.value.trim().toLowerCase()
    let shown=0
    for(const row of document.querySelectorAll('.gap-list article')){
      row.hidden=!row.textContent.toLowerCase().includes(term)
      if(!row.hidden)shown++
    }
    $('.gap-list').scrollTop=0
    $('#noGaps').hidden=shown>0
  }
  $('#search').oninput=results
  $('#search').onchange=()=>{if($('#search').value.trim())noteView('Searched register')}
}
// The workbook's B–D cells form a single MSS number. Read from visits so edits
// and follow-ups appear immediately, even when two rows have the same number.
const dayColumns=[
  ['Date',108],['Patient number',176],['Time in',76],['Time discharged',100],
  ['Name',196],['Country',132],['Company',140],['SLS employee no.',99],
  ['Visit type',96],['Follow-up?',88],['Priority',72],['Description of chief complaint',266],
  ['Differential diagnosis',242],['Treatment, medications & advice prescribed',260],
  ['Radiology exams',210],['Laboratory tests',210],['Consultant',192],['RN / ALS / ILS',182],
  ['Admission',92],['Surgery',82],['Medevac',86],['Additional comments',240],['Documents',222]
]
// Scope links to the visit, since follow-ups reuse the original MSS number.
function dayDocuments(v){
  const files=orderedDocuments(v)
  const labs=files.some(isLab)?dailyLabs(v.pid,v.date):null
  const columns={all:[],lab:[],imaging:[]}
  const seen=new Map()
  for(const f of files){
    const index=(seen.get(f.category)||0)+1
    seen.set(f.category,index)
    let label=isLab(f)?'Laboratory report':f.category
    if(isLab(f)&&labs.files.length>1){
      label+=labs.confirmed?' '+labs.ranks.get(f.id)+' of '+labs.files.length:' (file '+index+', order unconfirmed)'
    }else if(files.filter(item=>item.category===f.category).length>1)label+=' '+index
    const link=btn('dayDocument',label,v.id+':'+f.id,'link day-file')
    columns.all.push(link)
    if(isLab(f))columns.lab.push(link)
    if(f.category==='Radiology report')columns.imaging.push(link)
  }
  return columns
}
function dayRow(v){
  const docs=dayDocuments(v)
  const person=db.patients[v.pid]
  const treatment=[v.treatmentChoices,medicationText(v.medications),v.treatment].filter(Boolean).join('\n')
  const cells=[displayDate(v.date),v.number,v.arrival,v.discharge,person.name,person.country,
    companyLabel(v.company),v.employee,v.kind,v.follow?'Yes':'No',v.priority,v.complaint,
    v.diagnosis,treatment,v.imaging,v.lab,v.consultant,v.nurse,v.admission,v.surgery,v.medevac,v.comments]
  return '<tr>'+cells.map((value,i)=>{
    if(i===4)return '<td class="day-name">'+btn('dayPatient',value,v.id,'link')+'</td>'
    const reports=i===14?docs.imaging:i===15?docs.lab:[]
    return '<td>'+esc(value)+reports.join('')+'</td>'
  }).join('')+'<td class="day-files">'+docs.all.join('')+'</td></tr>'
}
function dayRegister(day=today(),restore=null){
  const visits=db.visits.filter(v=>v.date===day).sort((a,b)=>(a.arrival||'99:99').localeCompare(b.arrival||'99:99'))
  const selectedDate=new Date(day+'T12:00:00Z')
  function offset(delta){
    const d=new Date(selectedDate)
    d.setUTCDate(d.getUTCDate()+delta)
    return d.getUTCFullYear()<1||d.getUTCFullYear()>9999?day:d.toISOString().slice(0,10)
  }
  const people=new Set(visits.map(v=>v.pid)).size
  const count=(n,label)=>n+' '+label+(n===1?'':'s')
  const total=[count(people,'patient'),count(visits.length,'visit'),count(visits.filter(v=>v.follow).length,'follow-up')].join(' · ')
  const latest=db.visits.reduce((last,v)=>v.date>last?v.date:last,'')
  const headings=dayColumns.map(([label],i)=>'<th scope="col"'+(i===4?' class="day-name"':'')+'>'+esc(label)+'</th>').join('')
  const widths=dayColumns.map(([,width],i)=>'<col style="width:'+(i===4?'var(--name-width)':width+'px')+'">').join('')
  const jumps=[['MSS & times',0],['Names',4],['Clinical notes',11],['Tests',14],['Staff',16],['Disposition',18],['Documents',22]]
  page('<div id="dayRegister" data-day="'+esc(day)+'">'+
    '<div class="row"><h1>Daily register</h1><strong>'+total+'</strong></div>'+
    '<div class="day-controls">'+btn('dayList','‹ Previous day',offset(-1))+
    '<label>Register date<input type="date" id="dayDate" min="0001-01-01" max="9999-12-31" value="'+esc(day)+'"></label>'+
    btn('dayList','Next day ›',offset(1))+btn('dayList','Today',today())+'</div>'+
    (visits.length?'<div class="day-jumps" aria-label="Jump to columns">'+jumps.map(([name,col])=>
      '<button type="button" data-column="'+col+'">'+name+'</button>').join('')+'</div>'+
    '<div class="day-scroll" tabindex="0" role="region" aria-label="Visits on '+displayDate(day)+'">'+
    '<table aria-label="Daily patient register"><colgroup>'+widths+'</colgroup><thead><tr>'+headings+
    '</tr></thead><tbody>'+visits.map(dayRow).join('')+'</tbody></table></div>'+
    '<p class="day-hint">Scroll across for more columns. Select a name to open the visit or a document link to view the file.</p>':
    '<section><h2>No visits recorded on '+displayDate(day)+'</h2>'+
    (latest?btn('dayList','View latest visits · '+displayDate(latest),latest,'link'):'')+'</section>')+'</div>','home','day')
  if(!restore?.refresh)noteView('Viewed daily register',displayDate(day))
  const picker=$('#dayDate')
  picker.onchange=()=>{
    if(picker.value&&picker.validity.valid)dayRegister(picker.value)
    else {picker.value=day;picker.dispatchEvent(new Event('input'))}
  }
  const box=$('.day-scroll')
  if(!box)return
  function jump(i){
    // The frozen name cell moves, so use column widths instead of its offset.
    const cells=box.querySelectorAll('th')
    const x=Array.from(cells).slice(0,i).reduce((sum,c)=>sum+c.offsetWidth,0)
    box.scrollLeft=x-(i>4?cells[4].offsetWidth:0)
  }
  if(restore)box.scrollTo(restore.left,restore.top)
  else if(box.clientWidth<680)jump(4)
  for(const button of main.querySelectorAll('[data-column]')){
    button.onclick=()=>jump(Number(button.dataset.column))
  }
}
function openDayVisit(id){
  const visit=db.visits.find(v=>v.id===id)
  if(!visit)return
  historyPage(visit.pid)
  document.getElementById('visit-'+id)?.scrollIntoView({block:'nearest'})
}

function results(){
  const q=$('#search').value.trim().toLowerCase()
  if(!q){
    $('#count').textContent=''
    $('#results').replaceChildren()
    return
  }
  const groups=new Map()
  for(const v of sorted(db.visits)){
    if(!groups.has(v.pid))groups.set(v.pid,[])
    groups.get(v.pid).push(v)
  }
  const rows=[]
  for(const [id,vs] of groups){
    const p=db.patients[id]
    const hit=vs.find(v=>String(v.employee??'').trim().toLowerCase()===q)
      ||vs.find(v=>[v.company,companyLabel(v.company),v.number,v.employee].some(x=>String(x??'').toLowerCase().includes(q)))
    if(!hit&&!matches(q,p))continue
    const v=hit||vs[0]
    rows.push([btn('patient',p.name,id)+'<br>'+tag(p.patientNumber),esc(companyLabel(v.company))+(v.employee?'<br><small>Company no. '+esc(v.employee)+'</small>':''),esc(v.number),esc(dashboardDate(v.date)),vs.length,vs.some(x=>x.review)?tag('Review',true):tag(v.kind)])
  }
  $('#count').textContent=rows.length?rows.length+' patient '+(rows.length===1?'file':'files')+' · Select a name to view all visits':''
  $('#results').innerHTML=rows.length?table(['Name / patient no.','Company','MSS number','Visit date','Visits','Status'],rows):'<p>No matching files.</p>'
}
const docTypes={
  xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xlsb:'application/vnd.ms-excel.sheet.binary.macroEnabled.12',xls:'application/vnd.ms-excel',
  csv:'text/csv',txt:'text/plain',gif:'image/gif',bmp:'image/bmp',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',heic:'image/heic',pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}
const localFiles=new Map()
const filesFor=v=>db.demo?(localFiles.get(v.id)||[]):(v.documents||[])
function nameDemoFiles(pid){
  const counts=new Map()
  const clean=s=>s.trim().replace(/[<>:"/\\|?*\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,'_').slice(0,80).replace(/^[ .]+|[ .]+$/g,'')
  const p=db.patients[pid]
  for(const v of db.visits.filter(x=>x.pid===pid)){
    for(const f of filesFor(v)){
      const kind=f.category.replace(/\b\w/g,c=>c.toUpperCase())
      const stem=(clean(p.name)||p.patientNumber)+' - '+clean(v.number)+' - '+kind
      const key=stem+'.'+f.ext
      const count=(counts.get(key)||0)+1
      counts.set(key,count)
      f.filename=stem+(count>1?' ('+count+')':'')+'.'+f.ext
    }
  }
}
const mailSubject=p=>'Medical Records - '+p.name.trim().replace(/\s+/g,' ')+' - '+displayDate(today())
function emailPicker(){
  const p=db.patients[patient]
  const items=mine(patient).flatMap(v=>filesFor(v).map(f=>({v,f})))
  modal('<h2>Email documents to manager</h2><p>'+esc(p.name)+' · '+esc(p.patientNumber)+'</p>'+
    (db.practice?'<p>Practice preview only. No email will be created.</p>':'<p>Check that the manager is authorised and the mailbox is approved for patient records. Names and MSS numbers appear in attachment filenames.</p>')+
    '<label>Manager email address<input type="email" required id="recipient" autocomplete="off" value="'+managerEmail+'"></label>'+
    '<p>Subject<br><b>'+esc(mailSubject(p))+'</b></p>'+
    '<p>Select documents from this patient’s visits. Maximum 15 MB combined.</p><div class="file-options">'+
    items.map(({v,f})=>`<label><input type="checkbox" name="mailfile" value="${esc(f.id)}"><span>${esc(f.filename)}<br><small>Visit ${esc(displayDate(v.date))} · ${Math.ceil(f.size/1024)} KB</small></span></label>`).join('')+
    '</div><p id="totalSize"></p>'+
    '<div id="romifWarning" hidden><p role="status"><strong>No ROMIF selected.</strong> Select a ROMIF above or acknowledge below to continue.</p>'+
    '<label><input type="checkbox" id="withoutRomif">I acknowledge that these documents will be sent without a ROMIF.</label></div>'+
    '<div class="actions">'+btn('close','Cancel')+btn('draftEmail',db.practice?'Preview email':'Open Outlook draft','','primary')+'</div>')
  const ack=$('#withoutRomif')
  const refresh=()=>{
    const ids=selectedMailIds()
    const missing=ids.length>0&&!includesRomif(ids)
    $('#romifWarning').hidden=!missing
    const size=items.reduce((sum,{f})=>sum+(ids.includes(f.id)?f.size:0),0)
    $('#totalSize').textContent=ids.length+' selected · '+Math.ceil(size/1024)+' KB'+(size>15*1024*1024?' · Exceeds 15 MB':'')
    dialog.querySelector('[data-act=draftEmail]').disabled=!ids.length||size>15*1024*1024||(missing&&!ack.checked)
  }
  dialog.querySelector('.file-options').onchange=()=>{ack.checked=false;refresh()}
  ack.onchange=refresh
  refresh()
}
const selectedMailIds=()=>Array.from(dialog.querySelectorAll('[name=mailfile]:checked'),x=>x.value)
const includesRomif=ids=>mine(patient).flatMap(filesFor).some(f=>f.category==='ROMIF'&&ids.includes(f.id))
async function draftEmail(){
  const input=$('#recipient')
  if(!input.reportValidity())return
  const recipient=input.value.trim()
  const ids=selectedMailIds()
  const acknowledgeNoRomif=$('#withoutRomif').checked
  if(!includesRomif(ids)&&!acknowledgeNoRomif)throw Error('Select a ROMIF or acknowledge its absence.')
  if(!ids.length)throw Error('Select at least one document.')
  if(db.practice){
    const selected=mine(patient).flatMap(filesFor).filter(f=>ids.includes(f.id))
    modal('<h2>Practice email preview</h2><p>To '+esc(recipient)+'</p><b>'+esc(mailSubject(db.patients[patient]))+'</b><p>Please review the attached documents in confidence.</p><ul>'+
      selected.map(f=>'<li>'+esc(f.filename)+'</li>').join('')+'</ul><p>No draft created or email sent.</p>'+btn('close','Close'))
    return
  }
  await api('email',JSON.stringify({pid:patient,recipient,ids,acknowledgeNoRomif}))
  dialog.close()
  notice('Review the Outlook draft. After sending, verify Sent Items and use Record as sent on each attachment.')
}

const uploadKinds={
  romif:'ROMIF',notes:'Examination notes',report:'Medical Report',
  lab:'Laboratory results',imaging:'Radiology report',admission:'Admission',surgery:'Surgery',
  medevac:'Medevac',other:'Other'
}
const fileAccept=Object.keys(docTypes).map(ext=>'.'+ext).concat(Object.values(docTypes)).join(',')
const fileFormats='Word (DOCX), Excel (XLSX, XLS, XLSB), CSV, TXT, PDF, JPEG, PNG, GIF, BMP, WebP or HEIC'
const fileExt=file=>file.name.split('.').pop().toLowerCase()
function checkFiles(files,existing=[]){
  if(files.some(f=>!f.size||f.size>15*1024*1024||!Object.hasOwn(docTypes,fileExt(f))))return 'Choose '+fileFormats+' up to 15 MB each.'
  if([...existing,...files].reduce((n,f)=>n+f.size,0)>60*1024*1024)return 'Choose up to 60 MB per save.'
}
function fileBatch(visit,items){
  const files=items.map(({file,category})=>({category,size:file.size,ext:fileExt(file)}))
  return new Blob([JSON.stringify({visit,files})+'\n',...items.map(x=>x.file)])
}
function fileSlot(key,visit){
  const category=uploadKinds[key]
  const saved=visit?filesFor(visit).filter(f=>f.category===category||(key==='notes'&&['Treatment','Follow-up'].includes(f.category))||(key==='report'&&f.category==='Doctor report')):[]
  return `<div class="file-slot" data-kind="${key}">
    ${btn('chooseFiles','＋ Upload '+(key==='romif'?category:category.toLowerCase()),key,'link')}
    <input type="file" multiple hidden accept="${fileAccept}" aria-label="${category} files">
    ${saved.map(f=>btn('viewDoc',f.filename,f.id,'link saved-file')).join('')}
    <div class="pending-files" aria-live="polite"></div>
  </div>`
}
function refreshFiles(){
  const staged=$('form').staged
  for(const slot of main.querySelectorAll('.file-slot')){
    slot.querySelector('.pending-files').innerHTML=staged.filter(x=>x.key===slot.dataset.kind).map(x=>
      '<div>'+btn('reviewFile',x.file.name,x.uid,'link')+btn('unstage','Remove',x.uid,'link')+'</div>').join('')
  }
  $('#fileCount').textContent=staged.length?staged.length+' file(s) ready · Save visit to attach':''
}
function initFiles(staged){
  $('form').staged=staged
  for(const input of main.querySelectorAll('.file-slot input')){
    input.onchange=e=>{
      e.stopPropagation()
      const files=Array.from(input.files)
      input.value=''
      const key=input.closest('.file-slot').dataset.kind
      const error=checkFiles(files,staged.map(x=>x.file))
      if(error)return notice(error)
      if(files.length)reviewFiles(files.map(file=>({file,key,uid:crypto.randomUUID()}))).catch(fail)
    }
  }
  refreshFiles()
}
function demoFile(id,file,category){
  const ext=file.name.split('.').pop().toLowerCase()
  if(!Object.hasOwn(docTypes,ext))throw Error('Unsupported file type.')
  const list=localFiles.get(id)||[]
  list.push({file,ext,category,size:file.size,id:crypto.randomUUID(),created:today()+'T'+new Date().toTimeString().slice(0,5)})
  localFiles.set(id,list)
}
async function saveWithFiles(data){
  const {staged,...visit}=data
  if(staged.length&&!db.demo){
    await api('save-files',fileBatch(visit,staged.map(({file,key})=>({file,category:uploadKinds[key]}))))
  }else{
    await api('save',JSON.stringify(visit))
    if(db.demo){
      const id=visit.id||db.visits.at(-1).id
      for(const {file,key} of staged)demoFile(id,file,uploadKinds[key])
    }
  }
}

function documentList(v){
  const files=orderedDocuments(v)
  return '<div class="documents"><div class="actions"><b>Documents ('+files.length+')</b>'+btn('generate','Generate document',v.id)+btn('upload','＋ Add document',v.id)+btn('labUpload','＋ Lab results',v.id)+btn('imagingUpload','＋ Radiology report',v.id)+'</div>'+
    files.map(f=>labPosition(v,f)+'<div class="actions">'+btn('viewDoc',f.filename,f.id,'link')+'<small>'+esc(displayStamp(f.created))+' · '+Math.ceil(f.size/1024)+' KB</small>'+btn('removeDocument','Remove',f.id,'remove-file-button')+'</div>'+docHistory(v,f)+examButton(f)+labSummary(f)).join('')+'</div>'
}
function removeDocument(id){
  const visit=mine(patient).find(v=>filesFor(v).some(f=>f.id===id))
  if(!visit)throw Error('Document unavailable. Reopen the patient record.')
  const file=filesFor(visit).find(f=>f.id===id)
  const owner=db.patients[visit.pid]
  const target=[owner.patientNumber,visit.number,displayDate(visit.date)].join(' · ')
  modal('<h2>Remove document?</h2><p><strong>'+esc(owner.name)+'</strong><br>'+esc(target)+'</p>'+
    '<p class="remove-file"><strong>'+esc(file.filename)+'</strong><br>'+esc(file.category)+' · Uploaded '+esc(displayStamp(file.created))+'</p>'+
    (file.examReview?'<p><strong>Verified fields remain in the visit. Check and correct them separately if this was the wrong document.</strong></p>':'')+
    (file.labs?'<p><strong>This also removes the reviewed results linked to this report from the visit.</strong></p>':'')+
    '<p>Keep the original if you need to upload it to another visit. Previously sent emails and downloaded files are unaffected.</p>'+
    '<label>Reason for removal (required)<textarea id="removeReason" maxlength="500" required placeholder="Example: Attached to the wrong visit"></textarea></label>'+
    '<small>Managers and administrators can review this reason in the audit. Avoid including another patient’s details.</small>'+
    '<div class="actions">'+btn('close','Cancel')+'<button type="button" class="remove-file-button" id="confirmRemoval" disabled>Remove document</button></div>')
  const reason=$('#removeReason'),confirm=$('#confirmRemoval')
  reason.oninput=()=>{confirm.disabled=!/[\p{L}\p{N}]/u.test(reason.value)}
  confirm.onclick=async()=>{
    confirm.disabled=true
    const cancel=dialog.querySelector('[data-act=close]')
    const prevent=e=>e.preventDefault()
    dialog.addEventListener('cancel',prevent)
    cancel.disabled=reason.disabled=true
    try{
      const editReason=checkReason(reason.value)
      if(db.demo){
        const changes=[{field:'Document',context:file.category,before:file.filename,after:'Removed from visit'}]
        if(file.labs)changes.push({field:'Reviewed lab results',before:file.labs.rows.length+' rows',after:'Removed with document'})
        noteView('Removed document',target,editReason,changes.map(c=>c.field).join(', '),changes)
        localFiles.set(visit.id,filesFor(visit).filter(f=>f.id!==id))
        for(const [key,ids] of demoOrders){
          if(!ids.includes(id))continue
          const remaining=ids.filter(x=>x!==id)
          if(remaining.length>1)demoOrders.set(key,remaining)
          else demoOrders.delete(key)
        }
      }else{
        await api('remove-document',JSON.stringify({pid:visit.pid,visit:visit.id,document:id,editReason}))
      }
      if(!confirm.isConnected||!dialog.open)return
      historyPage(visit.pid)
      document.getElementById('visit-'+visit.id)?.querySelector('.documents')?.scrollIntoView({block:'center'})
      notice('Document removed from this visit. Removal recorded in the audit.')
    }catch(error){
      cancel.disabled=reason.disabled=confirm.disabled=false
      fail(error)
    }finally{dialog.removeEventListener('cancel',prevent)}
  }
}

// Confirm each original file against the current destination before saving it.
function uploadTarget(visit){
  const person=db.patients[patient]
  const fields=visit?null:$('form').elements
  const name=visit?person.name:[fields.firstName.value,fields.lastName.value].map(x=>x.trim()).filter(Boolean).join(' ')
  const date=visit?visit.date:fields.date.value
  const dob=visit?person.dob:fields.dob.value
  const company=visit?visit.company:fields.company.value
  const employee=visit?visit.employee:fields.employee.value
  const number=visit?visit.number:$('#number').textContent
  const key=JSON.stringify([patient,visit?.id||edit,parent,name,date,dob,company,employee,number])
  const context=[name,person?.patientNumber||'New patient',dob&&'DOB '+displayDate(dob),company,employee,displayDate(date),number].filter(Boolean)
  return {name,date,key,context}
}
function reviewFiles(items,done){
  const form=$('form'),target=uploadTarget()
  if(!target.name||!target.date){
    notice('Enter the patient name and visit date before adding documents.')
    return
  }
  function next(index){
    if(index===items.length){
      dialog.close()
      return done?.()
    }
    const item=items[index]
    const count=items.length>1?' · '+(index+1)+' of '+items.length:''
    const label=done&&index===items.length-1?'Confirm and save visit':'Confirm document'
    return previewUpload(item.file,uploadKinds[item.key]+count,target,label,()=>{
      if(!form.isConnected||uploadTarget().key!==target.key)throw Error('Patient details changed. Review the document again.')
      item.confirmedFor=target.key
      if(!form.staged.includes(item))form.staged.push(item)
      refreshFiles()
      return next(index+1)
    },index+1<items.length)
  }
  return next(0)
}
async function previewUpload(file,category,target,label,confirmFile,more=false){
  const ext=file.name.split('.').pop().toLowerCase()
  if(!Object.hasOwn(docTypes,ext)||!file.size||file.size>15*1024*1024)throw Error('Choose a supported document up to 15 MB.')
  releaseDoc()
  docUrl=URL.createObjectURL(new Blob([file],{type:docTypes[ext]}))
  const previewUrl=docUrl
  const duplicate=await duplicateUpload(file)
  if(!db||docUrl!==previewUrl)return
  modal('<div class="doc-view upload-check"><div><h2>Check document</h2><strong>'+esc(target.context.join(' · '))+'</strong>'+
    '<small>'+esc(category)+' · '+esc(file.name)+'</small>'+(duplicate?tag('Identical file · '+duplicate.number+' · '+displayDate(duplicate.date),true):'')+'</div>'+viewerTools()+
    '<div class="doc-footer"><span>Check that this file belongs to this patient and visit.</span>'+
    '<div class="actions"><button id="cancelUpload">'+(more?'Cancel remaining':'Cancel')+'</button><button id="confirmUpload" class="primary" disabled>'+label+'</button></div></div></div>')
  dialog.scrollTop=0
  const button=$('#confirmUpload'),cancel=$('#cancelUpload')
  cancel.onclick=()=>{releaseDoc();dialog.close()}
  button.onclick=async()=>{
    button.disabled=cancel.disabled=true
    const prevent=e=>e.preventDefault()
    dialog.addEventListener('cancel',prevent)
    try{
      releaseDoc()
      await confirmFile()
    }catch(err){
      cancel.disabled=false
      fail(err)
    }finally{dialog.removeEventListener('cancel',prevent)}
  }
  await documentViewer(file,ext,target.context[1],true)
}

function uploadDialog(id,category='Examination notes'){
  const v=mine(patient).find(x=>x.id===id)
  modal('<h2>Add document</h2><p>'+esc(db.patients[patient].name)+' · '+esc(db.patients[patient].patientNumber)+' · '+esc(v.number)+' · '+esc(displayDate(v.date))+'</p>'+
    (db.demo?'<p>Use fictional files only. Files stay in this tab and disappear on refresh or reset.</p>':'')+
    field('category',category,Object.values(uploadKinds),'select',true,'Document type')+
    '<p><label>Choose one or more files for this document type<input id="attachment" type="file" multiple accept="'+fileAccept+'"></label></p>'+
    '<p id="labHint" hidden>Saving a lab report opens automatic extraction and review for JPEG, PNG, WebP, BMP, HEIC or PDF (up to 4 pages).</p>'+
    '<div class="actions">'+btn('close','Cancel')+'</div>')
  const type=dialog.querySelector('select[name=category]')
  const showLabHint=()=>{ $('#labHint').hidden=type.value!==uploadKinds.lab }
  type.addEventListener('change',showLabHint)
  showLabHint()
  $('#attachment').onchange=e=>{
    const files=Array.from(e.target.files),category=type.value
    e.target.value=''
    if(!files.length)return
    const error=checkFiles(files)
    if(error||!category)return fail(Error(error||'Choose the document type first.'))
    const target=uploadTarget(v)
    function next(i){
      const last=i===files.length-1
      const count=files.length===1?'':' · '+(i+1)+' of '+files.length
      const label=last?(files.length===1?'Confirm and save':'Confirm and save all'):'Confirm and continue'
      return previewUpload(files[i],category+count,target,label,()=>{
        if(last)return attach(id,files,category)
        return next(i+1)
      })
    }
    next(0).catch(fail)
  }
}
async function attach(id,files,category){
  if(db.demo){
    for(const file of files)demoFile(id,file,category)
  }else{
    await api('attach',fileBatch({id},files.map(file=>({file,category}))))
  }
  historyPage(patient)
  document.getElementById('visit-'+id)?.scrollIntoView()
  if(!reviewUploads(id,files.length))notice(db.demo?'Attached temporarily in this tab':files.length===1?'Document saved':'Documents saved')
}
let docUrl,disposeViewer
function releaseDoc(){
  disposeViewer?.()
  disposeViewer=null
  if(docUrl){URL.revokeObjectURL(docUrl);docUrl=null}
}
// An upload can reopen the same dialog for review before the previous close event arrives.
dialog.addEventListener('close',()=>{
  if(dialog.open)return
  releaseDoc()
  if(dialog.querySelector('.upload-check'))dialog.replaceChildren()
})
async function viewDoc(id,visitId=''){
  const day=visitId?$('#dayRegister'):null
  const visit=visitId?db.visits.find(v=>v.id===visitId&&v.date===day?.dataset.day):
    mine(patient).find(v=>filesFor(v).some(f=>f.id===id))
  const f=visit&&filesFor(visit).find(file=>file.id===id)
  if(!f)throw Error('This document is no longer available. Reopen the register and try again.')
  const owner=db.patients[visit.pid]
  const session=token
  if(db.demo)nameDemoFiles(visit.pid)
  let data=f.file
  if(!data){
    const response=await staffFetch('/document',{method:'POST',headers:{'X-Session':token},body:id})
    if(!response.ok)throw Error('Could not open document.')
    data=await response.blob()
  }
  if(!db||token!==session||(day&&!day.isConnected))return
  if(db.demo)noteView('Opened '+f.category,owner.patientNumber+' · '+visit.number)
  releaseDoc()
  docUrl=URL.createObjectURL(new Blob([data],{type:docTypes[f.ext]}))
  const context=[owner.name,visit.number,displayDate(visit.date)]
  if(day&&isLab(f)){
    const {files,ranks,confirmed}=dailyLabs(visit.pid,visit.date)
    if(files.length>1)context.push(confirmed?'Report '+ranks.get(id)+' of '+files.length:'Order unconfirmed')
  }
  modal('<div class="doc-view"><div class="row"><div><h2>'+esc(f.category)+'</h2><small>'+esc(context.join(' · '))+'</small></div>'+btn('close','Close')+'</div>'+viewerTools()+
    '<div class="doc-footer"><a download="'+esc(f.filename)+'" href="'+docUrl+'">Download file</a><small>Keep printed and downloaded copies secure.</small></div></div>')
  dialog.scrollTop=0
  dialog.querySelector('a[download]').onclick=()=>noteView('Downloaded document',owner.patientNumber)
  await documentViewer(data,f.ext,owner.patientNumber)
}

function viewerTools(){
  return (
    '<div class="doc-tools" role="group" aria-label="Document controls">'+
    '<button id="zoomOut" aria-label="Zoom out">−</button><output id="zoomValue"></output><button id="zoomIn" aria-label="Zoom in">+</button>'+
    '<button id="fitDoc">Fit</button><button id="turnLeft" title="Rotate left" aria-label="Rotate left">↶</button><button id="turnRight" title="Rotate right" aria-label="Rotate right">↷</button>'+
    '<button id="printDoc" class="primary">Print</button></div>'+
    '<div class="doc-tools" id="docPages" hidden><button id="prevDoc">Previous</button><output id="pageValue"></output><button id="nextDoc">Next</button><button id="printPage">Print page</button></div>'+
    '<div class="doc-window" tabindex="0" aria-label="Scrollable document"><div class="doc-sheet"></div></div><p id="docStatus" role="status">Opening document…</p>')
}

const sheetTypes=['xlsx','xlsb','xls','csv']
function plainText(bytes){
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)
  if(!text.trim()||/[\x00-\x08\x0b\x0e-\x1f]/.test(text))throw Error('Invalid text')
  return text
}

// Render only formatted strings to canvas. Never load links or evaluate formulas.
async function spreadsheetPages(bytes,ext){
  const reader=await import('/ocr/xlsx.mjs')
  const csv=ext==='csv'
  if(!csv){
    const signature=ext==='xls'?[208,207,17,224,161,177,26,225]:[80,75,3,4]
    if(!signature.every((b,i)=>bytes[i]===b))throw Error('Invalid workbook')
    if(ext!=='xls'){
      const {unzipSync}=await import('/ocr/browser.js')
      let size=0,workbook=false
      unzipSync(bytes,{filter:entry=>{
        size+=entry.originalSize
        if(size>64000000||/vbaproject\.bin$|\/macrosheets\//i.test(entry.name))throw Error('Unsupported workbook')
        if(entry.name==='xl/workbook.'+(ext==='xlsb'?'bin':'xml'))workbook=true
        return false
      }})
      if(!workbook)throw Error('Missing workbook')
    }
  }
  const book=reader.read(csv?plainText(bytes):bytes,{type:csv?'string':'array',raw:csv,bookVBA:true,cellHTML:false,cellFormula:true})
  if(book.vbaraw)throw Error('Macros')
  const pages=[],sheets=[]
  for(const [index,name] of book.SheetNames.entries()){
    const source=book.Sheets[name]
    if(!source||source['!type']==='macro')throw Error('Unsupported sheet')
    const tiles=new Map()
    for(const ref of Object.keys(source)){
      if(!/^[A-Z]+[0-9]+$/.test(ref))continue
      const cell=source[ref]
      const text=String(cell.w??cell.v??(cell.f?'='+cell.f:''))
      if(!text)continue
      const {r,c}=reader.utils.decode_cell(ref)
      const row=r-r%22,col=c-c%6,key=row+':'+col
      if(!tiles.has(key))tiles.set(key,{row,col,cells:new Map()})
      tiles.get(key).cells.set(ref,text)
    }
    const label=name+(book.Workbook?.Sheets?.[index]?.Hidden?' (hidden)':'')
    sheets.push({label,page:pages.length+1})
    if(!tiles.size)tiles.set('empty',{row:0,col:0,cells:new Map()})
    for(const tile of [...tiles.values()].sort((a,b)=>a.row-b.row||a.col-b.col)){
      pages.push({...tile,label})
    }
  }
  if(!pages.length)throw Error('Empty workbook')
  return {numPages:pages.length,sheets,render:n=>{
    const {row,col,cells,label}=pages[n-1]
    const positions=Array.from(cells.keys(),key=>reader.utils.decode_cell(key))
    const columns=Math.max(2,...positions.map(p=>p.c-col+1))
    const rows=Math.max(1,...positions.map(p=>p.r-row+1))
    const canvas=document.createElement('canvas')
    canvas.width=148+columns*252;canvas.height=156+rows*47
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.fillStyle='#15364b';ctx.font='bold 30px sans-serif'
    ctx.fillText(label,32,49,canvas.width-64)
    ctx.fillStyle='#006e63';ctx.fillRect(24,78,canvas.width-48,46)
    ctx.font='bold 22px sans-serif';ctx.fillStyle='white'
    for(let i=0;i<columns;i++)ctx.fillText(reader.utils.encode_col(col+i),128+i*252,109)
    ctx.font='21px sans-serif'
    for(let j=0;j<rows;j++){
      const y=124+j*47
      ctx.fillStyle=j%2?'#f0f5f7':'white';ctx.fillRect(24,y,canvas.width-48,47)
      ctx.fillStyle='#426277';ctx.fillText(String(row+j+1),32,y+31,78)
      for(let i=0;i<columns;i++){
        const x=116+i*252
        ctx.strokeStyle='#d5e0e5';ctx.strokeRect(x,y,252,47)
        const text=cells.get(reader.utils.encode_cell({r:row+j,c:col+i}))||''
        ctx.fillStyle='#102e40'
        ctx.fillText(text.length>32?text.slice(0,31)+'…':text,x+10,y+31,232)
      }
    }
    return canvas
  }}
}

// Render locally. Do not mount Word markup or request external relationships.
async function documentPages(data,ext){
  const bytes=new Uint8Array(await data.arrayBuffer())
  if(sheetTypes.includes(ext))return spreadsheetPages(bytes,ext)
  if(ext==='heic'){
    const factory=(await import('/ocr/libheif-bundle.mjs')).default
    const lib=await factory()
    const images=new lib.HeifDecoder().decode(bytes)
    if(!images.length)throw Error('No photos')
    return {
      numPages:images.length,
      destroy:()=>images.forEach(image=>image.free()),
      render:async n=>{
        const image=images[n-1],w=image.get_width(),h=image.get_height()
        if(w*h>50000000)throw Error('Large image')
        const canvas=document.createElement('canvas')
        canvas.width=w;canvas.height=h
        const ctx=canvas.getContext('2d')
        const pixels=await new Promise(resolve=>image.display(ctx.createImageData(w,h),resolve))
        ctx.putImageData(pixels,0,0)
        return canvas
      }
    }
  }
  let parts={}
  const pages=[],lines=[]
  if(ext==='txt'){
    for(const line of plainText(bytes).split(/\r?\n/)){
      if(lines.length>10000)throw Error('Large document')
      lines.push(...(line.match(/.{1,66}/gu)||['']))
    }
  }else{
    const {unzipSync}=await import('/ocr/browser.js')
    let total=0
    parts=unzipSync(bytes,{filter:entry=>{
      if(!/^word\/(document|header\d+|footer\d+)\.xml$|^word\/media\/[^/]+$/i.test(entry.name))return false
      total+=entry.originalSize
      if(total>32000000||entry.originalSize>16000000)throw Error('Large document')
      return true
    }})
    if(!parts['word/document.xml'])throw Error('Missing document')
  }
  const canvas=document.createElement('canvas')
  const ctx=canvas.getContext('2d')
  ctx.font='25px sans-serif'
  for(const key of Object.keys(parts).filter(k=>k.endsWith('.xml')).sort()){
    const xml=new DOMParser().parseFromString(new TextDecoder().decode(parts[key]),'application/xml')
    if(xml.querySelector('parsererror'))throw Error('Invalid document')
    for(const p of xml.getElementsByTagNameNS('*','p')){
      const text=Array.from(p.getElementsByTagNameNS('*','t'),t=>t.textContent).join('').trim()
      if(!text)continue
      let line=''
      for(const token of text.match(/\S{1,55}\s*/gu)||[]){
        if(line&&ctx.measureText(line+token).width>1010){lines.push(line);line=''}
        line+=token
      }
      lines.push(line)
      if(lines.length>10000)throw Error('Large document')
    }
  }
  for(let i=0;i<lines.length;i+=40)pages.push(lines.slice(i,i+40))
  for(const key of Object.keys(parts))if(/^word\/media\/.+\.(png|jpe?g|webp|gif|bmp)$/i.test(key))pages.push(new Blob([parts[key]]))
  if(!pages.length)throw Error('No preview')
  return {numPages:pages.length,render:async n=>{
    const page=pages[n-1],output=document.createElement('canvas')
    if(page instanceof Blob){
      const image=await createImageBitmap(page)
      output.width=image.width;output.height=image.height
      output.getContext('2d').drawImage(image,0,0)
      image.close()
    }else{
      output.width=1160;output.height=1600
      const pen=output.getContext('2d')
      pen.fillStyle='white';pen.fillRect(0,0,1160,1600)
      pen.fillStyle='#15364b';pen.font=ctx.font
      page.forEach((text,i)=>pen.fillText(text,70,85+i*36,1020))
    }
    return output
  }}
}

async function documentViewer(data,ext,patientNumber,checking=false){
  const isPdf=ext==='pdf'
  const confirm=$('#confirmUpload')
  let pages,failed=false
  if(sheetTypes.includes(ext)){
    $('.doc-view').classList.add('sheet-preview')
    $('.doc-view h2').insertAdjacentHTML('afterend','<small>Check every sheet for other patients. Long cells may be shortened. Formulas are not recalculated.</small>')
  }
  if(ext==='docx')$('.doc-view h2').insertAdjacentHTML('afterend','<small>Word preview · Plain text and common images only. Check the original for layout and other content.</small>')
  const panel=$('.doc-view'),box=$('.doc-window'),sheet=$('.doc-sheet'),status=$('#docStatus')
  const active=()=>panel.isConnected&&dialog.open&&docUrl===url
  const url=docUrl
  const controls=panel.querySelectorAll('.doc-tools button')
  const levels=[.25,.5,.75,1,1.25,1.5,2,3,4,6,8]
  let task,pdf,source,page=1,angle=0,level=3,busy=true
  const printRoot=document.createElement('div')
  printRoot.className='doc-print'
  const clearPrint=()=>printRoot.remove()
  const observer=new ResizeObserver(()=>layout())
  disposeViewer=()=>{
    observer.disconnect()
    window.removeEventListener('afterprint',clearPrint)
    window.removeEventListener('keydown',shortcut)
    clearPrint()
    pages?.destroy?.()
    task?.destroy()
    sheet.replaceChildren()
  }
  function enable(ready){
    busy=!ready
    if(confirm)confirm.disabled=busy||failed
    controls.forEach(b=>b.disabled=busy)
    if(panel.querySelector('#docSheet'))panel.querySelector('#docSheet').disabled=busy
    $('#prevDoc').disabled=busy||page===1
    $('#nextDoc').disabled=busy||page===(pdf||pages)?.numPages
    $('#zoomOut').disabled=busy||level===0
    $('#zoomIn').disabled=busy||level===levels.length-1
  }
  function layout(reset=false){
    if(!source||!active())return
    const x=(box.scrollLeft+box.clientWidth/2)/box.scrollWidth
    const y=(box.scrollTop+box.clientHeight/2)/box.scrollHeight
    const w=source.naturalWidth||source.width,h=source.naturalHeight||source.height
    const [rw,rh]=angle%180?[h,w]:[w,h]
    const scale=Math.min(box.clientWidth/rw,box.clientHeight/rh)*levels[level]
    sheet.style.width=rw*scale+'px'
    sheet.style.height=rh*scale+'px'
    source.style.width=w*scale+'px'
    source.style.height=h*scale+'px'
    source.style.transform='translate(-50%, -50%) rotate('+angle+'deg)'
    box.scrollLeft=reset?0:x*box.scrollWidth-box.clientWidth/2
    box.scrollTop=reset?0:y*box.scrollHeight-box.clientHeight/2
    $('#zoomValue').textContent=Math.round(levels[level]*100)+'%'
    enable(!busy)
  }
  async function renderPage(n,size,rotation=0){
    const p=await pdf.getPage(n)
    const original=p.getViewport({scale:1})
    const viewport=p.getViewport({scale:size/Math.max(original.width,original.height),rotation:(p.rotate+rotation)%360})
    const canvas=document.createElement('canvas')
    canvas.width=Math.ceil(viewport.width)
    canvas.height=Math.ceil(viewport.height)
    canvas.setAttribute('aria-label','Document page '+n)
    try{
      await p.render({canvasContext:canvas.getContext('2d'),viewport}).promise
      return canvas
    }finally{p.cleanup()}
  }
  async function show(n){
    enable(false)
    status.textContent='Opening document…'
    try{
      let next
      if(pdf)next=await renderPage(n,2600)
      else if(pages)next=await pages.render(n)
      else{
        next=new Image()
        next.alt='Patient document'
        next.src=url
        await next.decode()
      }
      if(!active())return
      page=n
      if($('#docSheet'))$('#docSheet').value=pages.sheets.findLast(item=>item.page<=n).page
      source=next
      sheet.replaceChildren(source)
      if(pdf||pages)$('#pageValue').textContent=page+' / '+(pdf||pages).numPages
      failed=false
      status.textContent=''
      enable(true)
      layout(true)
    }catch{
      if(!active())return
      failed=true
      status.textContent=checking?'Cannot preview this page. Cancel and choose a readable file.':'Unable to preview this page. Download the original to open it in a compatible viewer.'
      if(source)enable(true)
    }
  }
  // Print complete rotated pages independently of the visible crop and register UI.
  async function print(all){
    if(busy||!active())return
    enable(false)
    printRoot.replaceChildren()
    try{
      const count=all&&pdf?pdf.numPages:1
      if(count>30)throw Error('large')
      const size=Math.min(2600,Math.floor(Math.sqrt(40000000/count)))
      for(let i=1;i<=count;i++){
        status.textContent='Preparing page '+i+' of '+count+'…'
        let canvas
        if(pdf)canvas=await renderPage(all?i:page,size,angle)
        else{
          const w=source.naturalWidth||source.width,h=source.naturalHeight||source.height
          const scale=Math.min(1,4000/Math.max(w,h))
          canvas=document.createElement('canvas')
          canvas.width=Math.ceil((angle%180?h:w)*scale)
          canvas.height=Math.ceil((angle%180?w:h)*scale)
          const ctx=canvas.getContext('2d')
          ctx.translate(canvas.width/2,canvas.height/2)
          ctx.rotate(angle*Math.PI/180)
          ctx.drawImage(source,-w*scale/2,-h*scale/2,w*scale,h*scale)
        }
        if(!active())return
        printRoot.append(canvas)
      }
      document.body.append(printRoot)
      status.textContent=''
      noteView('Requested document print',patientNumber)
      window.print()
    }catch(err){
      if(active())status.textContent=err.message==='large'?'For PDFs over 30 pages, use Print page or download the original to print all pages.':'Unable to print. Download the original and print from a compatible viewer.'
    }finally{
      if(active())enable(true)
    }
  }
  function shortcut(e){
    if(active()&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='p'){
      e.preventDefault()
      print(true)
    }
  }
  window.addEventListener('keydown',shortcut)
  window.addEventListener('afterprint',clearPrint)
  $('#printDoc').onclick=()=>print(true)
  $('#printPage').onclick=()=>print(false)
  $('#prevDoc').onclick=()=>show(page-1)
  $('#nextDoc').onclick=()=>show(page+1)
  $('#zoomIn').onclick=()=>{level++;layout()}
  $('#zoomOut').onclick=()=>{level--;layout()}
  $('#fitDoc').onclick=()=>{level=3;layout(true)}
  $('#turnLeft').onclick=()=>{angle=(angle+270)%360;layout(true)}
  $('#turnRight').onclick=()=>{angle=(angle+90)%360;layout(true)}
  // Touch screens use native scrolling. Mouse users can also drag the sheet.
  sheet.onpointerdown=e=>{
    if(e.pointerType!=='mouse'||e.button!==0)return
    e.preventDefault()
    sheet.setPointerCapture(e.pointerId)
    const x=box.scrollLeft+e.clientX,y=box.scrollTop+e.clientY
    sheet.onpointermove=move=>{
      if(move.pointerId===e.pointerId)box.scrollTo(x-move.clientX,y-move.clientY)
    }
  }
  sheet.onlostpointercapture=()=>{sheet.onpointermove=null}
  observer.observe(box)
  enable(false)
  if(isPdf){
    try{
      const reader=await import('/ocr/pdf.min.mjs')
      reader.GlobalWorkerOptions.workerSrc='/ocr/pdf.worker.min.mjs'
      const bytes=new Uint8Array(await data.arrayBuffer())
      if(!active())return
      task=reader.getDocument({data:bytes,isEvalSupported:false,useWasm:false})
      pdf=await task.promise
      if(!active())return
      $('#docPages').hidden=pdf.numPages===1
      if(pdf.numPages>1)$('#printDoc').textContent='Print all'
    }catch{
      if(active())status.textContent=checking?'Cannot preview this PDF. Choose an unlocked, readable PDF.':'Unable to preview this PDF. Download it to open and print in a compatible viewer.'
      return
    }
  }
  if(sheetTypes.includes(ext)||['docx','heic','txt'].includes(ext)){
    try{
      pages=await documentPages(data,ext)
      if(!active()){pages.destroy?.();return}
      $('#docPages').hidden=pages.numPages===1
      if(pages.sheets?.length>1){
        const select=document.createElement('select')
        select.id='docSheet'
        select.setAttribute('aria-label','Worksheet')
        for(const item of pages.sheets)select.add(new Option(item.label,item.page))
        select.onchange=()=>show(Number(select.value))
        $('#docPages').prepend(select)
      }
      $('#printDoc').textContent='Print page'
      $('#printPage').hidden=true
    }catch{
      if(active())status.textContent=checking?'Cannot preview this file. Cancel and select a PDF or photo.':'Download the original to view in a compatible app.'
      return
    }
  }
  await show(1)
}

function ageToday(dob,asOf=today()){
  if(!dob||dob>asOf)return ''
  return String(Number(asOf.slice(0,4))-Number(dob.slice(0,4))-(asOf.slice(5)<dob.slice(5)?1:0))
}
function estimatedAge(p,asOf=today()){
  if(!p||p.dob||!p.ageRecordedOn||!p.reportedAge)return ''
  const years=ageToday(p.ageRecordedOn,asOf)
  return years===''?'':String(Number(p.reportedAge)+Number(years))
}
function ageSummary(p){
  const estimate=estimatedAge(p)
  return estimate===''?'':'Estimated age '+estimate+' ('+p.reportedAge+' recorded on '+displayDate(p.ageRecordedOn)+')'
}
function demographics(p){
  return [p.dob?'Born '+displayDate(p.dob):'',p.dob?'Age '+ageToday(p.dob):ageSummary(p),p.gender,p.country,p.email&&'Email: '+p.email,p.phone&&'Phone: '+p.phone].filter(Boolean).map(esc).join(' · ')
}
const syncing=new Set()
function calendarLabel(v){
  if(db.practice)return 'Practice only · Outlook off'
  if(syncing.has(v.id))return 'Updating Outlook…'
  if(v.calendarPending)return 'Outlook pending · Check classic Outlook'
  return v.calendarSaved?'Saved to Outlook':''
}
let calendarMonth='',selectedDay=''
function isScheduled(v){
  return !!v.followDate&&!v.attendedVisit&&!v.missed
}
function appointmentActions(v){
  if(v.pastMiss)return tag('Did not attend',true)+' <small>Rescheduled</small>'
  if(v.attendedVisit){
    const actual=db.visits.find(x=>x.id===v.attendedVisit)
    return tag('Attended')+(actual?' '+btn('calVisit','View follow-up · '+displayDate(actual.date),actual.id,'link'):'')
  }
  return (v.missed?tag('Did not attend',true):tag('Scheduled'))+
    '<div class="actions">'+(v.missed?btn('reopenBooking','Reopen',v.id):
      btn('calFollow','Record follow-up',v.id,'primary')+(v.followDate<=today()?btn('missBooking','Did not attend',v.id):''))+
      btn('moveBooking','Reschedule',v.id)+(v.missed?'':btn('calEdit','Edit schedule',v.id,'link'))+'</div>'
}
function appointmentDialog(id,op){
  const v=db.visits.find(x=>x.id===id)
  const title={move:'Reschedule follow-up',miss:'Did not attend',reopen:'Reopen follow-up'}[op]
  modal('<h2>'+title+'</h2><p><strong>'+esc(db.patients[v.pid].name)+'</strong> · '+esc(v.number)+'<br>Scheduled for '+displayDate(v.followDate)+'</p>'+
    (op==='move'?'<label>New follow-up date<input type="date" id="newFollowDate" required min="'+esc(v.date>today()?v.date:today())+'"></label>'+
      (v.missed?'<p>The missed appointment will remain on the original date.</p>':''):
      '<p>'+(op==='miss'?'Confirm the patient did not attend. This will not create a visit.':'Return this appointment to Scheduled so you can record the visit.')+'</p>')+
    reasonInput('bookingReason')+'<div class="actions">'+btn('close','Cancel')+'<button type="button" class="primary" id="confirmBooking">Save change</button></div>')
  dateControls(dialog)
  $('#bookingReason').placeholder=op==='move'?'Why is the date changing?':'Reason for this change'
  $('#confirmBooking').onclick=async e=>{
    const button=e.currentTarget
    button.disabled=true
    try{
      const date=$('#newFollowDate')?.value
      if(op==='move'&&(!date||date===v.followDate||date<today()||date<v.date||v.missedDates?.includes(date)))
        throw Error('Choose a different available date from today onwards, on or after the visit.')
      const data={op,id,date,editReason:readReason('bookingReason')}
      await api('appointment',JSON.stringify(data))
      plannedCalendar(date||v.followDate)
      notice('Follow-up updated.')
    }catch(err){fail(err)}finally{button.disabled=false}
  }
}
function calendarDiagnosis(visit){
  const diagnosis=visit.diagnosis?.trim()
  const complaint=visit.complaint?.trim()
  return '<div class="calendar-diagnosis"><strong>Previous visit · Differential diagnosis</strong>'+
    '<div>'+esc(diagnosis||'Not recorded')+'</div>'+
    (!diagnosis&&complaint?'<strong>Chief complaint</strong><div>'+esc(complaint)+'</div>':'')+'</div>'
}
function plannedCalendar(day='',shift=0){
  const now=today()
  if(day){calendarMonth=day.slice(0,7);selectedDay=day}
  if(!calendarMonth)calendarMonth=now.slice(0,7)
  const dateOf=iso=>new Date(iso+'T12:00:00')
  const format=(iso,options)=>dateOf(iso).toLocaleDateString('en-GB',options)
  const start=dateOf(calendarMonth+'-01')
  if(shift){
    start.setMonth(start.getMonth()+shift)
    if(start.getFullYear()<1||start.getFullYear()>9999)return
    calendarMonth=String(start.getFullYear()).padStart(4,'0')+'-'+String(start.getMonth()+1).padStart(2,'0')
    selectedDay=''
  }
  const monthLabel=format(calendarMonth+'-01',{month:'long',year:'numeric'})
  const plans=db.visits.flatMap(v=>[
    ...(v.followDate?[v]:[]),...(v.missedDates||[]).map(followDate=>({...v,followDate,pastMiss:true,missed:true}))
  ]).sort((a,b)=>
    a.followDate.localeCompare(b.followDate)||db.patients[a.pid].name.localeCompare(db.patients[b.pid].name))
  const upcoming=plans.find(v=>isScheduled(v)&&v.followDate>=now)
  const monthVisits=plans.filter(v=>v.followDate.startsWith(calendarMonth+'-'))
  const byDay=new Map()
  for(const v of monthVisits){
    if(!byDay.has(v.followDate))byDay.set(v.followDate,[])
    byDay.get(v.followDate).push(v)
  }
  const end=new Date(start)
  end.setMonth(end.getMonth()+1,0)
  const cells=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(x=>'<small>'+x+'</small>')
  for(let i=0;i<(start.getDay()+6)%7;i++)cells.push('<span></span>')
  for(let n=1;n<=end.getDate();n++){
    const iso=calendarMonth+'-'+String(n).padStart(2,'0')
    const entries=byDay.get(iso)||[],count=entries.filter(isScheduled).length
    const label=displayDate(iso)
    cells.push(`<button data-act="calDay" data-id="${iso}" aria-label="${label}, ${count} planned" aria-pressed="${selectedDay===iso}" ${now===iso?'aria-current="date"':''} class="${count?'booked':entries.length?'closed-day':''}">${n}${count?'<b>'+count+'</b>':entries.length?'<b>·</b>':''}</button>`)
  }
  const groups=selectedDay?[[selectedDay,byDay.get(selectedDay)||[]]]:[...byDay]
  const agenda=groups.map(([iso,visits])=>`<h3>${format(iso,{weekday:'long'})+' '+displayDate(iso)}${iso===now?' · Today':''}</h3>`+
    (visits.length?visits.map(v=>`<article>
    ${btn('calVisit',db.patients[v.pid].name,v.id,'link')} ${tag(v.kind)}
    <div>${esc(db.patients[v.pid].patientNumber)} · ${esc(v.number)} · ${esc(companyLabel(v.company))}</div>
    <small>Visit on ${esc(displayDate(v.date))}${v.consultant?' · '+esc(v.consultant):''}</small>
    ${calendarDiagnosis(v)}
    ${appointmentActions(v)}</article>`).join(''):'<p>No follow-ups planned for this day.</p>')).join('')
  page(head('Follow-up calendar',btn('calDay','Today',now)+(upcoming?btn('calDay','Next scheduled',upcoming.followDate,'primary'):''))+
    `<div class="calendar-layout"><section class="month-panel">
    <div class="row"><button data-act="calPrev" aria-label="Previous month">‹</button><h2>${monthLabel}</h2><button data-act="calNext" aria-label="Next month">›</button></div>
    <div class="month-grid">${cells.join('')}</div>
    <p>Numbers show outstanding appointments. A dot marks days with only attended or missed appointments.</p>
    <label>Go to date<input type="date" id="calJump" value="${selectedDay}"></label>
    </section><section class="agenda" aria-live="polite">
    <div class="row"><h2>${selectedDay?'Day schedule':'Month schedule'}</h2>${selectedDay?btn('calMonth','Show month'):tag(monthVisits.filter(isScheduled).length+' scheduled')}</div>
    <p class="attendance-counts">${groups.flatMap(([,rows])=>rows).filter(v=>v.attendedVisit&&!v.pastMiss).length} attended · ${groups.flatMap(([,rows])=>rows).filter(v=>v.missed).length} did not attend</p>
    ${agenda||'<p>No follow-ups planned this month.</p>'}
    </section></div><p>Dates come from saved visits, including any pending Outlook updates. To schedule a return, set Follow-up required to Yes on a visit and choose a date.</p>`,'calendar')
  $('#calJump').onchange=e=>{if(e.target.value&&e.target.value.length===10)plannedCalendar(e.target.value)}
  if(day&&matchMedia('(max-width:780px)').matches) $('.agenda').scrollIntoView({block:'nearest'})
}

function followSummary(v){
  if(!v.followDate&&!v.calendarPending)return ''
  const title=v.followDate?(v.attendedVisit?'Attended · Scheduled for ':v.missed?'Did not attend · ':'Follow-up due ')+displayDate(v.followDate):'Follow-up cancelled'
  return '<div class="actions">'+tag(title)+(v.followDate?btn('calDay','View calendar',v.followDate,'link'):'')+'<small>'+calendarLabel(v)+'</small></div>'
}
function calendarBanner(){
  const panel=$('#calendarStatus')
  if(!panel||!db||db.practice)return
  const queue=db.visits.filter(v=>v.calendarPending)
  panel.innerHTML=queue.length?'<div class="wrap"><div class="actions" style="padding:10px 0">'+tag(queue.length+' pending Outlook change(s)',true)+(syncing.size?'Updating calendar…':btn('sync','Retry Outlook sync'))+'</div></div>':''
}
function refreshCalendar(v){
  const area=document.getElementById('follow-'+v.id)
  if(area)area.innerHTML=followSummary(v)
  calendarBanner()
}
async function syncCalendar(){
  if(!db||db.practice||syncing.size)return
  for(const v of db.visits.filter(x=>x.calendarPending)){
    if(!db||!token)return
    const version=db.version
    syncing.add(v.id)
    refreshCalendar(v)
    let ok=false
    try{
      const response=await staffFetch('/calendar',{method:'POST',headers:{'X-Session':token,'X-Version':String(version)},body:v.id})
      ok=response.ok&&(await response.json()).ok
    }catch{}
    syncing.delete(v.id)
    if(!db)return
    const current=db.visits.find(x=>x.id===v.id)
    if(ok&&current&&db.version===version){
      delete current.calendarPending
      current.calendarSaved=Boolean(current.followDate)
    }
    if(current)refreshCalendar(current)
    if(!ok){notice('Outlook update pending. Check classic Outlook and retry.');break}
  }
}

function mailStatus(v){
  if(db.practice)return v.medications?.length?'<small>Practice only · No medication email sent.</small>':''
  const state=db.medMail?.[v.id]
  if(!state)return ''
  if(state.includes('-update-')){
    const [phase,seq]=state.split('-update-')
    const progress={queued:'queued',sending:'submitting to Outlook',check:'unconfirmed'}
    return '<div class="actions">'+tag('Medication update #'+seq+' · '+progress[phase],phase==='check')+
      (phase==='check'?btn('checkMail','Check Outlook status',v.id):'')+'</div>'
  }
  if(state==='check')return '<div class="actions">'+tag('Medication email unconfirmed',true)+btn('checkMail','Check Outlook status',v.id)+'</div>'
  const text={
    waiting:'Medication email pending · Complete the record to send',
    queued:'Medication email queued for the manager',
    sending:'Submitting medication email to Outlook…',
    submitted:'Medication email submitted to Outlook · Medication edits trigger an update'
  }
  return '<p>'+tag(text[state],state==='waiting')+'</p>'
}
function mailWarnings(){
  const visits=db.visits.filter(v=>db.medMail?.[v.id]?.startsWith('check'))
  if(!visits.length)return ''
  return '<section><h2>Check medication emails</h2><p>Outlook submission could not be confirmed. Check the clinic Outbox and Sent Items before retrying.</p>'+
    visits.map(v=>btn('checkMail',v.number+' · '+displayDate(v.date),v.id)).join(' ')+'</section>'
}
function updateMailStatus(states){
  if(!states||JSON.stringify(db.medMail)===JSON.stringify(states))return
  db.medMail=states
  if($('#mailWarnings'))$('#mailWarnings').innerHTML=mailWarnings()
  for(const el of main.querySelectorAll('[data-med-mail]')){
    const v=db.visits.find(v=>v.id===el.dataset.medMail)
    if(v)el.innerHTML=mailStatus(v)
  }
}
function checkMail(id){
  const v=db.visits.find(v=>v.id===id)
  const p=db.patients[v.pid]
  const status=db.medMail[id]
  const seq=status.split('-update-')[1]
  modal('<h2>Check medication '+(seq?'update #'+esc(seq):'email')+'</h2><p>'+esc(p.name)+' · '+esc(p.patientNumber)+'<br>'+esc(v.number)+' · '+displayDate(v.date)+'</p>'+
    '<p>Look for the email to '+managerEmail+' in the clinic PC’s Outlook Outbox and Sent Items. If present, mark it submitted. Retry only if you verified that Outlook did not send or queue it.</p>'+
    '<p>Retry resubmits this message. Later medication updates wait until this message is resolved.</p>'+
    '<div class="actions">'+btn('close','Cancel')+btn('confirmMail','Mark submitted',id)+btn('retryMail','Retry email',id)+'</div>')
  dialog.dataset.mailStatus=status
}
async function resolveMail(id,retry){
  if(!confirm(retry?'Confirmed no message is queued or sent? Retry this email to '+managerEmail+'?':'Confirm that the clinic Outlook account already submitted this message?'))return
  const res=await staffFetch('/medication-status',{method:'POST',headers:{'X-Session':token,'X-Version':String(db.version)},
    body:JSON.stringify({visit:id,status:dialog.dataset.mailStatus,action:retry?'retry':'confirmed'})})
  const result=await res.json()
  if(!res.ok)throw Error(result.error||'Check the status again.')
  dialog.close()
  updateMailStatus(result)
}
// Lowercase a sentence-internal initial without changing acronyms such as COVID.
function inlineSymptom(text){
  return text.replace(/^\p{Lu}(?=\p{Ll})/u,c=>c.toLowerCase())
}
// Only move the conjunction added by this picker. A symptom or note may contain its own "and".
function symptomAppender(){
  let lastJoin=null
  return (complaint,term)=>{
    let text=complaint.trim()
    const previous=lastJoin
    lastJoin=null
    if(!text)return term
    if(/[.!?]$/.test(text))return text+' '+term
    if(/\b(?:or|with)$|[;:]$/i.test(text))return text+' '+inlineSymptom(term)
    text=text.replace(/(?:,?\s+and|,)$/i,'').trimEnd()
    if(previous&&text.startsWith(previous.result)&&!/[;.!?\n]/.test(text.slice(previous.result.length))){
      text=text.slice(0,previous.index)+', '+text.slice(previous.index+' and '.length)
    }
    const result=text+' and '+inlineSymptom(term)
    lastJoin={result,index:text.length}
    return result
  }
}
function previousVisitSummary(previous){
  if(!previous)return ''
  // Imported complaints may already carry a follow-up label.
  const complaint=previous.complaint?.trim()
    .replace(/^(?:follow[\s‐‑–-]*up\s*[·:–—-]\s*)+/i,'')
    .replace(/\b(and|or|with)[ \t]*;[ \t]*(\p{L}+)/giu,(_,join,word)=>join+' '+inlineSymptom(word))||'an unrecorded complaint'
  const diagnosis=previous.diagnosis?.trim()
  const sentence=text=>esc(/[.!?…]$/u.test(text)?text:text+'.')
  return '<div class="previous-visit"><div><strong>Follow up from '+esc(displayDate(previous.date))+' for </strong>'+sentence(inlineSymptom(complaint))+'</div>'+
    '<div>'+(diagnosis?'<strong>Diagnosis of </strong>'+sentence(diagnosis):'No diagnosis recorded at that visit.')+'</div></div>'
}
// Workbook imports may contain just one combined name. Use the same
// fallback in visit history and the editor, preserving explicit name parts.
function patientNames(person,pid){
  if(person.firstName!==undefined)return {firstName:person.firstName,lastName:person.lastName}
  const [first,...rest]=person.name.trim().split(/\s+/)
  return {firstName:first,lastName:rest.join(' ')}
}
function visitIcon(path){
  return '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>'
}
function visitHeader(v){
  const dateIcon=visitIcon('M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM7 3v4M17 3v4M3 10h18M8 15h2M14 15h2')
  const time=(label,value)=>'<span>'+label+' <b>'+esc(value||'Not recorded')+'</b></span>'
  return '<div class="visit-head"><div class="visit-stamp">'+dateIcon+'<div><h3>'+esc(displayDate(v.date))+'</h3><span>'+esc(v.number)+'</span></div></div>'+
    '<div class="visit-times">'+time('In',v.arrival)+time('Out',v.discharge)+'</div>'+
    '<div class="visit-flags">'+(v.kind?tag(v.kind):'')+(v.follow?tag('Follow-up'):'')+
    (v.priority?'<span class="visit-priority">Priority '+esc(v.priority)+'</span>':'')+(v.review?tag('Review source',true):'')+'</div>'+
    '<div class="actions">'+btn('edit','Edit',v.id)+btn('follow','Follow up',v.id,'primary')+'</div></div>'
}
function visitValue(value){
  return String(value??'').trim()?esc(value):'<span class="visit-empty">Not recorded</span>'
}
function visitSummary(v){
  const field=key=>'<div><dt>'+labels[key]+'</dt><dd>'+visitValue(v[key])+'</dd></div>'
  const meta=[companyLabel(v.company),v.employee,v.consultant].filter(Boolean)
  return '<dl class="visit-focus">'+field('complaint')+field('diagnosis')+'</dl>'+
    (meta.length?'<p class="visit-meta">'+esc(meta.join(' · '))+'</p>':'')
}
function visitDetails(v,identity){
  const field=(key,value=v[key],title=labels[key])=>'<div data-visit-field="'+key+'"><dt>'+title+'</dt><dd>'+visitValue(value)+'</dd></div>'
  const group=(title,icon,items,style='')=>'<div class="visit-group"><h4>'+visitIcon(icon)+title+'</h4><dl class="'+style+'">'+items+'</dl></div>'
  const treatments=[v.treatmentChoices&&field('treatmentChoices'),v.medications?.length?field('medications',medicationText(v.medications)):'',
    v.treatment&&field('treatment',v.treatment,'Notes')].filter(Boolean).join('')||field('treatment',v.treatment,'Notes')
  const patientInfo=field('firstName',identity.firstName)+field('lastName',identity.lastName)+field('country',identity.country)+
    field('company',companyLabel(v.company))+((v.employee||isSLS(v.company))?field('employee'):'')
  return '<details class="visit-details" open><summary>Visit details</summary><div class="visit-grid"><div>'+
    examDetails(v,field,group)+
    group('Treatment & advice','M5 6h14a2 2 0 0 1 2 2v11H3V8a2 2 0 0 1 2-2ZM9 6V3h6v3M9 13h6M12 10v6',treatments,'visit-care')+
    group('Investigations','M9 3h6M10 3v7L4 20q-.5 1 1 1h14q1.5 0 1-1l-6-10V3M8 14h8',field('lab')+field('imaging')+(labOutstanding(v)?field('labPending','Pending review','Laboratory status'):''),'visit-pair')+
    (v.comments?'<div class="visit-comment"><span>Additional comments</span>'+esc(v.comments)+'</div>':'')+
    '</div><div>'+
    group('Patient information','M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',patientInfo,'visit-pair')+
    group('Care team','M5 4v5a5 5 0 0 0 10 0V4M5 4h2M15 4h-2M10 14v2a5 5 0 0 0 10 0v-2M22 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',field('consultant')+field('nurse'),'visit-pair')+
    group('Disposition','M9 5H5v16h14V5h-4M9 3h6v4H9ZM8 14l3 3 5-6',field('admission')+field('surgery')+field('medevac')+(v.sickDays?field('sickDays',v.sickDays,'Sick leave days'):''),'visit-outcomes')+
    '</div></div></details>'
}
function historyPage(id){
  if(!repainting)noteView('Opened patient',db.patients[id].patientNumber)
  patient=id
  const p=db.patients[id], vs=mine(id)
  const episodes=new Set(vs.map(v=>v.episode)).size
  const identity={...patientNames(p,id),country:p.country}
  const byId=new Map(vs.map(v=>[v.id,v]))
  if(db.demo)nameDemoFiles(id)
  page(head(p.name,(vs.some(v=>filesFor(v).length)?btn('emailPicker','Email documents to manager'):'')+(operator.role==='Staff'?'':btn('link','Link another file'))+btn('problem','＋ New Visit','','primary'))+
  `<div class="actions">${tag(patientRef(p))}${p.formerNumbers?.length?'<small>Also searchable by '+esc(p.formerNumbers.join(', '))+'</small>':''}</div><p>${demographics(p)} · ${vs.length} visit${vs.length===1?'':'s'} · ${episodes} episode${episodes===1?'':'s'}</p>`+
  allergyNotice(p.allergies,true)+contactSummary(p)+'<div class="actions clinical-tools">'+btn('timeline','Patient timeline')+btn('vitalHistory','Vital signs history')+btn('labHistory','Laboratory history')+btn('patientFiles','Patient documents')+'</div>'+
  vs.map(v=>`<section class="visit-card" id="visit-${v.id}">${visitHeader(v)}
  ${previousVisitSummary(byId.get(v.previousVisitId||v.appointmentId))}
  ${visitSummary(v)}
  <div id="follow-${v.id}">${followSummary(v)}</div>
  <div data-med-mail="${v.id}">${mailStatus(v)}</div>
  ${visitDetails(v,identity)}
  ${documentList(v)}
  ${v.raw?'<details><summary>Excel source · '+esc(v.sheet)+' · row '+v.row+'</summary>'+v.raw.map((x,i)=>'\n'+String.fromCharCode(65+i)+' — '+esc(x)).join('')+'</details>':''}</section>`).join(''),'home','patient:'+id)
}
function candidates(q,action,except){
  return Object.entries(db.patients).filter(([id,p])=>id!==except&&(matches(q,p)||(except&&mine(id).some(v=>v.number.toLowerCase()===q.trim().toLowerCase())))).map(([id,p])=>{
    let v=mine(id)[0]
    return '<p>'+btn(action,p.name,id)+' '+esc([p.patientNumber,displayDate(p.dob)||ageSummary(p),p.gender,p.country,companyLabel(v.company),v.employee,v.number].filter(Boolean).join(' · '))+'</p>'
  }).join('')
}
function link(){
  modal('<h2>Link visits to '+esc(db.patients[patient].name)+'</h2><p>Check identity first. The open file keeps its patient number and details. The other number remains searchable.</p><input id="find" placeholder="Name, PAT or MSS number"><div id="choices"></div>'+btn('close','Cancel'))
  let f=$('#find');f.value=db.patients[patient].name
  f.oninput=()=>$('#choices').innerHTML=candidates(f.value,'combine',patient)||'<p>No matches. Try another spelling.</p>'
  f.oninput()
}
const labels={firstName:'First name',lastName:'Last name',country:'Country',company:'Company',employee:'Company number',date:'Visit date',arrival:'Time in',discharge:'Time discharged',kind:'Visit type',priority:'Priority',complaint:'Chief complaint',diagnosis:'Differential diagnosis',treatmentChoices:'Treatment selections',medications:'Medications',treatment:'Treatment, medications & advice',consultant:'Consultant',nurse:'RN / ALS / ILS',lab:'Laboratory tests',imaging:'Radiology exams',admission:'Admission',surgery:'Surgery',medevac:'Medevac',comments:'Additional comments'}
const kinds=['Medical','Trauma','Dental']
function field(k,value='',options=null,type='text',required=false,title=labels[k]){
  let attrs=`name="${k}" ${required?'required':''}`
  const opts=items=>items.map(x=>`<option value="${esc(x)}" ${x===value?'selected':''}>${esc(k==='company'?companyLabel(x):x)}</option>`).join('')
  let input=type==='area'?`<textarea ${attrs}>${esc(value)}</textarea>`:
    options&&type!=='list'?`<select ${attrs}><option value="">Select…</option>${opts([...new Set([...options,...(value?[value]:[])])])}</select>`:
    `<input ${attrs} type="${type==='list'?'text':type}" value="${esc(value)}" ${options?'list="list'+k+'"':''}>`+(options?`<datalist id="list${k}">${opts(options)}</datalist>`:'')
  return '<label>'+title+(required?' *':'')+input+'</label>'
}
const cleanCompany=s=>s.trim().replace(/\s+/g,' ')
const companyKey=s=>cleanCompany(s).toLowerCase()
const canManageCompanies=()=>['Admin','Manager'].includes(operator.role)
const profileFor=name=>Object.hasOwn(db.companyProfiles||{},name)?db.companyProfiles[name]:{}
// The stored code links visits and drives MSS suffixes. Only the label changes.
function companyLabel(code){
  if(!code)return ''
  const {displayName,fullName}=profileFor(code)
  const primary=displayName||fullName||code
  const secondary=displayName?fullName:code
  const labels=[primary]
  for(const part of [secondary,...(['SLS','DOS','CTG'].includes(code)?[code]:[])]){
    if(part&&!labels.some(x=>companyKey(x)===companyKey(part)))labels.push(part)
  }
  return labels.join(' · ')
}
const byCompanyLabel=(a,b)=>companyLabel(a).localeCompare(companyLabel(b))
function companyAliases(code){
  const p=profileFor(code)
  return [code,p.displayName,p.fullName].filter(Boolean).map(companyKey)
}
const contactRoles=['Manager','Reports','Invoices']
function companyNames(){
  const companies=new Map()
  for(const name of [...(db.companies??['SLS','DOS','CTG']),...db.visits.map(v=>v.company)]){
    const label=cleanCompany(name),key=companyKey(name)
    if(label&&!companies.has(key))companies.set(key,label)
  }
  return companies
}
function companyInfo(name,used){
  if(!name||!canManageCompanies())return ''
  const p=profileFor(name),contacts=p.contacts||[]
  const line=(label,text)=>text?'<p><b>'+label+'</b> · '+esc(text)+'</p>':''
  const recipients=role=>contacts.filter(c=>c.roles.includes(role)).map(c=>
    [c.name,c.email||c.phone].filter(Boolean).join(' · ')).join('\n')||'Not recorded'
  return '<div class="company-info">'+line('Full name',p.fullName)+line('Office',[p.phone,p.email].filter(Boolean).join(' · '))+
    line('Billing address',p.address)+line('Managers',recipients('Manager'))+
    line('Send reports to',recipients('Reports'))+line('Send invoices to',recipients('Invoices'))+
    line('Instructions',p.notes)+
    (contacts.length?'<h3>Contacts</h3>'+contacts.map(c=>'<article><div><b>'+esc(c.name||c.title||'Contact')+'</b> '+
      (c.name?esc(c.title):'')+'<br>'+esc([c.phone,c.email].filter(Boolean).join(' · '))+'</div><div>'+c.roles.map(role=>tag(role)).join(' ')+'</div></article>').join(''):'')+
    (canManageCompanies()?'<div class="actions">'+btn('editCompany','Edit company',name)+
      (p.archived?btn('restoreCompany','Restore',name):btn('archiveCompany','Archive',name))+
      (used?'':btn('deleteCompany','Delete company',name))+'</div>':'')+'</div>'
}
function companyDirectory(focus='',mode='active',query=''){
  const names=companyNames(),groups=new Map()
  for(const [key,name] of names)groups.set(key,{name,people:new Map()})
  for(const visit of sorted(db.visits)){
    const key=companyKey(visit.company)
    if(!groups.has(key))groups.set(key,{name:'',people:new Map()})
    const {people}=groups.get(key)
    if(!people.has(visit.pid))people.set(visit.pid,{id:visit.pid,last:visit.date,count:0})
    people.get(visit.pid).count++
  }
  const companies=[...groups.values()].sort((a,b)=>byCompanyLabel(a.name,b.name))
  page(head('Companies',canManageCompanies()?btn('addCompany','＋ Add company','','primary'):'')+
    '<section class="directory">'+grid('<label>Find a company<input id="companyFilter" type="search" autocomplete="off" placeholder="Company'+(canManageCompanies()?' or contact':'')+'"></label>',
    '<label>Status<select id="companyStatus"><option value="active">Active</option><option value="archived">Archived</option><option value="all">All companies</option></select></label>')+
    '<p>Open a company to view patient files. See the User manual for document requirements.</p>'+
    companies.map(({name,people})=>'<details><summary>'+esc(companyLabel(name)||'Unassigned')+' '+
      tag(people.size+(people.size===1?' patient':' patients'))+(profileFor(name).archived?tag('Archived',true):'')+'</summary><div></div></details>').join('')+
    '<p id="noCompanies" hidden>No matching companies.</p></section>','companies')
  const rows=main.querySelectorAll('.directory details')
  rows.forEach((row,index)=>{
    const {name,people}=companies[index]
    row.ontoggle=()=>{
      const list=row.querySelector('div')
      if(!row.open||list.childElementCount)return
      const patients=[...people.values()].sort((a,b)=>db.patients[a.id].name.localeCompare(db.patients[b.id].name))
      list.innerHTML=companyInfo(name,people.size)+patients.map(({id,last,count})=>{
        const p=db.patients[id]
        return `<article><div>${btn('patient',p.name,id,'link')} <small>${esc(p.patientNumber)}</small></div>
          <small>${count} ${count===1?'visit':'visits'} · Last visit ${esc(displayDate(last))}</small></article>`
      }).join('')
    }
    if(focus&&name===focus){row.open=true;row.scrollIntoView({block:'nearest'})}
  })
  const search=$('#companyFilter'),status=$('#companyStatus')
  status.value=mode
  search.value=query
  function filter(){
    const q=companyKey(search.value)
    rows.forEach((row,i)=>{
      const name=companies[i].name,p=canManageCompanies()?profileFor(name):{archived:profileFor(name).archived}
      const terms=[name||'Unassigned',companyLabel(name),p.phone,p.email,...(p.contacts||[]).flatMap(c=>[c.name,c.title,c.phone,c.email])]
      row.hidden=(status.value!=='all'&&status.value!==(p.archived?'archived':'active'))||!companyKey(terms.join(' ')).includes(q)
    })
    $('#noCompanies').hidden=!!main.querySelector('.directory details:not([hidden])')
  }
  search.oninput=status.onchange=filter
  filter()
}
function contactInput(label,key,value='',type='text'){
  return '<label>'+label+'<input type="'+type+'" data-company-key="'+key+'" maxlength="160" value="'+esc(value)+'"></label>'
}
function companyEditor(name=''){
  if(!canManageCompanies())return
  const p=profileFor(name)
  const area=(label,key,max)=>'<label>'+label+'<textarea data-company-key="'+key+'" maxlength="'+max+'">'+esc(p[key])+'</textarea></label>'
  modal('<div id="companyEditor"><h2>'+(name?'Edit company':'Add company')+'</h2>'+
    grid(contactInput('Company name *','name',p.displayName||name),contactInput('Full company name','fullName',p.fullName))+
    '<small>Staff see both names when selecting a company.'+(name?' Register code '+esc(name)+' stays linked to all visits and MSS numbers.':'')+'</small>'+
    (companyNeedsContact(p)?'<p>Save an office or contact phone number or email to clear the new company alert.</p>':'')+
    grid(contactInput('Office phone','phone',p.phone,'tel'),contactInput('Office email','email',p.email,'email'))+
    area('Billing address','address',1000)+'<h3>Contacts</h3><small>Tick each person’s responsibilities. These details are visible to managers and admins and do not change automatic emails.</small>'+
    '<div id="companyContacts"></div><button id="appendContact" type="button">＋ Add contact</button>'+
    area('Report, invoice and other instructions','notes',3000)+
    '<div class="actions">'+btn('close','Cancel')+'<button id="saveCompany" class="primary" type="button">Save company</button></div></div>')
  dialog.scrollTop=0
  const editor=$('#companyEditor'),code=editor.querySelector('[data-company-key=name]')
  code.required=true
  code.maxLength=1000
  function add(c={}){
    const block=document.createElement('fieldset')
    block.innerHTML='<legend>Contact</legend>'+grid(contactInput('Contact name','name',c.name),contactInput('Job title','title',c.title),
      contactInput('Phone','phone',c.phone,'tel'),contactInput('Email','email',c.email,'email'))+
      '<div class="contact-roles">'+contactRoles.map(role=>'<label><input type="checkbox" value="'+role+'" '+(c.roles?.includes(role)?'checked':'')+'>'+role+'</label>').join('')+
      '</div><button type="button" class="link">Remove contact</button>'
    $('#companyContacts').append(block)
    block.querySelector('button').onclick=()=>block.remove()
    return block
  }
  if(p.contacts?.length)p.contacts.forEach(add)
  else add()
  $('#appendContact').onclick=()=>add().querySelector('input').focus()
  const read=el=>Object.fromEntries([...el.querySelectorAll('[data-company-key]')].filter(x=>x.closest('fieldset')===(el===editor?null:el)).map(x=>[x.dataset.companyKey,x.value.trim()]))
  $('#saveCompany').onclick=async e=>{
    const save=e.currentTarget
    if([...editor.querySelectorAll('input,textarea')].some(x=>!x.reportValidity()))return
    const contacts=[]
    for(const block of editor.querySelectorAll('fieldset')){
      const row=read(block)
      const roles=[...block.querySelectorAll('input:checked')].map(x=>x.value)
      if(!row.name&&!row.email&&!row.phone){
        if(!row.title&&!roles.length)continue
        block.querySelector('input').focus()
        return fail(Error('Enter a name, phone or email for each contact.'))
      }
      contacts.push({...row,roles})
    }
    save.disabled=true
    try{
      const data=read(editor)
      data.name=cleanCompany(data.name)
      if(!data.name)throw Error('Enter a company name.')
      if(['SLS','DOS','CTG'].includes(data.name.toUpperCase()))data.name=data.name.toUpperCase()
      const aliases=[data.name,data.fullName].filter(Boolean).map(companyKey)
      for(const other of companyNames().values()){
        if(other!==name&&companyAliases(other).some(key=>aliases.includes(key)))throw Error('That company already exists. Check archived companies too.')
      }
      data.displayName=name&&data.name!==name?data.name:''
      if(name)data.name=name
      await saveCompany({...data,contacts,original:name,op:name?'edit':'create'})
    }catch(err){fail(err)}finally{save.disabled=false}
  }
}
async function changeCompany(op,name){
  const question={archive:'Archive this company and hide it from new visits?',restore:'Restore this company to the active list?',delete:'Permanently delete this unused company and its contacts?'}
  if(confirm(name+'\n'+question[op]))await saveCompany({op,original:name})
}
async function saveCompany(data){
  if(!canManageCompanies())throw Error('Company changes are restricted.')
  await api('company',JSON.stringify(data))
  const name=data.name||data.original
  if($('#companyAlerts')){
    home()
    notice(companyNeedsContact(profileFor(name))?'Saved. Contact details are still missing.':'Company details saved.')
    return
  }
  companyDirectory(data.op==='delete'?'':name,profileFor(name).archived?'archived':'active')
  notice({create:'Company added.',edit:'Company saved.',archive:'Company archived.',restore:'Company restored.',delete:'Company deleted.'}[data.op])
}
function requirementsFor(name){
  return profileFor(name).requirements??(isSLS(name)?db.slsGuide:'')
}
function userManual(selected='',opened=[]){
  const names=[...companyNames().values()].sort(byCompanyLabel)
  const groups=[false,true].map(archived=>{
    const list=names.filter(n=>!!profileFor(n).archived===archived)
    return list.length?'<optgroup label="'+(archived?'Archived':'Active')+'">'+list.map(n=>
      '<option value="'+esc(n)+'">'+esc(companyLabel(n))+'</option>').join('')+'</optgroup>':''
  }).join('')
  const topics=[
    ['Find or register a patient','Open Daily register to view all visits for one date. Choose another date or use the day arrows. Select Clinical notes or Tests to jump across the sheet. Select a name to open the visit with details expanded. Use Back to return to the same day and scroll position. Use Documents for all files attached to that visit, or open reports directly under Tests. Close the viewer to return to the same row. Follow-ups have their own row.','Search by name, PAT number, MSS number, company or company number. Check similar names against date of birth before creating a file.','Enter a date of birth for an exact age. If unknown, leave it blank and enter age today in whole years. The estimate increases each year on the entry anniversary. A confirmed birth date replaces the estimate.','For a new patient, choose ＋ New patient. Enter their personal details and select their company. If it is missing, choose ＋ Add new company and enter its name. Saving the visit adds it to the list. Enter the company number for SLS.'],
    ['Stock checks','Open Low stock for the last manual balances. A manager or admin can record an item including its strength and unit, quantity and alert threshold. Update the same item name after a physical count. No stock is deducted automatically.'],
    ['Visit drafts, contacts and timeline','Changes to the visit form are saved as a shared draft every 30 seconds. Save draft & exit stores the current form immediately. Only confirmed uploads and applied medication entries are included. Demo attachments are temporary. Resume through Visit drafts. Discarding a saved draft needs a reason.','Open Emergency contact and next of kin in Patient details to enter separate contact information. Patient timeline filters this PAT file across all MSS numbers.'],
    ['Reviewing uploaded notes','Use Show original to compare an enhanced photo with the upload. On photographs the reader looks for a light sheet on a dark background and uses readable print to check orientation. Check page edges, rotate manually if needed and retake blurred or washed-out images. Click a suggested measurement to zoom to its source where available. Multiple matches can be cycled. Locate handwriting returns to the selected area.', 'Search Medical terminology for possible meanings. On Windows an abbreviation button can expand the first occurrence after you confirm the intended meaning. Green means two readings agree, amber means a single or uncertain reading, red means a conflict or unreadable text and blue means staff changed the entry. All suggestions require verification.', 'Check dates, patient identifiers, allergies, medication names and strengths and vital signs against the original. Alerts depend on legible labels and recognised formats. Check even if no alert appears. Update allergies and prescriptions separately if required.'],
    ['Clinical examination and vital signs','Record the visit observations, units and time. Enter blood pressure as 120/80. Height in cm and weight in kg calculate BMI. Open Vital signs history to compare measurements across visits. Glucose units are charted separately.','Include patient details in the examination document. Attach Examination notes as an image or PDF of up to four pages. Review opens after saving. Reopen it with Read examination notes. On Windows, you can also open Read handwritten notes on saved medical and radiology reports. Choose Select handwriting and drag around up to ten lines of English writing in one column. On forms, the reader suppresses long printed rules. Tick Blue pen only before selecting blue handwriting over black labels. This can hide other colours, including black pen. Check every line against the full page for missing words or digits. Pay special attention to the listed words and numbers. Unflagged text may also be wrong. If a line splits incorrectly, select just that line with Keep as one line ticked. Very long lines are read in sections when gaps allow. Check the joins for missing or split words. Compare sections offers a second reading for shorter lines with clear gaps. Compare original reads the full image of the line. Differences between machine readings are highlighted. Neither comparison replaces your corrections unless you choose Use alternative. Append each corrected line, skip it or mark it illegible. Even matching readings can be wrong. Managers and admins can save a generic line position or add a spelling reference under Form layouts and terminology on Windows. Never include patient information. Check positioning on each new scan. Mark illegible passages and clarify them with the clinician.','Check identity, date, all numbers and units against the original. Expand abbreviations only after confirming their meaning. Review each field before ticking it. Enter a reason for the edit and confirm. No text from the scan updates allergies, prescriptions or demographics automatically. If a document is removed, review and correct any information already copied into the visit.'],
    ['Word templates','Managers and administrators add trusted blank DOCX files in Word templates. Include placeholders such as {{patientName}} or {{mssNumber}}. Use Generate document on a saved visit, choose the template and check every field. Changes apply to the document only. Confirm before downloading or previewing and attaching it.'],
    ['Allergies and clinic activity','Choose Record allergies on the patient warning to enter missing allergies and an edit reason. This updates the permanent file without creating a visit. Check the patient and allergy history at every visit, including before prescribing. A blank entry means unknown. Record the substance and reaction, or tick No known allergies after checking. Untick it to enter a reaction. Clear the text before ticking it. This is a visible warning, not an automated interaction check.','Open a clinic activity count to see the matching visits. Medical includes trauma. Pending labs includes outstanding reports or reports awaiting review. Use Results still pending when only some tests have returned. Missing files checks notes and test reports for today.'],
    ['Reviewing results and documents','Laboratory history compares reviewed values across MSS visits. Verify specimen dates and check units, methods and original reference ranges before comparing. Read selected area lets you drag around complete missed rows. Review added rows against the full report.','Open Patient documents for local text search, combined PDFs and a complete file export. Keep downloaded PDFs secure. Office and image previews may omit content. Check every page. Link a new revision to an earlier attachment of the same type. Confirm sending only after checking Outlook Sent Items.'],
    ['Choose a date, month or year',
      'Type eight digits in day, month, year order. For example, 05041990 gives 05/04/1990. You can also select the calendar icon or press Alt+Down in the date field.',
      'For a date of birth, select the year at the top. Use the arrows to browse 12 years at a time, or type a four-digit year and choose Go. Select the month, then the day. Greyed-out dates are unavailable.',
      'Choose Today for the current date or Clear to empty an optional field where available. Close the picker with × or Escape to cancel.',
      'In Client reports or Monthly comparison, select the displayed month. Choose the year first if needed, then select the month. In Yearly & custom, select the year to see the available years.'],
    ['New visits and follow-ups','Search by medication name, product reference or strength. Verify strength means the source is missing or unclear. Check the product label before entering it. Select a match to fill the strength, or choose Other and enter a new name. Saving the visit remembers the name and strength for everyone. Managers and admins can paste two columns from Excel in Medication list. For each medication, check the strength on the label including the unit, for example 500 mg or 250 mg/5 mL. Enter the number of tablets or volume separately. Use one row per strength.','Open the patient file. Choose New Visit for a different problem. Choose Follow up on the original visit for the same problem. The PAT number identifies the person. A follow-up keeps the original MSS number.','Record the complaint, findings and treatment. Select Medications to enter names and quantities. If another visit is needed, mark follow-up required and select a date. Open Calendar to see each planned return and the differential diagnosis from the visit that scheduled it. If no diagnosis was recorded, check the chief complaint shown below it.','From the patient file, choose Follow up on the relevant visit, or choose Record follow-up in Calendar. Under Chief complaint, check the previous date, symptoms and diagnosis. Enter the current condition and any new symptoms below, then update the assessment and treatment. Use Upload examination notes for this follow-up visit. Saving marks the linked appointment attended. If a patient misses a due appointment, choose Did not attend. Reopen corrects a mistaken absence. Reschedule moves a booking to a new date and retains any missed appointment on the original date. Enter a reason for manual changes.'],
    ['Search symptoms and diagnoses',
      'Type a symptom in Search symptoms and choose a match. Add details in Chief complaint, for example “Abdominal pain for 2 days, cramping in nature”. Select more symptoms to build a list like “Headache, fever and nausea”, or type the whole complaint yourself.',
      'For an unlisted symptom, enter just the name in Search symptoms. Choose Add to symptom list and save the visit to share it with all staff. Choose the visit-only option for private wording. Add timing and detail in Chief complaint.',
      'In Differential diagnosis, type a name or ICD-10 code. Select the name alone or choose Include to record its code too. Start another line for another diagnosis. This is a limited list. Verify codes against your clinic’s coding standard.',
      'If a diagnosis is missing, type its name. Checked names become searchable by all staff when the visit is saved. Untick any wording meant only for this visit. Keep patient details in Additional comments.'],
    ['Laboratory and radiology',
      'Select the tests performed or mark None if no tests were done. For radiology, select X-ray or ultrasound before choosing the area.',
      'Choose Laboratory results as the document type to see the automatic extraction note. On a saved visit, ＋ Lab results selects this type for you.',
      'Check the file preview first. After you save the document or visit, the app automatically opens results review for JPEG, PNG, WebP, BMP, HEIC and PDF reports. Split longer PDFs into files of up to four pages. Word and Excel files can be attached but do not trigger extraction.',
      'The reader can straighten photos and adjust for shadows. If it detects multiple collection dates or times, compare the headings and result row with the original. Enter only the value for this visit. Remove rows with no current result.',
      'If readings disagree, the app may enlarge the number and read it again. Compare the suggestion with the original row, including the sign and decimal point. Choose Use only when it matches, or type the correct result. You must still check the row before saving.',
      'For printed tables, check decimal points and units against the original. If the reader flags an exponent, copy the complete unit including the power of ten. If unclear, request a clearer report.',
      'Compare each suggestion with the report row shown above it and check the full original for missed tests. If readings disagree, fill in blank fields from the original. Never guess a value or unit.',
      'For repeat reports on the same day, check the collection times against the originals. Arrange them from earliest to latest and choose Confirm order.',
      'Compare the patient, visit, test names, values, units and ranges with the original. Correct errors and use ＋ Add row for missed results. If the report is illegible, get a clearer copy. Tick the verification box and choose Save reviewed results. If you closed the review, choose Extract results on the saved report.'],
    ['Upload and send documents',
      'Check Document requirements for the company. Match the patient name, PAT number, visit date and MSS number where available. Follow-ups can share an MSS number.',
      'Select one or more files for the same document type. You can mix PDF, Word (DOCX), Excel (XLSX, XLS, XLSB), UTF-8 CSV or TXT and images (JPEG, PNG, GIF, BMP, WebP, HEIC). Allow up to 15 MB per file and 60 MB per batch.',
      'Preview each file before confirming. Zoom, scroll or rotate to check every page. Fit shows the full page. Rotation affects the printout and leaves the original unchanged. If a preview fails, cancel and choose a readable copy.',
      'Check original Word and Excel files carefully. Previews may omit formatting, images or part of a long cell. Use the worksheet picker to check every sheet, including hidden ones. Only attach files for this patient. Email attachments include the entire original file.',
      'New or edited visit — use the upload button in the relevant section. Choose Confirm document for each file. Cancelling leaves previously confirmed files queued. Select a filename to review it again or Remove to discard it. Choose Save visit to attach the files. If patient or visit details change, check the previews again when prompted.',
      'Saved visit — choose ＋ Add document and select the document type. For one file choose Confirm and save. For several, choose Confirm and continue after each preview, then Confirm and save all. Cancelling before the final confirmation discards this whole selection.',
      'Wrong patient or visit? Keep the original file. In the saved visit, choose Remove beside the filename. Check the patient, MSS number, date and file, enter a reason and select Remove document. Any reviewed results linked to that file leave the visit too. Re-upload the original to the correct visit. Removal does not recall emails or downloaded copies.',
      'Choose Email documents to manager and select up to 15 MB of files. Include ROMIF or acknowledge its absence if authorised. In the live Windows app, choose Open Outlook draft. Verify the recipient and attachments before sending.'],
    ['Correct a saved record','Open the visit, choose Edit and enter the correction. Explain the reason before saving. The audit records who made the change and the original and revised values.','Check incomplete records on the main page. Use the link to open the visit and fill in the missing details.'],
    ['Monthly client reports for SLS and DOS',
      'Open Client reports, select SLS or DOS and choose the month. Each saved visit appears under its visit date, including follow-ups. If an entry is missing, check the company and date on the visit.',
      'Choose Edit to correct a report row or Add report notes for the month. Enter a reason and select Save report. These edits affect only the report. Restore visit values resets the row and its remarks when you save.',
      'Check the provisional layout against the approved client requirements before sharing. Confirm the company, month, names, visit counts and recipient. Use Download Word or Print. Download a fresh copy after changes. Edits made in Word do not update the app.',
      'In the live Windows app, choose Email report, enter an approved recipient and select Open Outlook draft. Check the attachment and routing instructions before sending. The demo only previews email.'],
    ['Daily SITREP and statistics','Open the daily SITREP on the register. Check medical and dental totals and follow-ups. Enter the morning and evening fridge and logger temperatures for medication and bloods. Review the email before sending.','Use the report archive for earlier days. Open Statistics to filter activity by date or company and compare months.','In Statistics, open Symptoms or Diagnoses. Choose a term to review monthly visits and recorded medication quantities. Each visit counts once per term. Avoid adding totals across terms or combining prescribed and used amounts. Check unmatched visits and stock on hand before ordering.','For stock planning, choose Statistics → Medications. Select a date range or the last 3, 6 or 12 complete months. Search by medicine, strength or unit and open a row for monthly quantities and totals. Each average includes months without recorded quantities. Check for gaps in coverage and keep used and prescribed amounts separate.'],
    ['Company records and staff access','Use Companies to find patients by employer. Managers and admins can open company details, maintain contacts, archive or restore companies and delete unused companies. Anyone can edit the document requirements above.','Use your own PIN. Save your work and choose Switch staff before handing over the PC or stepping away. Managers and admins can review activity in the audit.']
  ]
  const management=canManageCompanies()?[
    ['Daily review and handover',
      'On Patient register, review company alerts and incomplete files. Open each missing item and check it against the source record. Check Calendar for follow-ups due today.',
      'In Today’s SITREP, check the separate medical and dental totals. Follow-ups are already included in each total. Check AM and PM fridge and logger readings for medication and bloods.',
      'Choose Email SITREP, review the date, readings and recipient, then send the draft in Outlook. Use Search archive to check an earlier day. Hand over unresolved items and choose Switch staff.'],
    ['Complete a new company profile',
      'Choose Complete company details on the register alert. Save an office or contact phone number or email to clear the alert. Saving only a name or document instructions leaves it open.',
      'In Companies, expand the company and choose Edit company. Edit Company name or Full company name. Staff see both names in the patient form. The original register code keeps past visits and numbering linked. Check the billing address. Use ＋ Add contact for each person and tick Manager, Reports or Invoices as applicable. Choose Save company.',
      'These roles identify recipients for reference. They do not change automatic email addresses. To retire a company with visits, choose Archive. To reactivate it, filter by Archived and choose Restore. Only unused companies can be deleted.'],
    ['Check document requirements and referrals',
      'Select the company at the top of this manual. Verify its current instructions and authorised recipients before sharing records. Any staff member can edit requirements. Review changes in Activity audit.',
      'Match each attachment to the patient, MSS number and visit date. Check the scans are legible, the required reports are present and any ROMIF omission is authorised.',
      'If the instructions require the project manager to forward records, verify the client address and use the approved secure channel. Check whether a referral requires a separate medical report. Forwarding to the client is a manual step.'],
    ['Manage laboratory tests and radiology exams',
      'Open Test & exam lists beside Staff access. Choose Laboratory, X-ray or Ultrasound. Enter one name and choose Add. For radiology, enter just the body area or exam name. The app adds the imaging type.',
      'Search the current list, select Remove beside an option and confirm. Existing visits and statistics keep the recorded wording. To restore an option, add the same name again.',
      'Changes are shared with all staff and recorded in Activity audit. Reopen the selection window after a change. Other procedures on a visit is for one-off entries.'],
    ['Add staff, reset a PIN or remove access',
      'Open Staff access → Add staff member. Enter the person’s display name, choose Staff, enter a unique four-digit PIN twice and select Save PIN. Each person should use their own account.',
      'Verify the person’s identity before using Reset PIN. Choose Disable when someone leaves. This revokes access and retains their audit history. Use Enable with new PIN to restore access.',
      'Only an admin can create, disable or reset a Manager account. Use Change PIN for your own PIN. The Windows app has no built-in recovery for a forgotten administrator PIN.'],
    ['Investigate a change in Activity audit',
      'Open Activity audit. Enter a patient name, PAT or MSS number, staff name or company and choose Search activity. Check the time, desk, user and action.',
      'To check document removals, search for Removed document, a filename or a patient number. Check the visit date, staff member, reason and whether reviewed results were removed.',
      'For a corrected visit, compare Original and Changed to for each field and read the reason. Check the MSS number and visit date because follow-ups share the same MSS number.',
      'If a correction is needed, verify it against the source, open the visit and choose Edit. Explain the correction when saving. Keep the audit private and lock the screen when finished.'],
    ['Compare months and prepare annual figures',
      'In Statistics, set the company or other filters. Under Monthly comparison, select Baseline month and Comparison month. Change shows the comparison count minus the baseline.',
      'For Yearly & custom, select the activity and choose Calendar year, Last 12 months or Choose months. Tick individual months and switch years to include more. Each month is compared with the same month a year earlier.',
      'Check for incomplete months and missing records before reporting a trend. A dash in Change % means the earlier count was zero. Unique patients count once across the selected period, so monthly counts may not add up to the total.'],
    ['Resolve a missing medication email',
      'Check the visit for missing details and confirm that medication names, strengths and quantities were entered under Medications. Free-text notes alone do not trigger a summary. Changes after submission produce numbered updates with the edit reason.',
      'If Check medication emails appears, open the item. Match the MSS number, date and update reference against the clinic PC’s Outlook Outbox and Sent Items.',
      'Choose Mark submitted only if you verified that Outlook accepted the message. Use Retry email only after confirming it was never submitted. If unsure, investigate before retrying to avoid duplicates. Check for delivery failures separately.'],
    ['Link duplicate patient files safely',
      'Verify identity using multiple details such as date of birth and contact information. A similar name alone is insufficient. If uncertain, keep the files separate.',
      'Open the file whose PAT number and personal details should remain. Choose Link another file, find the duplicate and check both histories. Enter the reason and confirm only when certain.',
      'The visits move to the retained file. The old PAT number stays searchable. Linking cannot be undone in the app.'],
    ['Quality and updates','Quality control flags possible discrepancies. Open the affected visits to review, or acknowledge with an explanation. Reopen a finding if required. These checks do not edit or renumber visits. App updates checks local signed packages. Follow the Windows release and rollback procedures in README.md.'],
    ['Document recognition','Open Statistics, then Management. Visit filters apply. Each attached document contributes its latest confirmed review since version 1.4. The correction rate covers selected suggested measurements and appended handwriting suggestions. Term counts cover a fixed vocabulary of changes at line review. Later edits in the visit are excluded. Use a sample of original documents to check accuracy independently.'],
    ['Management statistics','Open Statistics and choose Management. Use filters for the report period, then Print / Save PDF. Returns use the preceding matching visit for each PAT file. The forecast and activity prompts use the three months before the end month. Check coverage before relying on either.'],
    ['Check OneDrive backups on Windows',
      'Open Backups or Backup alert. Verify the clinic PC’s approved OneDrive destination, last local backup time and filename. Use Back up now if needed.',
      'Check OneDrive sync separately. A local copy may still be waiting to upload. If the register will be closed, run Enable hourly backups.cmd once under the clinic Windows account to schedule backups.',
      'If backups fail, check the destination, free space and OneDrive status. Ask IT for help before restoring. Keep the original Windows profile and live register intact.'],
    ['Connect the manager PC or recover from a Wi-Fi interruption',
      'For paired PCs, run Start clinic host.cmd on the clinic PC and Connect manager.cmd on the manager PC. Keep the host running. Start Register.cmd opens a standalone register, which does not synchronise separate databases.',
      'Check the connection time. Close open dialogs or leave a filter field to allow refresh. If the same patient was edited elsewhere, review your draft before reopening the saved record.',
      'If disconnected, pause data entry. Reconnect and check the latest visit and MSS number before retrying a save. There is no offline queue. Outlook drafts open on the initiating PC. The clinic PC handles follow-up appointments, medication emails and backups.']
  ]:[]
  let index=0
  const topicList=items=>items.map(([title,...steps])=>
    '<details '+(opened.includes(index++)?'open':'')+'><summary>'+esc(title)+'</summary><ol>'+
    steps.map(step=>'<li>'+esc(step)+'</li>').join('')+'</ol></details>').join('')
  page(head('User manual')+'<section class="manual"><h2>Document requirements</h2>'+
    (names.length?'<label>Company<select id="guideCompany">'+groups+'</select></label><div id="guideText" class="guide-text"></div><button type="button" id="editGuide">Edit requirements</button>':'<p>Add a company to record its requirements.</p>')+
    '</section><div id="manualTopics"><label>Find a topic<input type="search" id="topicSearch" placeholder="Search the manual" autocomplete="off"></label>'+
    '<p id="noTopics" role="status" hidden>No matching topics. Try a different word.</p>'+
    (management.length?'<section id="managerGuide" class="manual"><h2>Manager and admin guide</h2>'+
      (db.practice||db.demo?'<p>Outlook, backup and shared PC instructions describe the live Windows app.</p>':'')+topicList(management)+'</section>':'')+
    '<section class="manual"><h2>Using the register</h2>'+topicList(topics)+'</section></div>','manual')
  const search=$('#topicSearch')
  search.oninput=()=>{
    const terms=search.value.trim().toLowerCase().split(/\s+/)
    const groups=main.querySelectorAll('#manualTopics section')
    for(const group of groups){
      for(const item of group.querySelectorAll('details')){
        const content=item.textContent.toLowerCase()
        item.hidden=!terms.every(term=>content.includes(term))
      }
      group.hidden=!group.querySelector('details:not([hidden])')
    }
    $('#noTopics').hidden=[...groups].some(group=>!group.hidden)
  }
  const select=$('#guideCompany')
  if(!select)return
  if(names.includes(selected))select.value=selected
  else if(!selected&&names.includes('SLS')&&!profileFor('SLS').archived)select.value='SLS'
  function show(){
    $('#guideText').textContent=requirementsFor(select.value)||'No document requirements recorded. Check with the project manager.'
  }
  select.onchange=show
  show()
  $('#editGuide').onclick=()=>{
    const company=select.value
    modal('<h2>'+esc(companyLabel(company))+'</h2><label>Document requirements<textarea id="guideEdit" rows="9" maxlength="6000"></textarea></label><p>All staff can read and edit these instructions. Leave out patient details. Changes are recorded in the audit.</p><div class="actions">'+btn('close','Cancel')+'<button type="button" id="saveGuide" class="primary">Save requirements</button></div>')
    const input=$('#guideEdit')
    input.value=requirementsFor(company)
    input.focus()
    $('#saveGuide').onclick=async e=>{
      const button=e.currentTarget,text=input.value.trim()
      if(text===requirementsFor(company))return dialog.close()
      if(!text&&!confirm('Clear document requirements for '+company+'?'))return
      button.disabled=true
      try{
        await api('requirements',JSON.stringify({company,text}))
        dialog.close()
        show()
        notice('Document requirements saved.')
      }catch(err){fail(err)}finally{button.disabled=false}
    }
  }
}
function companyOptions(value='',editing=false){
  const companies=companyNames()
  const known=companies.get(companyKey(value))
  const options=[...companies.values()].filter(x=>!profileFor(x).archived||(editing&&x===known)).sort(byCompanyLabel)
  return `
    <option value="">Select company…</option>
    <option value=" ">＋ Add new company</option>
    ${options.map(x=>`<option value="${esc(x)}" ${known===x?'selected':''}>${esc(companyLabel(x))}${profileFor(x).archived?' (archived)':''}</option>`).join('')}
    `
}
function companyField(value='',editing=false){
  const known=companyNames().get(companyKey(value))
  return `<div><label>Company *<select id="companyChoice" required>${companyOptions(value,editing)}</select></label>
    <div id="companyEntry" hidden><label>New company name<input name="company" required value="${esc(known||value)}"></label>
    <small>Saving this visit adds the company to the list.</small></div><details id="visitGuide" hidden><summary>Document requirements</summary><div class="guide-text"></div></details></div>`
}
const isSLS=company=>company?.trim().toUpperCase()==='SLS'

const personalFields=[...Object.keys(contactFields),'allergies','firstName','lastName','dob','gender','email','phone','country']
function reasonInput(id){
  return '<label>Reason for edit (required)<textarea required maxlength="500" name="editReason" id="'+id+'" placeholder="Example: Incorrect spelling of name"></textarea></label><small>Visible to managers and administrators in the audit. Avoid repeating confidential details.</small>'
}
function checkReason(value){
  if(!value||value.length>500||!/[\p{L}\p{N}]/u.test(value))throw Error('Explain why you are editing this record (up to 500 characters).')
  return value.trim()
}
function readReason(id){
  const input=$('#'+id)
  if(!input||input.disabled)return ''
  try{return checkReason(input.value)}catch(e){input.focus();throw e}
}
const medNameKey=name=>name.trim().replace(/\s+/g,' ').toLowerCase()
const medKey=r=>JSON.stringify([medNameKey(r.name),r.strength.toLowerCase().replace(/\s/g,'').replaceAll('µ','μ')])
function medicationCatalogue(){
  const unique=new Map()
  const source=db.medicationCatalogue??db.visits.flatMap(v=>v.medications||[])
  for(const {name,strength} of source)if(name&&strength)unique.set(medKey({name,strength}),{name,strength})
  return [...unique.values()]
}
function medicationChoices(){
  const rows=stockedMedicines.map(([ref,name,strength])=>({ref,name,strength}))
  const existing=new Set(rows.map(medKey))
  for(const entry of medicationCatalogue())if(!existing.has(medKey(entry)))rows.push(entry)
  return rows.sort((a,b)=>a.name.localeCompare(b.name)||a.strength.localeCompare(b.strength,undefined,{numeric:true}))
}
function saveDemoMedicines(rows){
  const entries=new Map(medicationCatalogue().map(r=>[medKey(r),r]))
  for(const {name,strength} of rows)if(strength)entries.set(medKey({name,strength}),{name,strength})
  db.medicationCatalogue=[...entries.values()]
  sessionStorage.setItem('demoMedicines',JSON.stringify(db.medicationCatalogue))
}
function importMedicineList(){
  if(!canManageCompanies())return
  modal('<div class="row"><h2>Medication list</h2>'+btn('close','Close')+'</div>'+
    '<p>Copy two columns from Excel without headings. Put the medication name first and the labelled strength with units second. Use one row per strength. Do not include patient details or quantities.</p>'+
    '<label>Paste medications<textarea id="medPaste" rows="5" placeholder="Medication name&#9;Strength"></textarea></label>'+
    '<button id="reviewMeds">Review list</button><div id="medPreview"></div>')
  const paste=$('#medPaste'),preview=$('#medPreview')
  paste.oninput=()=>{preview.replaceChildren();dialog.querySelector('[role=alert]').textContent=''}
  $('#reviewMeds').onclick=()=>{
    const known=new Set(medicationChoices().map(medKey)),rows=[],invalid=[]
    let duplicates=0
    const lines=paste.value.split(/\r?\n/)
    for(const [i,line] of lines.entries()){
      if(!line.trim())continue
      const cells=line.split('\t').map(s=>s.trim().replace(/\s+/g,' '))
      const [name,strength]=cells
      if(cells.length!==2||!name||name.length>120||!validMedStrength(strength)){invalid.push(i+1);continue}
      const item={name,strength},key=medKey(item)
      if(known.has(key)){duplicates++;continue}
      known.add(key)
      rows.push(item)
    }
    preview.innerHTML='<p>'+rows.length+' new · '+duplicates+' already listed or repeated</p>'
    if(invalid.length){preview.innerHTML+='<p>Check names and strengths on lines '+invalid.join(', ')+'. Correct these lines before importing.</p>';return}
    if(!rows.length||rows.length>2000){preview.innerHTML+='<p>Enter 1 to 2000 new entries.</p>';return}
    preview.innerHTML+='<div class="clinic-table">'+table(['Medication','Strength'],rows.map(r=>[esc(r.name),esc(r.strength)]))+'</div>'+
      '<label><input id="verifyMeds" type="checkbox"> I checked each name and strength against the stock list.</label><button id="saveMeds" class="primary" disabled>Add to medication list</button>'
    const save=$('#saveMeds')
    $('#verifyMeds').onchange=e=>save.disabled=!e.target.checked
    save.onclick=async()=>{
      save.disabled=paste.disabled=$('#reviewMeds').disabled=$('#verifyMeds').disabled=true
      try{
        if(db.demo){saveDemoMedicines(rows);noteView('Imported medications',rows.length+' entries')}
        else await api('medication-list',JSON.stringify(rows))
        dialog.close()
        notice('Added '+rows.length+' medication and strength combinations.')
      }catch(e){fail(e)}finally{save.disabled=paste.disabled=$('#reviewMeds').disabled=$('#verifyMeds').disabled=false}
    }
  }
}
function validMedStrength(value){
  return !!value&&value.length<=80&&/[1-9]/.test(value)&&/[a-zA-Zµμ%]/.test(value)&&!value.startsWith('-')
}
function medicationLabel(row){
  return row.name+' · '+(row.strength||'Strength not recorded')
}
function medicationText(rows=[]){
  return rows.map(r=>medicationLabel(r)+' — '+[r.used&&'Used: '+r.used+' '+r.unit,r.prescribed&&'Prescribed: '+r.prescribed+' '+r.unit].filter(Boolean).join(' · ')).join('\n')
}
function initMedications(values){
  const form=$('form'),box=$('.treatment-options [value="Medications"]'),panel=$('#medPanel')
  form.medications=values.medications||[]
  function refresh(){
    panel.hidden=!box.checked
    panel.querySelector('p').textContent=medicationText(form.medications)||'No medication details recorded.'
    panel.querySelector('button').textContent=form.medications.length?'Edit medications':'Add medications'
  }
  function open(initial=false){
    modal('<div class="med-picker"><h2>Medications</h2>'+allergyNotice(form.elements.allergies.value)+(values.allergies&&values.allergies!==form.elements.allergies.value?'<small>Previously recorded</small>'+allergyNotice(values.allergies):'')+'<p>Search by name, strength or product reference. Check the strength against the label. New names and strengths become shared choices when you save the visit. Record the quantity used, prescribed or both. Add a separate row for each strength.</p>'+
      '<datalist id="medUnits">'+['tablets','capsules','mL','mg','g','vials','ampoules','sachets','bottles','tubes'].map(u=>'<option value="'+u+'"></option>').join('')+'</datalist>'+
      (db.practice?'<p>Practice only · No email will be sent.</p>':'<p>Once this visit is complete, the clinic PC automatically emails the manager at '+managerEmail+'. Medication changes after submission automatically send the previous and revised lists and your edit reason to the manager.</p>')+
    '<div id="medRows"></div><button type="button" id="medAdd">＋ Add medication</button>'+
      '<div class="actions">'+btn('close','Cancel')+'<button type="button" class="primary" id="medApply">Apply medications</button></div></div>')
    let applied=false
    dialog.addEventListener('close',()=>{
      if(initial&&!applied){box.checked=false;refresh()}
    },{once:true})
    const list=$('#medRows'),choices=medicationChoices()
    function add(r={}){
      const row=document.createElement('fieldset')
      row.innerHTML='<legend>Medication</legend><label>Search by name or strength<input class="med-search" type="search" autocomplete="off" placeholder="Search medications"></label><div class="med-matches"></div><select aria-label="Medication" required></select>'+
        '<small class="med-verification" hidden>Strength missing or unclear in the stock file. Verify the product and strength on its packaging before entering it.</small>'+
        '<label class="custom-med">Medication name<input maxlength="120" autocomplete="off"></label>'+
        '<label class="med-strength">Strength (required)<input class="strength" required maxlength="80" autocomplete="off" placeholder="e.g. 500 mg, 250 mg/5 mL or 1%"></label>'+
        '<div class="med-amounts">'+['Used','Prescribed'].map(k=>'<label>'+k+'<input class="'+k.toLowerCase()+'" type="text" inputmode="decimal" maxlength="16" placeholder="Qty"></label>').join('')+
        '<label>Quantity unit<input class="unit" list="medUnits" maxlength="32" placeholder="e.g. tablets" required></label></div>'+
        '<button type="button" class="link remove-med">Remove</button>'
      list.append(row)
      const select=row.querySelector('select'),other=row.querySelector('.custom-med')
      const search=row.querySelector('.med-search'),strength=row.querySelector('.strength'),manual=other.querySelector('input')
      const matches=row.querySelector('.med-matches')
      function toggle(){
        row.querySelector('.med-verification').hidden=!select.value||select.value==='other'||!!choices[select.value].strength
        other.hidden=select.value!=='other'
        manual.disabled=other.hidden
        manual.required=!other.hidden
      }
      function options(){
        const q=search.value.toLowerCase().trim().split(/\s+/)
        select.replaceChildren(new Option('Select medication',''))
        matches.replaceChildren()
        let count=0
        choices.forEach(({ref,name,strength},index)=>{
          const label=name+' · '+(strength||'Verify strength')+(ref?' · '+ref:'')
          const alias=name.startsWith('Amoxicillin + Clavulanic Acid')?' augmentin':''
          const text=label.toLowerCase()+alias
          if(!q.every(t=>text.includes(t)||text.replace(/\s/g,'').includes(t)))return
          const option=new Option(label,String(index))
          select.add(option)
          if(search.value.trim()&&count<6){
            const button=document.createElement('button')
            button.type='button';button.className='link';button.textContent=label
            button.onclick=()=>{select.value=option.value;select.onchange();row.querySelector('.used').focus()}
            matches.append(button)
          }
          count++
        })
        select.add(new Option('Other (type name)','other'))
        if(!count)matches.textContent='No match. Choose Other to enter a new medication.'
      }
      options()
      const index=choices.findIndex(x=>x.name===r.name&&x.strength===(r.strength||''))
      select.value=!r.name?'':index>=0?String(index):'other'
      manual.value=r.name||''
      toggle()
      search.oninput=()=>{options();strength.value='';manual.value='';toggle()}
      select.onchange=()=>{
        const selected=select.value&&choices[select.value]
        strength.value=selected?.strength||''
        matches.replaceChildren()
        toggle()
        if(!other.hidden){manual.value=search.value.trim().slice(0,120);manual.focus()}
        search.value=''
        const key=select.value
        options()
        select.value=key
      }
      for(const key of ['strength','used','prescribed','unit'])row.querySelector('.'+key).value=r[key]||''
      row.querySelector('.remove-med').onclick=()=>{row.remove();if(!list.children.length)add()}
      return search
    }
    if(form.medications.length)form.medications.forEach(add)
    else add()
    $('#medAdd').onclick=()=>add().focus()
    $('#medApply').onclick=()=>{
      const rows=[]
      function error(el,message){
        el.focus()
        el.setCustomValidity(message)
        el.reportValidity()
        el.setCustomValidity('')
      }
      for(const row of list.children){
        const select=row.querySelector('select')
        const name=select.value==='other'?row.querySelector('.custom-med input'):select
        if(!name.value.trim())return error(name,'Select or enter a medication.')
        const strengthField=row.querySelector('.strength')
        const strength=strengthField.value.trim().replace(/\s+/g,' ')
        if(!validMedStrength(strength)){
          return error(strengthField,'Enter the strength with its unit, for example 500 mg.')
        }
        const item={name:select.value==='other'?name.value.trim().replace(/\s+/g,' '):choices[select.value].name,strength}
        for(const key of ['used','prescribed']){
          const input=row.querySelector('.'+key)
          const value=input.value.trim().replace(',','.')
          if(value&&(!/^\d+(\.\d+)?$/.test(value)||Number(value)<=0))return error(input,'Enter a positive quantity.')
          item[key]=value
        }
        if(!item.used&&!item.prescribed)return error(row.querySelector('.used'),'Enter a quantity used or prescribed.')
        const unit=row.querySelector('.unit')
        if(!unit.value.trim())return error(unit,'Enter a unit for the quantity.')
        item.unit=unit.value.trim()
        rows.push(item)
      }
      applied=true
      form.medications=rows
      box.checked=true
      refresh()
      dialog.close()
    }
    dialog.scrollTop=0
  }
  box.onchange=()=>{
    if(box.checked){
      open(true)
    }else{
      if(form.medications.length&&!confirm('Remove the medication entries from this visit draft?'))box.checked=true
      else form.medications=[]
      refresh()
    }
  }
  panel.querySelector('button').onclick=()=>open()
  refresh()
}
const treatmentOptions=['Consult','Medications','Wound care','IV','Dressings']
function treatmentField(values){
  const selected=(values.treatmentChoices||'').split('; ')
  return '<fieldset class="treatment-group"><legend>Treatment, medications &amp; advice</legend>'+
    '<div class="treatment-options">'+treatmentOptions.map(option=>
      '<label><input type="checkbox" value="'+option+'" '+(selected.includes(option)?'checked':'')+'>'+option+'</label>').join('')+
    '</div><div id="medPanel" hidden><p></p><button type="button"></button></div><label>Other treatments, medication details or advice<textarea name="treatment" placeholder="Type any additional treatment, medication or advice here">'+esc(values.treatment)+'</textarea></label></fieldset>'
}
// The searchable catalogue is separate from visit notes and imported records.
const symptomTerms=[
  'Abdominal pain','Back pain','Chest pain','Cough','Diarrhoea|diarrhea loose stool','Dizziness','Fever','Headache','Nausea','Shortness of breath|dyspnoea dyspnea breathlessness','Sore throat','Tooth pain|toothache','Vomiting',
  'Abdominal bloating','Allergic reaction','Ankle pain','Anxiety','Arm pain','Bleeding gums','Blood in stool','Blood in urine|haematuria hematuria','Blurred vision','Burn','Chills','Constipation','Dental swelling','Difficulty swallowing','Ear pain|earache','Eye pain','Eye redness','Facial swelling','Fainting|syncope','Fatigue|tiredness','Flank pain','Foot pain','Gum pain','Hand pain','Hearing loss','Heartburn','Hip pain','Itching|pruritus','Joint pain','Knee pain','Leg pain','Loss of appetite','Loss of consciousness','Low back pain','Mouth ulcer','Muscle pain|myalgia','Nasal congestion','Neck pain','Nosebleed|epistaxis','Numbness','Painful urination|dysuria','Palpitations','Pelvic pain','Rash','Runny nose','Seizure','Shoulder pain','Skin swelling','Sneezing','Tooth sensitivity','Urinary frequency','Vaginal bleeding','Weakness','Weight loss','Wheezing','Wound','Wrist pain','Hand injury','Gum discomfort'
].map(s=>s.split('|'))
// Selected WHO ICD-10 categories and subcategories. Never infer a code from symptoms.
const diagnosisTerms=[
  ['Acute nasopharyngitis','J00','common cold'],['Acute upper respiratory infection, unspecified','J06.9','urti uri'],
  ['Acute pharyngitis, unspecified','J02.9','sore throat'],['Acute tonsillitis, unspecified','J03.9'],
  ['Acute bronchitis, unspecified','J20.9'],['Pneumonia, unspecified organism','J18.9'],
  ['Asthma, unspecified','J45.9'],['Allergic rhinitis, unspecified','J30.4'],
  ['Essential (primary) hypertension','I10','high blood pressure htn'],['Type 2 diabetes mellitus without complications','E11.9','t2dm'],
  ['Migraine, unspecified','G43.9'],['Tension-type headache','G44.2'],
  ['Gastritis, unspecified','K29.7'],['Gastro-oesophageal reflux disease without oesophagitis','K21.9','gerd gord'],
  ['Constipation','K59.0'],['Irritable bowel syndrome without diarrhoea','K58.9','ibs'],
  ['Urinary tract infection, site not specified','N39.0','uti'],['Acute cystitis','N30.0'],
  ['Malaria, unspecified','B54'],['Typhoid fever','A01.0'],['Scabies','B86'],
  ['Dermatitis, unspecified','L30.9'],['Conjunctivitis, unspecified','H10.9'],
  ['Otitis media, unspecified','H66.9'],['Low back pain','M54.5'],
  ['Dental caries, unspecified','K02.9'],['Pulpitis','K04.0'],['Periapical abscess without sinus','K04.7','dental abscess'],
  ['Acute gingivitis','K05.0'],['Chronic gingivitis','K05.1'],['Chronic periodontitis','K05.3'],
  ['Gastroenteritis'],['Dehydration'],['Muscle strain'],['Ankle sprain'],['Wound infection'],['Viral illness'],['Respiratory infection'],['Tension headache'],['Dental caries'],['Soft tissue injury'],['Gingivitis'],['Sprain'],['Hypertension'],['Gastritis'],['Asthma'],['Migraine'],['Pneumonia'],['Malaria'],['Diabetes mellitus']
]
const termKey=s=>s.trim().replace(/\s+/g,' ').toLowerCase()
const symptomChoices=()=>symptomTerms.concat((db.symptomTerms||[]).map(x=>[x]))
// Keep compound names intact and also recognise a symptom added after a conjunction.
function symptomParts(text){
  const parts=text.split(/[;\n]/)
  for(const match of text.matchAll(/(?:,\s*|\b(?:and|with)\s+)/gi)){
    const start=match.index+match[0].length
    parts.push(text.slice(start,start+121).split(/[;\n]/,1)[0])
  }
  return parts
}
function clinicalField(symptom,field){
  return '<div class="clinical-entry">'+(symptom?
    '<label>Search symptoms<input id="symptomSearch" type="search" placeholder="e.g. abdominal pain" autocomplete="off"></label><div class="term-list" id="symptomList" hidden></div>'+
    field+'<small>Add only symptom names to the shared list. Enter duration and patient details in Chief complaint.</small><div id="pendingSymptoms"></div>':
    field+'<div class="term-list" id="diagnosisList" hidden></div><small>Search by diagnosis or ICD-10 code. Enter one diagnosis per line. Verify codes before use.</small><div id="rememberTerms"></div>')+'</div>'
}
function initClinicalFields(values){
  const form=$('form'),{complaint,diagnosis}=form.elements
  const search=$('#symptomSearch'),symptoms=$('#symptomList'),results=$('#diagnosisList')
  const keyOf=s=>norm(s).replace(/ /g,'')
  function matches(rows,q){
    const words=norm(q).split(' ')
    return rows.filter(row=>{
      const text=norm(row.join(' '))
      return words.every(w=>text.includes(w))||keyOf(row[1]||'').includes(keyOf(q))
    }).sort((a,b)=>Number(norm(b[0]).startsWith(norm(q)))-Number(norm(a[0]).startsWith(norm(q))))
  }
  function option(list,label,apply){
    const b=document.createElement('button')
    b.type='button'
    b.textContent=label
    b.onclick=apply
    list.append(b)
  }
  function navigation(input,list){
    input.addEventListener('keydown',e=>{
      if(e.isComposing)return
      if(e.key==='Escape'&&!list.hidden){list.hidden=true;e.preventDefault()}
      if(e.key==='ArrowDown'&&!list.hidden&&list.querySelector('button')){
        e.preventDefault()
        list.querySelector('button').focus()
      }
      if(input===search&&e.key==='Enter'){
        e.preventDefault()
        if(!list.hidden&&search.value.trim())list.querySelector('button')?.focus()
      }
    })
    list.onkeydown=e=>{
      if(e.key==='Escape'){input.focus();list.hidden=true}
      if(['ArrowDown','ArrowUp'].includes(e.key)){
        e.preventDefault()
        const next=e.key==='ArrowDown'?e.target.nextElementSibling:e.target.previousElementSibling
        if(next)next.focus()
        else if(e.key==='ArrowUp')input.focus()
      }
    }
    input.closest('.clinical-entry').addEventListener('focusout',()=>{
      setTimeout(()=>{if(document.activeElement!==input&&!list.contains(document.activeElement))list.hidden=true},0)
    })
  }
  const appendSymptom=symptomAppender()
  const pending=new Set(values.newSymptomTerms||[])
  form.symptomChoices=()=>{
    const entries=symptomParts(complaint.value).map(termKey)
    return [...pending].filter(label=>{
      const key=termKey(label)
      return entries.some(line=>line===key||(line.startsWith(key)&&/[\s,.:()–—]/.test(line.charAt(key.length))))
    })
  }
  function reviewSymptoms(){
    const panel=$('#pendingSymptoms')
    panel.replaceChildren()
    for(const label of form.symptomChoices()){
      option(panel,'Remove “'+label+'” from sharing',()=>{pending.delete(label);reviewSymptoms()})
    }
    if(panel.childElementCount)panel.prepend('Saving this visit adds these symptoms for all staff. ')
  }
  complaint.addEventListener('input',reviewSymptoms)
  reviewSymptoms()
  navigation(search,symptoms)
  navigation(diagnosis,results)
  search.onfocus=search.oninput=()=>{
    const q=search.value.trim()
    search.setCustomValidity(q?'Select a symptom or clear the search before saving.':'')
    symptoms.replaceChildren()
    symptoms.hidden=false
    const add=term=>{
      complaint.value=appendSymptom(complaint.value,term)+' '
      search.value=''
      search.setCustomValidity('')
      symptoms.hidden=true
      complaint.focus()
      complaint.setSelectionRange(complaint.value.length,complaint.value.length)
      complaint.dispatchEvent(new Event('input',{bubbles:true}))
    }
    const name=q.replace(/\s+/g,' ')
    const available=symptomChoices().concat([...pending].map(x=>[x]))
    const found=matches(available,q)
    const isNew=name&&!found.some(([label])=>termKey(label)===termKey(name))
    if(isNew&&name.length<=120&&/\p{L}/u.test(name)&&!/[;<>@]/.test(name)){
      option(symptoms,'Add “'+name+'” to symptom list',()=>{pending.add(name);add(name)})
    }
    for(const [name] of found)option(symptoms,name,()=>add(name))
    if(isNew)option(symptoms,'Use “'+q+'” for this visit only',()=>add(q))
  }
  const original=edit?db.visits.find(v=>v.id===edit)?.diagnosis||'':''
  const excluded=new Set(values.privateTerms||[])
  const privateLines=new Set()
  const terms=()=>diagnosisTerms.concat((db.diagnosisTerms||[]).map(x=>[x]))
  function remember(){
    const area=$('#rememberTerms')
    area.replaceChildren()
    const known=new Set(original.split('\n').map(termKey))
    for(const [name,code] of terms()){
      known.add(termKey(name))
      if(code)known.add(termKey(name+' ['+code+']'))
    }
    form.newTerms=[]
    for(const [index,line] of diagnosis.value.split('\n').entries()){
      const name=line.trim().replace(/\s+/g,' '),key=termKey(name)
      if(!name||known.has(key))continue
      known.add(key)
      if(name.length>120||!/[\p{L}]/u.test(name)||/[<>@]/.test(name)){
        area.append(document.createTextNode('This line stays in the visit only. '))
        continue
      }
      form.newTerms.push(name)
      const label=document.createElement('label'),check=document.createElement('input')
      check.type='checkbox'
      if(privateLines.has(index))excluded.add(key)
      check.checked=!excluded.has(key)
      check.onchange=()=>{
        if(check.checked){excluded.delete(key);privateLines.delete(index)}
        else{excluded.add(key);privateLines.add(index)}
      }
      label.append(check,document.createTextNode('Remember “'+name+'” for all staff'))
      area.append(label)
    }
    if(form.newTerms.length)area.append('Untick patient-specific text. Use Additional comments for visit notes.')
  }
  form.diagnosisChoices=()=>({newDiagnosisTerms:form.newTerms.filter(x=>!excluded.has(termKey(x))),privateTerms:[...excluded]})
  function suggest(){
    const text=diagnosis.value,pos=diagnosis.selectionStart
    const start=text.slice(0,pos).lastIndexOf('\n')+1,stop=text.indexOf('\n',pos)
    const end=stop<0?text.length:stop,q=text.slice(start,end).trim()
    const choose=value=>{
      diagnosis.setRangeText(value,start,end,'end')
      diagnosis.focus()
      diagnosis.dispatchEvent(new Event('input',{bubbles:true}))
      results.hidden=true
    }
    results.replaceChildren()
    for(const [label,code] of matches(terms(),q)){
      option(results,label,()=>choose(label))
      if(code)option(results,'Include '+code+' · '+label,()=>choose(label+' ['+code+']'))
    }
    results.hidden=!results.childElementCount
  }
  diagnosis.placeholder='Search diagnoses or type a new diagnosis'
  diagnosis.onfocus=diagnosis.onclick=suggest
  diagnosis.oninput=()=>{remember();suggest()}
  remember()
}
function form(pid='',eid='',fid='',prefill=null,resume=null){
  if(pid)noteView('Opened visit editor',db.patients[pid].patientNumber)
  patient=pid;edit=eid;parent=fid
  const vs=mine(pid), src=vs.find(v=>v.id===(eid||fid))||vs[0]||{}
  const initial=eid?src:{date:today(),arrival:new Date().toTimeString().slice(0,5),company:src.company,employee:src.employee,kind:fid?src.kind:'Medical',complaint:'',priority:'',admission:'No',surgery:'No',medevac:'No'}
  const person=db.patients[pid]
  const previous=fid?src:eid&&src.follow?vs.find(v=>v.id===(src.previousVisitId||src.appointmentId)):null
  const values={...initial,...prefill,...person}
  if(!isSLS(values.company))values.employee=''
  if(person){values.dob=person.dob||'';values.gender=person.gender||''}
  values.followRequired=values.followDate?'Yes':'No'
  if(person)Object.assign(values,patientNames(person,pid))
  const originalValues={...values}
  if(person)for(const k of Object.keys(contactFields))originalValues[k]=person[k]||''
  if(resume)Object.assign(values,prefill)
  const f=(k,o=null,t='text',r=false)=>field(k,values[k],o,t,r)
  const pick=k=>f(k,db.lists[k]||[],db.lists[k]?.length?'select':'list')
  const slot=key=>fileSlot(key,eid?src:null)
  const complaint=previous?
    '<h3>Chief complaint</h3>'+previousVisitSummary(previous)+
    clinicalField(true,field('complaint',values.complaint,null,'area',true,'Current condition and new symptoms')):
    clinicalField(true,f('complaint',null,'area',true))
  const withFiles=(content,key)=>'<div class="section-field">'+content+slot(key)+'</div>'
  const exam=k=>withFiles(examField(k,values[k]),k)
  page(head(eid?'Edit visit':fid?'Follow-up':pid?'New Visit':'New patient',btn('cancel','Cancel'))+
    '<form autocomplete="off"><section><h2>Patient details</h2>'+(person?tag(patientRef(person)):'<p>A permanent patient number is assigned when you save.</p>')+(pid?'<p>Name, birth date, gender, country and contact details apply to every visit in this file. Company and SLS company number apply to this visit.</p>':'')+
    grid(f('firstName',null,'text',true),f('lastName'))+
    grid(field('dob',values.dob,null,'date',false,'Date of birth'),'<label><span id="ageLabel">Age today (years)</span><input id="age" type="text" inputmode="numeric" maxlength="3" pattern="[0-9]{1,3}" placeholder="If birth date unknown" aria-describedby="ageHint"><small id="ageHint"></small></label>',field('gender',['Male','Female'].includes(values.gender)?values.gender:'',['Male','Female'],'select',false,'Gender'))+
    grid(field('email',values.email,null,'email',false,'Email address'),field('phone',values.phone,null,'tel',false,'Phone number'))+
    grid(pick('country'),companyField(values.company,!!eid),'<div id="slsNumber" hidden>'+field('employee',values.employee,null,'text',false,'SLS company number')+'</div>')+
    contactEditor(values)+'<div id="visitAllergyStatus"></div>'+allergyEditor(values.allergies)+
    slot('romif')+'<div id="similar"></div></section><section><h2>Visit</h2><p id="number"></p>'+
    grid(f('date',null,'date',true),f('arrival'),f('discharge'),f('kind',kinds,'select',true),f('priority',['1','2','3','4']))+
    grid(withFiles(complaint,'notes'),withFiles(clinicalField(false,f('diagnosis',null,'area')),'report'))+
    grid(treatmentField(values))+'</section>'+examinationForm(values)+'<section><h2>Care team</h2>'+
    grid(pick('consultant'),pick('nurse'))+'</section><section><h2>Investigations & disposition</h2>'+
    grid(exam('lab'),exam('imaging'))+
    grid('<label>Lab follow-through<select name="labPending"><option value="">Automatic</option><option value="1" '+(values.labPending==='1'?'selected':'')+'>Results still pending</option><option value="0" '+(values.labPending==='0'?'selected':'')+'>Complete without report</option></select></label>', '<label>Sick leave days issued<input type="number" min="0" max="999" step="1" name="sickDays" value="'+esc(values.sickDays)+'"></label>')+grid(...['admission','surgery','medevac'].map(k=>withFiles(f(k,['Yes','No','N/A']),k)))+
    grid(withFiles(f('comments',null,'area'),'other'))+'</section><section><h2>Follow-up</h2>'+
    grid(field('followRequired',values.followRequired,['No','Yes'],'select',true,'Follow-up required?'),'<div id="dueEntry">'+field('followDate',values.followDate,null,'date',true,'Follow-up date')+'</div>')+
    '<p id="outlookHint">'+(db.practice?'Practice only. No Outlook appointment will be created.':'Saving adds a private all-day appointment with the patient name and MSS number to the default classic Outlook calendar. Check that the calendar is approved for patient information.')+'</p>'+'</section>'+
    (pid?'<section id="reasonBlock">'+reasonInput('visitReason')+(eid&&!db.practice&&db.medMail?.[eid]?'<p>If you change medications after the summary is sent, the manager will receive the medication changes and this reason by email.</p>':'')+'</section>':'')+'<p id="fileCount" role="status"></p><div class="actions"><button class="primary">Save visit</button>'+btn('cancel','Cancel')+'</div></form>','home','form')
  if(fid&&isScheduled(src)){
    $('form').dataset.booking=src.followDate
    $('#number').insertAdjacentHTML('afterend','<p>'+tag('Saving marks the '+displayDate(src.followDate)+' appointment attended')+'</p>')
  }
  if(eid&&(src.attendedVisit||src.missed)){
    $('form').elements.followRequired.disabled=true
    $('form').elements.followDate.readOnly=true
    $('#dueEntry input[type=text]').readOnly=true
    $('#dueEntry').insertAdjacentHTML('beforeend','<small>'+ (src.missed?'Did not attend. Reschedule in Calendar.':'Attended. Schedule another return on the follow-up visit.')+'</small>')
  }
  if(previous)$('form').elements.complaint.placeholder='How is the patient feeling today? Describe changes and any new symptoms.'
  bindAllergyChoice($('form').elements.allergies)
  bindVitals()
  initClinicalFields(values)
  initFiles(prefill?.staged||[])
  initMedications(values)
  initExamChoices()
  const el=$('form').elements
  const age=$('#age'),originalAge=estimatedAge(person)
  age.value=resume&&prefill.reportedAge!==undefined?prefill.reportedAge:person?originalAge:(prefill?.reportedAge||'')
  let manualAge=age.value
  function preview(){
    const exact=!!el.dob.value
    if(!age.readOnly)manualAge=age.value
    age.readOnly=exact
    if(exact)age.value=ageToday(el.dob.value)
    else if(age.value!==manualAge)age.value=manualAge
    const ageChanged=!exact&&manualAge!==originalAge
    $('#ageLabel').textContent=exact?'Age today (years)':'Estimated age today (years)'
    $('#ageHint').textContent=exact?'Calculated from date of birth.':
      !manualAge?'Enter whole years if the birth date is unknown.':
      ageChanged?'Estimate will be dated '+displayDate(today())+'.':
      'Based on age '+person.reportedAge+' recorded on '+displayDate(person.ageRecordedOn)+'.'

    if(person){
      const fullName=[el.firstName.value.trim(),el.lastName.value.trim()].filter(Boolean).join(' ')
      const changed=eid||ageChanged||fullName!==person.name||personalFields.some(k=>{
        if(k==='gender'&&!el[k].value&&!['Male','Female'].includes(values[k]))return false
        return el[k].value.trim()!==String(originalValues[k]||'')
      })
      $('#reasonBlock').hidden=el.editReason.disabled=!changed
    }
    const guide=$('#visitGuide')
    const instructions=requirementsFor(cleanCompany(el.company.value))
    guide.hidden=!instructions
    if(guide.lastElementChild.textContent!==instructions)guide.lastElementChild.textContent=instructions
    $('#slsNumber').hidden=el.employee.disabled=!isSLS(el.company.value)
    el.dob.max=el.date.value&&el.date.value<today()?el.date.value:today()
    const required=el.followRequired.value==='Yes'
    $('#dueEntry').hidden=!required
    $('#outlookHint').hidden=!required&&!initial.followDate
    if(!db.practice&&initial.followDate)$('#outlookHint').textContent=required?'Saving updates the private appointment in classic Outlook.':'Saving removes the linked Outlook appointment.'
    el.followDate.disabled=!required
    el.followDate.syncDisabled()
    el.followDate.min=el.date.value
    let day=el.date.value.replaceAll('-',''),s={SLS:'R',DOS:'E'}[el.company.value.trim().toUpperCase()]||''
    $('#number').textContent=eid||fid?src.number+' · '+(fid||src.follow?'Follow-up':'Initial visit')+' · Number stays fixed':
    'Next MSS number   MSS'+day+'.'+String((db.counters[day]||0)+1).padStart(2,'0')+s+(s&&el.kind.value==='Dental'?'D':'')
  }
  const choice=$('#companyChoice')
  function chooseCompany(changed){
    const adding=choice.value===' '
    $('#companyEntry').hidden=!adding
    if(!adding)el.company.value=choice.value
    else if(changed){el.company.value='';el.company.focus()}
    preview()
  }
  if(resume&&values.company&&!choice.value)choice.value=' '
  if(resume&&$('#visitReason'))$('#visitReason').value=prefill.editReason||''
  choice.onchange=()=>chooseCompany(true)
  chooseCompany(false)
  $('form').oninput=e=>{
    preview()
    if(e.target.value.trim())e.target.classList.remove('needs-detail')
    if(e.target.matches('.treatment-options input:checked'))el.treatment.classList.remove('needs-detail')
    if(el.consultant.value.trim()||el.nurse.value.trim())el.consultant.classList.remove('needs-detail')
  }
  $('form').onchange=preview
  if(!pid)el.firstName.oninput=el.lastName.oninput=()=>{
    const q=draft().name
    $('#similar').innerHTML=q.length>=3&&Object.values(db.patients).some(p=>matches(q,p))?'<p>Possible existing patient. '+btn('duplicates','Review matches','','link')+'</p>':''
  }
  $('form').onsubmit=e=>{e.preventDefault();submitVisit().catch(fail)}
  watchDraft(resume)
}
function draft(){
  const data=Object.fromEntries(new FormData($('form')))
  const age=$('#age')
  if(!data.dob&&age.value!==estimatedAge(db.patients[patient]))data.reportedAge=age.value
  if($('form').dataset.booking)data.bookingDate=$('form').dataset.booking
  data.newSymptomTerms=$('form').symptomChoices()
  Object.assign(data,$('form').diagnosisChoices())
  data.treatmentChoices=Array.from(document.querySelectorAll('.treatment-options input:checked'),box=>box.value).join('; ')
  data.medications=$('form').medications
  data.staged=$('form').staged
  data.name=[data.firstName.trim(),data.lastName.trim()].filter(Boolean).join(' ')
  return data
}
function duplicates(){
  let list=candidates(draft().name,'existing')
  if(!list)return false
  modal('<h2>Is this an existing patient?</h2><p>Choose a name to use that file, or confirm that this is a different person.</p>'+list+btn('close','Back')+' '+btn('separate','Create separate file','','primary'))
  return true
}
async function submitVisit(force=false,skipReminder=false){
  if(!patient&&!force&&duplicates())return
  const v=draft()
  delete v.privateTerms
  v.editReason=readReason('visitReason')
  v.company=cleanCompany(v.company)
  if(!v.company)throw Error('Enter a company name.')
  const typedKey=companyKey(v.company)
  const companies=companyNames()
  const known=companies.get(typedKey)||[...companies.values()].find(code=>companyAliases(code).includes(typedKey))
  if(known)v.company=known
  if(isSLS(v.company)&&!v.employee?.trim()&&!skipReminder){
    modal('<h2>Missing SLS company number</h2><p>Please enter the patient’s SLS company number. If it is unavailable, you can save now and add it later by editing the visit.</p><div class="actions">'+btn('enterNumber','Enter company number','','primary')+btn('skipNumber','Save without number',force?'separate':'')+'</div>')
    return
  }
  // Retain legacy employee numbers when editing a historical non-SLS visit.
  if(!isSLS(v.company)&&edit){
    const original=db.visits.find(x=>x.id===edit)
    if(cleanCompany(original.company).toUpperCase()===v.company.toUpperCase())v.employee=original.employee
  }
  if(window.saving)return
  if(v.staged.length){
    const target=uploadTarget()
    const changed=v.staged.filter(item=>item.confirmedFor!==target.key)
    if(changed.length)return reviewFiles(changed,()=>submitVisit(force,skipReminder))
  }
  window.saving=true
  try{
    const el=$('form')
    if(el.pending)await el.pending
    if(el.assignPatient)throw Error("Save this draft before submitting the visit.")
    if(el.record.rev)Object.assign(v,{workId:el.record.key,workRev:el.record.rev})
    await saveWithFiles({...v,id:edit,parent,pid:patient})
    if(db.demo&&v.workId)await work('draft','delete',{key:v.workId})
    el.record=null
  }
  finally{window.saving=false}
  historyPage(patient||db.visits.at(-1).pid)
  if(!reviewUploads(edit||db.visits.at(-1).id,v.staged.length))notice('Visit saved')
}
const procedureGroups=['Laboratory','X-ray','Ultrasound']
function procedureLists(){
  return db.procedureLists
}
function manageProcedures(){
  if(!['Admin','Manager'].includes(operator.role))throw Error('Only managers and administrators can change these lists.')
  let group='Laboratory',saving=false
  modal('<div class="procedure-editor"><div class="row"><h2>Test &amp; exam lists</h2>'+btn('close','Close')+'</div>'+
    '<p>Changes apply to all staff. Removing an option keeps existing visit records intact.</p>'+
    '<div class="procedure-tabs">'+procedureGroups.map(g=>'<button type="button" data-group="'+g+'">'+g+'</button>').join('')+'</div>'+
    '<label id="procedureLabel" for="procedureName"></label><div class="procedure-add"><input id="procedureName" maxlength="100" autocomplete="off"><button type="button" class="primary" id="procedureAdd">Add</button></div>'+
    '<div id="procedureStatus" role="status"></div><input id="procedureSearch" aria-label="Search current list" type="search" placeholder="Search current list">'+
    '<div id="procedureRows"></div></div>')
  const field=$('#procedureName'),search=$('#procedureSearch'),rows=$('#procedureRows'),status=$('#procedureStatus')
  const tabs=dialog.querySelectorAll('[data-group]')
  const alert=dialog.querySelector('[role=alert]')
  function draw(){
    const values=procedureLists()[group]
    const query=search.value.trim().toLowerCase()
    rows.replaceChildren()
    for(const name of values){
      if(!name.toLowerCase().includes(query))continue
      const row=document.createElement('div')
      row.innerHTML='<span>'+esc(name)+'</span><button type="button" class="remove-file-button">Remove</button>'
      row.querySelector('button').onclick=()=>{
        if(confirm('Remove “'+name+'” from the '+group+' list? Saved visits will keep this entry.'))save('remove',name)
      }
      rows.append(row)
    }
    if(!rows.childElementCount)rows.textContent=query?'No matching options.':'No options yet.'
  }
  function select(next){
    group=next
    for(const tab of tabs)tab.setAttribute('aria-pressed',String(tab.dataset.group===group))
    $('#procedureLabel').textContent=group==='Laboratory'?'New laboratory test':'New '+group+' exam'
    field.value=search.value=status.textContent=alert.textContent=''
    draw()
  }
  async function save(op,name){
    if(saving)return
    status.textContent=alert.textContent=''
    if(!name||name.length>100||!/[\p{L}\p{N}]/u.test(name)||name.toLowerCase()==='none'||name.includes(';')){
      alert.textContent='Enter one test or exam name without semicolons. None is reserved.'
      field.focus()
      return
    }
    const lists=procedureLists()
    if(op==='add'&&lists[group].some(v=>v.toLowerCase()===name.toLowerCase())){
      alert.textContent='This option is already in the list.'
      field.focus()
      return
    }
    saving=true
    const prevent=e=>e.preventDefault()
    dialog.addEventListener('cancel',prevent)
    const controls=dialog.querySelectorAll('button,input')
    controls.forEach(c=>c.disabled=true)
    try{
      await api('procedure-list',JSON.stringify({group,op,name}))
      if(!rows.isConnected)return
      if(op==='add')field.value=search.value=''
      draw()
      if(op==='add')rows.scrollTop=rows.scrollHeight
      status.textContent=(op==='add'?'Added ':'Removed ')+name+'.'
    }catch(error){fail(error)}
    finally{
      controls.forEach(c=>c.disabled=false)
      dialog.removeEventListener('cancel',prevent)
      saving=false
      if(op==='add'&&field.isConnected)field.focus({preventScroll:true})
    }
  }
  for(const tab of tabs)tab.onclick=()=>select(tab.dataset.group)
  search.oninput=draw
  $('#procedureAdd').onclick=()=>save('add',field.value.trim().replace(/\s+/g,' '))
  field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('#procedureAdd').click()}}
  select(group)
}
const items=s=>unique(s.split(/[;\n]/).map(x=>x.trim()))
const noExam=value=>value?.trim().toLowerCase()==='none'
const examDone=value=>Boolean(value?.trim())&&!noExam(value)
function setExam(input,value){
  input.value=value
  const group=input.parentElement
  group.querySelector('.exam-none input').checked=noExam(value)
  group.querySelector('.exam-summary').innerHTML=examSummary(value)
}
function initExamChoices(){
  for(const k of ['lab','imaging']){
    const input=$('form').elements[k]
    const box=input.parentElement.querySelector('.exam-none input')
    box.onchange=()=>{
      if(box.checked&&examDone(input.value)&&!confirm('Replace the selected '+labels[k].toLowerCase()+' with None?')){
        box.checked=false
        return
      }
      setExam(input,box.checked?'None':'')
    }
  }
}
function examField(k,value=''){
  return `<div class="exam-field"><input type="hidden" name="${k}" value="${esc(value)}">
    <button type="button" data-act="pick" data-id="${k}" aria-haspopup="dialog" aria-label="Choose ${labels[k].toLowerCase()}">
      <span class="exam-title">${labels[k]} <span>Choose ›</span></span>
      <span class="exam-summary">${examSummary(value)}</span>
    </button>
    <label class="exam-none"><input type="checkbox" aria-label="${labels[k]} — None" ${noExam(value)?'checked':''}>None</label></div>`
}
function examSummary(value){
  if(noExam(value))return '<small>None performed</small>'
  return items(value).map(x=>tag(x)).join(' ')||'<small>Select all that apply</small>'
}
function selectedProcedures(){
  const checked=Array.from(dialog.querySelectorAll('.checks input:checked'),c=>c.value)
  return [...new Set([...checked,...items($('#otherTests').value)])]
}
function picker(k){
  const value=$('form').elements[k].value
  const checked=noExam(value)?[]:items(value)
  const lists=procedureLists()
  const groups=k==='lab'?[['Laboratory',lists.Laboratory]]:
    ['X-ray','Ultrasound'].map(group=>[group,lists[group].map(name=>group+' · '+name)])
  const options=groups.flatMap(([,values])=>values)
  const extra=checked.filter(x=>!options.includes(x))
  const choices=groups.map(([title,values])=>`<div class="exam-group" data-mode="${title}"><h3>${title}</h3><div class="checks">${values.map(x=>
    `<label><input type="checkbox" value="${esc(x)}" ${checked.includes(x)?'checked':''}>${esc(x)}</label>`).join('')}</div></div>`).join('')
  modal(`<div class="exam-picker">
    <h2 tabindex="-1" autofocus>${labels[k]}</h2>
    ${k==='imaging'?`<div class="modalities" role="group" aria-label="Radiology type">
      <button type="button" aria-label="X-ray" aria-pressed="false">X-ray</button>
      <button type="button" aria-label="Ultrasound" aria-pressed="false">Ultrasound</button>
    </div><p id="chooseMode">Choose an exam type to see the body areas.</p>`:''}
    <input id="testSearch" ${k==='imaging'?'hidden':''} type="search" aria-label="Search options" placeholder="${k==='lab'?'Search tests':'Search body areas'}">
    <div class="exam-scroll" ${k==='imaging'?'hidden':''}>${choices}<p id="noTests" hidden>No matches. Add an unlisted procedure below.</p></div>
    <label id="otherEntry" ${k==='imaging'?'hidden':''}>Other procedures · separate with semicolons<input id="otherTests" value="${esc(extra.join('; '))}" placeholder="${k==='lab'?'Other laboratory tests':'Other exams or left / right details'}"></label>
    <div class="exam-footer"><small id="selectionCount" aria-live="polite"></small>${btn('close','Cancel')}${btn('apply','Apply selections',k,'primary')}</div>
  </div>`)
  let mode=k==='lab'?'Laboratory':''
  const apply=dialog.querySelector('[data-act=apply]')
  apply.hidden=!mode
  const update=()=>{
    $('#selectionCount').textContent=selectedProcedures().length+' selected'
    for(const button of dialog.querySelectorAll('.modalities button')){
      const count=dialog.querySelectorAll('[data-mode="'+button.textContent+'"] input:checked').length
      button.dataset.count=count?' ('+count+')':''
    }
  }
  $('.exam-picker').oninput=update
  function filterOptions(){
    const q=norm($('#testSearch').value)
    for(const group of dialog.querySelectorAll('.exam-group')){
      for(const label of group.querySelectorAll('label'))label.hidden=!norm(label.textContent).includes(q)
      group.hidden=group.dataset.mode!==mode||!group.querySelector('label:not([hidden])')
    }
    $('#noTests').hidden=!!dialog.querySelector('.exam-group:not([hidden])')
    $('.exam-scroll').scrollTop=0
  }
  $('#testSearch').oninput=filterOptions
  for(const button of dialog.querySelectorAll('.modalities button')){
    button.onclick=()=>{
      mode=button.textContent
      for(const option of button.parentElement.children)option.setAttribute('aria-pressed',String(option===button))
      $('#chooseMode').hidden=true
      $('#testSearch').hidden=$('.exam-scroll').hidden=$('#otherEntry').hidden=apply.hidden=false
      $('#testSearch').value=''
      filterOptions()
    }
  }
  update()
}
function applyProcedures(k){
  const input=$('form').elements[k]
  const selected=selectedProcedures()
  if(selected.some(noExam)&&selected.length>1)throw Error('Remove None or clear the selected procedures.')
  if(selected.length||!noExam(input.value))setExam(input,selected.some(noExam)?'None':selected.join('; '))
  dialog.close()
}
let annual=null
const yearMonths=year=>Array.from({length:12},(_,i)=>year+'-'+String(i+1).padStart(2,'0'))
function annualComparison(eligible,measures){
  const current=today().slice(0,7)
  const latest=db.demo&&db.visits.length?db.visits.map(v=>v.date.slice(0,7)).sort().at(-1):current
  const year=Number(latest.slice(0,4))
  annual??={mode:'year',year,metric:0,selected:new Set()}
  const state=annual
  const years=new Set([year,year-1,year-2,Number(current.slice(0,4)),...db.visits.map(v=>Number(v.date.slice(0,4)))])
  const options=(list,value)=>list.map(([k,v])=>'<option value="'+k+'"'+(k===value?' selected':'')+'>'+esc(v)+'</option>').join('')
  const custom=state.mode==='custom'
  const rolling=state.mode==='rolling'
  let keys=yearMonths(state.year)
  if(rolling){
    keys=[latest]
    while(keys.length<12)keys.unshift(previousMonth(keys[0]))
  }else if(custom)keys=[...state.selected].sort()
  const byMonth=new Map()
  for(const visit of eligible){
    const key=visit.date.slice(0,7)
    if(!byMonth.has(key))byMonth.set(key,[])
    byMonth.get(key).push(visit)
  }
  const [metric,count]=measures[state.metric]
  const period=k=>byMonth.get(k)||[]
  const prior=k=>(Number(k.slice(0,4))-1)+k.slice(4)
  const signed=n=>n>0?'+'+n:String(n)
  const row=(label,now,old)=>{
    const n=count(now),b=count(old)
    return [label,n,b,signed(n-b),b?signed(Math.round((n-b)/b*1000)/10)+'%':'—']
  }
  const rows=keys.map(k=>row(esc(monthName(k)),period(k),period(prior(k))))
  if(keys.length>1)rows.push(row('Total',keys.flatMap(period),keys.map(prior).flatMap(period)))
  const monthInputs=yearMonths(state.year).map(k=>'<label><input type="checkbox" value="'+k+'" '+(state.selected.has(k)?'checked':'')+'>'+monthName(k).split(' ')[0]+'</label>').join('')
  const html='<section id="annual"><h2>Yearly &amp; custom comparison</h2>'+grid(
    '<label>Period<select id="periodMode">'+options([['year','Calendar year'],['rolling','Last 12 months'],['custom','Choose months']],state.mode)+'</select></label>',
    rolling?'':'<label>Year<select id="periodYear">'+options([...years].sort((a,b)=>b-a).map(y=>[y,y]),state.year)+'</select></label>',
    '<label>Activity<select id="periodMeasure">'+options(measures.map(([name],i)=>[i,name]),state.metric)+'</select></label>')+
    (custom?'<p>Choose months, then change year to add more. Selections stay checked across years.</p><div class="month-picks">'+monthInputs+'</div><div class="actions"><b>'+keys.length+' selected</b><button id="clearMonths">Clear months</button></div>':'')+
    '<h3>'+esc(metric)+'</h3>'+
    (keys.length?'<p>Each month is compared with the same month a year earlier. Filters above apply to both periods. Medical includes trauma.</p>'+
    (keys.some(k=>k>=current)?'<p class="coverage">Current or future months may have incomplete totals.</p>':'')+
    '<div class="annual-table">'+table(['Month','Selected','Prior year','Change','Change %'],rows)+'</div>'+
    '<p>Zero means no matching records. Check that both periods are covered. A dash means the prior count was zero.'+
    (metric==='Unique patients'?' Each patient counts once in the period total.':'')+'</p>':'<p>Select months to start comparing.</p>')+'</section>'
  $('#metrics').innerHTML=html
  if($('#periodYear'))periodControl($('#periodYear'))
  const redraw=el=>{
    monthComparison()
    if(el.id==='periodYear')$('#periodYear')?.nextElementSibling.focus({preventScroll:true})
    else if(el.id)$('#'+el.id)?.focus({preventScroll:true})
    else $('.month-picks input[value="'+el.value+'"]')?.focus({preventScroll:true})
  }
  $('#annual').onchange=e=>{
    e.stopPropagation()
    const el=e.target
    if(el.id==='periodMode')state.mode=el.value
    else if(el.id==='periodYear')state.year=Number(el.value)
    else if(el.id==='periodMeasure')state.metric=Number(el.value)
    else if(el.checked)state.selected.add(el.value)
    else state.selected.delete(el.value)
    redraw(el)
  }
  if(custom)$('#clearMonths').onclick=()=>{state.selected.clear();monthComparison()}
}

let comparisonMonths=null
function previousMonth(month){
  const [year,m]=month.split('-').map(Number)
  return (m===1?year-1:year)+'-'+String(m===1?12:m-1).padStart(2,'0')
}
function monthName(month){
  return new Date(month+'-01T12:00:00').toLocaleDateString('en-GB',{month:'long',year:'numeric'})
}
function monthComparison(){
  const current=today().slice(0,7)
  const recorded=unique(db.visits.map(v=>v.date.slice(0,7)))
  const latest=db.demo&&recorded.length?recorded.at(-1):current
  comparisonMonths??=[previousMonth(latest),latest]
  const choices=new Set([...recorded,...recorded.map(previousMonth),...comparisonMonths])
  let m=current
  for(let i=0;i<24;i++){choices.add(m);m=previousMonth(m)}
  const picker=(label,i)=>'<label>'+label+'<select id="month'+i+'">'+[...choices].sort().reverse().map(v=>
    '<option value="'+esc(v)+'" '+(comparisonMonths[i]===v?'selected':'')+'>'+esc(monthName(v))+'</option>').join('')+'</select></label>'
  const eligible=db.visits.filter(v=>Object.entries(filters).every(([k,x])=>!x||k==='from'||k==='to'||(k==='country'?db.patients[v.pid].country:v[k])===x))
  const measures=[
    ['Total visits',vs=>vs.length],['Unique patients',vs=>new Set(vs.map(v=>v.pid)).size],
    ['New visits',vs=>vs.filter(v=>!v.follow).length],['Follow-ups',followCount],
    ['Medical visits',vs=>vs.filter(v=>v.kind!=='Dental').length],
    ['Medical follow-ups',vs=>followCount(vs.filter(v=>v.kind!=='Dental'))],
    ['Dental visits',vs=>vs.filter(v=>v.kind==='Dental').length],
    ['Dental follow-ups',vs=>followCount(vs.filter(v=>v.kind==='Dental'))],
    ['Laboratory visits',vs=>vs.filter(v=>examDone(v.lab)).length],
    ['Radiology visits',vs=>vs.filter(v=>examDone(v.imaging)).length],
    ...[['Admissions','admission'],['Surgery','surgery'],['Medevacs','medevac']].map(([label,key])=>
      [label,vs=>vs.filter(v=>/^y(es)?$/i.test(v[key])).length])]
  if(section==='Yearly & custom')return annualComparison(eligible,measures)
  const months=comparisonMonths.map(key=>eligible.filter(v=>v.date.startsWith(key+'-')))
  const signed=n=>n>0?'+'+n:String(n)
  const rows=measures.map(([label,count])=>{
    const [before,after]=months.map(count),diff=after-before
    const percent=before?signed(Math.round(diff/before*1000)/10)+'%':'—'
    return [label,before,after,'<b>'+signed(diff)+'</b>',percent]
  })
  const info=[]
  if(comparisonMonths.includes(current))info.push('This month is still in progress.')
  if(months.some(vs=>!vs.length))info.push('A month with no matching records shows zero. Check coverage before comparing.')
  $('#metrics').innerHTML='<section id="comparison"><h2>Monthly activity</h2>'+grid(picker('Baseline month',0),picker('Comparison month',1))+
    '<p>Counts use the selected calendar months and filters above. Medical includes trauma. A dash means the baseline was zero.</p>'+
    (info.length?'<p class="comparison-note">'+info.join(' ')+'</p>':'')+
    (comparisonMonths[0]===comparisonMonths[1]?'<p>Choose two different months.</p>':
    table(['Activity',...comparisonMonths.map(monthName),'Change','Change %'],rows))+'</section>'
  for(const i of [0,1])periodControl($('#month'+i))
  for(const i of [0,1])$('#month'+i).onchange=e=>{
    e.stopPropagation()
    comparisonMonths[i]=e.target.value
    monthComparison()
  }
}

// Count recognised labels, never display patient narratives as statistics headings.
function visitTermReader(symptom){
  const index=new Map()
  if(symptom){
    for(const [name] of symptomChoices())index.set(termKey(name),name)
  }else{
    for(const [name,code] of diagnosisTerms){
      index.set(termKey(name),name)
      if(code){
        index.set(termKey(code),name)
        index.set(termKey(name+' ['+code+']'),name)
      }
    }
    for(const name of db.diagnosisTerms||[])if(!index.has(termKey(name)))index.set(termKey(name),name)
  }
  return visit=>{
    const text=(symptom?visit.complaint:visit.diagnosis)||''
    const found=new Set()
    for(const part of symptom?symptomParts(text):text.split(/[;\n]/)){
      const line=termKey(part.replace(/^\s*follow[- ]?up\s*[:·–-]\s*/i,''))
      let name=index.get(line)
      if(symptom&&!name){
        // Prefer the longest matching label before duration or other details.
        for(const match of line.matchAll(/[\s,.:()–—]/g)){
          const prefix=index.get(line.slice(0,match.index))
          if(prefix)name=prefix
          if(match.index>120)break
        }
      }
      if(name)found.add(name)
    }
    return found
  }
}
// Use fixed point arithmetic for quantities and round averages only for display.
const medicationScale=10n**16n
function medicationQuantity(value){
  const [whole,frac='']=(value||'0').split('.')
  return BigInt(whole)*medicationScale+BigInt(frac.padEnd(16,'0'))
}
function displayQuantity(n){
  const decimals=String(n%medicationScale).padStart(16,'0').replace(/0+$/,'')
  return String(n/medicationScale)+(decimals?'.'+decimals:'')
}
function monthlyAverage(n,count){
  const divisor=medicationScale*BigInt(count)
  const hundredths=(n*100n+divisor/2n)/divisor
  if(n&&!hundredths)return '<0.01'
  return String(hundredths/100n)+'.'+String(hundredths%100n).padStart(2,'0')
}
function medicationTotals(visits){
  const totals=new Map()
  let recorded=0
  for(const visit of visits){
    if(!visit.medications?.length)continue
    recorded++
    const month=visit.date.slice(0,7)
    for(const row of visit.medications){
      const strength=row.strength||''
      const key=JSON.stringify([termKey(row.name),strength.replace(/\s+/g,''),row.unit])
      if(!totals.has(key))totals.set(key,{name:row.name,strength,unit:row.unit,used:0n,prescribed:0n,months:new Map()})
      const total=totals.get(key)
      if(!total.months.has(month))total.months.set(month,{used:0n,prescribed:0n})
      const amounts=total.months.get(month)
      for(const k of ['used','prescribed']){
        const quantity=medicationQuantity(row[k])
        total[k]+=quantity
        amounts[k]+=quantity
      }
    }
  }
  const rows=[...totals.values()].sort((a,b)=>a.name.localeCompare(b.name)||a.strength.localeCompare(b.strength,undefined,{numeric:true})||a.unit.localeCompare(b.unit))
  return {rows,recorded}
}
function medicationSummary(visits){
  const {rows,recorded}=medicationTotals(visits)
  const display=n=>n?displayQuantity(n):'—'
  return '<h3>Medication quantities</h3><p>'+recorded+' of '+visits.length+' visits have medication entries. Quantities cover the whole visit. A medicine may relate to a different condition. Used and prescribed amounts can overlap.</p>'+
    (rows.length?'<div class="term-scroll">'+table(['Medication','Strength','Unit','Used','Prescribed'],rows.map(r=>[esc(r.name),esc(r.strength||'Not recorded'),esc(r.unit),display(r.used),display(r.prescribed)]))+'</div>':'<p>No structured medication quantities recorded.</p>')
}
function medicationPeriod(visits,from,to){
  const dates=visits.filter(v=>v.medications?.length).map(v=>v.date).sort()
  if(!dates.length)return []
  const first=(from||dates[0]).slice(0,7),last=(to||dates.at(-1)).slice(0,7)
  const [y,m]=first.split('-').map(Number),[endYear,endMonth]=last.split('-').map(Number)
  const count=(endYear-y)*12+endMonth-m+1
  return Array.from({length:count},(_,i)=>{
    const offset=m-1+i
    return String(y+Math.floor(offset/12)).padStart(4,'0')+'-'+String(offset%12+1).padStart(2,'0')
  })
}
function medicationStatistics(visits){
  const {from,to}=filters
  const controls='<div class="actions"><strong>Last complete months</strong>'+[3,6,12].map(n=>
    '<button type="button" data-period="'+n+'">'+n+' months</button>').join('')+'</div>'
  $('#metrics').innerHTML='<section id="medStats"><h2>Medication usage</h2>'+controls+'<div id="medReport"></div></section>'
  for(const button of main.querySelectorAll('#medStats [data-period]'))button.onclick=()=>{
    const now=today().slice(0,7)
    let start=now
    for(let i=0;i<Number(button.dataset.period);i++)start=previousMonth(start)
    filters.from=start+'-01'
    filters.to=new Date(Date.parse(now+'-01T00:00:00Z')-86400000).toISOString().slice(0,10)
    stats()
  }
  const report=$('#medReport')
  if(from&&to&&from>to){
    report.textContent='Choose a start date on or before the end date.'
    return
  }
  const {rows,recorded}=medicationTotals(visits)
  if(!rows.length){
    report.innerHTML='<p>No medication quantities recorded for these filters. Only entries saved through Medications are included.</p>'
    return
  }
  const months=medicationPeriod(visits,from,to)
  const last=months.at(-1),current=today().slice(0,7)
  const partial=month=>month>=current||(from&&month===months[0]&&!from.endsWith('-01'))||
    (to&&month===last&&new Date(Date.parse(to+'T00:00:00Z')+86400000).getUTCDate()!==1)
  const range=monthName(months[0])+(months.length>1?' – '+monthName(last):'')
  report.innerHTML='<h3>'+esc(range)+'</h3><p>'+recorded+' of '+visits.length+' filtered visits have medication quantities. Averages divide each total by <b>'+
    months.length+(months.length===1?' calendar month':' calendar months')+'</b>, including months with zero recorded quantity. Blank date limits use the first or last matching medication entry.</p>'+
    (months.some(partial)?'<p class="coverage">This range includes partial or unfinished months. Each counts as one month. Use a complete-month shortcut for ordering.</p>':'')+
    '<p>Used and prescribed amounts may overlap. Totals are separate for each strength and quantity unit. Zero means no recorded amount. Check for missing records before ordering.</p>'+
    '<label>Find a medication<input type="search" id="medFilter" placeholder="Medication, strength or unit" autocomplete="off"></label>'+
    '<p id="noMedMatch" hidden>No matching medications.</p><div id="medRowsReport"></div>'
  const container=$('#medRowsReport')
  function render(){
    const q=termKey($('#medFilter').value)
    const found=rows.filter(r=>termKey(r.name+' '+r.strength+' '+r.unit).includes(q))
    $('#noMedMatch').hidden=!!found.length
    container.innerHTML=found.map((r,i)=>'<details class="med-record" '+(i===0?'open':'')+'><summary>'+
      '<span>'+esc(medicationLabel(r))+' '+tag(r.unit)+'</span><span class="med-averages"><span>Used / month <b>'+esc(monthlyAverage(r.used,months.length))+
      '</b></span><span>Prescribed / month <b>'+esc(monthlyAverage(r.prescribed,months.length))+'</b></span></span></summary>'+
      '<div class="term-scroll"></div></details>').join('')
    container.querySelectorAll('details').forEach((el,i)=>{
      const row=found[i],area=el.querySelector('.term-scroll')
      function populate(){
        if(!el.open||area.firstChild)return
        const values=months.slice().reverse().map(month=>{
          const amount=row.months.get(month)
          return [esc(monthName(month))+(partial(month)?' *':''),displayQuantity(amount?.used||0n),displayQuantity(amount?.prescribed||0n)]
        })
        values.push(['<strong>Total</strong>',displayQuantity(row.used),displayQuantity(row.prescribed)])
        area.innerHTML=table(['Month','Used','Prescribed'],values)+(months.some(partial)?'<small>* Partial or unfinished month</small>':'')
      }
      el.ontoggle=populate
      populate()
    })
  }
  $('#medFilter').onchange=e=>e.stopPropagation()
  $('#medFilter').oninput=render
  render()
}
function clinicalStatistics(visits){
  const symptom=section==='Symptoms',read=visitTermReader(symptom)
  const groups=new Map()
  let matched=0
  for(const visit of visits){
    const names=read(visit)
    if(names.size)matched++
    for(const name of names){
      if(!groups.has(name))groups.set(name,[])
      groups.get(name).push(visit)
    }
  }
  const ranked=[...groups].sort(([a,x],[b,y])=>y.length-x.length||a.localeCompare(b))
  const cards={'Filtered visits':visits.length,'With a match':matched,'Without a match':visits.length-matched,['Distinct '+section.toLowerCase()]:groups.size}
  $('#metrics').innerHTML=grid(...Object.entries(cards).map(([k,n])=>'<div class="card"><small>'+k+'</small><b>'+n+'</b></div>'))+
    '<section class="term-report"><h2>'+section+' by visit</h2><p>Each term counts once per visit. Visits can appear under several terms. '+
    (symptom?'Matches symptom names at the start of each entry, including those followed by details.':'Matches listed diagnoses and recognised ICD-10 codes. Differential diagnoses may be provisional.')+
    ' Unmatched free text and missing entries are excluded from the rankings.</p>'+
    (ranked.length?'<p>Choose a term to see monthly counts and medication quantities.</p><div class="term-scroll">'+
      table([symptom?'Symptom':'Diagnosis','Visits','New visits','Follow-ups','Patient files'],ranked.map(([name,rows],i)=>{
        const follow=followCount(rows)
        return ['<button class="link" type="button" data-term="'+i+'">'+esc(name)+'</button><div class="bar" style="width:'+100*rows.length/ranked[0][1].length+'%"></div>',
          rows.length,rows.length-follow,follow,new Set(rows.map(v=>v.pid)).size]
      }))+'</div>':'<p>No matching terms for these filters.</p>')+'</section>'+
    '<section class="term-report" id="termDetail" tabindex="-1"></section>'
  function show(index){
    const [title,rows]=index===undefined?['All filtered visits',visits]:ranked[index]
    const months=new Map()
    for(const v of rows){
      const key=v.date.slice(0,7)
      if(!months.has(key))months.set(key,[])
      months.get(key).push(v)
    }
    const detail=$('#termDetail')
    detail.innerHTML='<div class="row"><h2>'+esc(title)+'</h2>'+(index===undefined?'':'<button type="button" id="allTerms">All filtered visits</button>')+'</div>'+
      (rows.length?'<div class="term-scroll">'+table(['Month','Visits','New visits','Follow-ups'],[...months].sort(([a],[b])=>b.localeCompare(a)).map(([m,list])=>{
        const follow=followCount(list)
        return [esc(monthName(m)),list.length,list.length-follow,follow]
      }))+'</div>':'')+medicationSummary(rows)
    if(index!==undefined){
      $('#allTerms').onclick=()=>show()
      detail.focus()
      detail.scrollIntoView({block:'start'})
    }
  }
  for(const button of main.querySelectorAll('[data-term]'))button.onclick=()=>show(Number(button.dataset.term))
  show()
}
function stats(){
  const controls=['from','to','company','kind','country','consultant','nurse','priority']
  if(section==='Monthly comparison'||section==='Yearly & custom')controls.splice(0,2)
  page(head('Statistics',btn('clear','Clear filters'))+'<section>'+grid(...controls.map(k=>field(k,filters[k],['from','to'].includes(k)?null:unique(db.visits.map(v=>k==='country'?db.patients[v.pid].country:v[k])),['from','to'].includes(k)?'date':'select',false,labels[k]||({from:'From',to:'Through'})[k])))+'</section><div class="row"><div class="actions">'+['Overview',...(canManageCompanies()?['Management']:[]),'Symptoms','Diagnoses','Medications','Monthly comparison','Yearly & custom','Dental','Laboratory','Radiology'].map(s=>btn('tab',s,s,section===s?'primary':'')).join('')+'</div></div><div id="metrics"></div>','stats')
  main.onchange=e=>{if($('#metrics')){filters[e.target.name]=e.target.value;metrics()}}
  metrics()
}
function metrics(){
  if(section==='Monthly comparison'||section==='Yearly & custom')return monthComparison()
  let vs=db.visits.filter(v=>Object.entries(filters).every(([k,x])=>!x||(k==='from'?v.date>=x:k==='to'?v.date<=x:k==='country'?db.patients[v.pid].country===x:v[k]===x)))
  if(section==='Management'&&canManageCompanies())return management(vs)
  if(section==='Medications')return medicationStatistics(vs)
  if(section==='Symptoms'||section==='Diagnoses')return clinicalStatistics(vs)
  const key={Laboratory:'lab',Radiology:'imaging'}[section]
  if(key)vs=vs.filter(v=>examDone(v[key]))
  if(section==='Dental')vs=vs.filter(v=>v.kind==='Dental')
  const count=fn=>vs.filter(fn).length
  const chart=(title,values)=>{
    const tally=new Map()
    for(const x of values)tally.set(x||'Unspecified',(tally.get(x||'Unspecified')||0)+1)
    const max=Math.max(...tally.values())
    return '<section><h2>'+title+'</h2>'+[...tally].sort((a,b)=>b[1]-a[1]).map(([x,n])=>`<div style="display:flex;justify-content:space-between;gap:12px"><span>${esc(x)}</span><b>${n}</b></div><div class="bar" style="width:${100*n/max}%"></div>`).join('')+'</section>'
  }
  const procedures=key?vs.flatMap(v=>items(v[key])):[]
  const cards={'Visits':vs.length,'Patient files':new Set(vs.map(v=>v.pid)).size,'New Visits':count(v=>!v.follow),'Follow-ups':count(v=>v.follow)}
  if(key)cards['Recorded items']=procedures.length
  $('#metrics').innerHTML=grid(...Object.entries(cards).map(([k,n])=>'<div class="card"><small>'+k+'</small><b>'+n+'</b></div>'))+
  '<p>Counts use visit date. Unlinked files may represent the same person. '+(key?'Each semicolon-separated item counts once per visit. Legacy free text may group multiple procedures.':'')+'</p>'+
  (!vs.length?'<section>No visits for these filters.</section>':grid(
    key?chart('Recorded procedures',procedures):chart('Visit type',vs.map(v=>v.kind)),
    chart('Company',vs.map(v=>companyLabel(v.company))),chart('Priority',vs.map(v=>v.priority?'P'+v.priority:'')),
    '<section><h2>Activity</h2>'+table(['Measure','Visits'],[['Admissions','admission'],['Surgery','surgery'],['Medevac','medevac'],['Stock captured','stock'],['Laboratory','lab'],['Radiology','imaging']].map(([t,k])=>[t,count(v=>['lab','imaging'].includes(k)?examDone(v[k]):/^y(es)?$/i.test(v[k]))]))+'</section>')+chart('Visits by month',vs.map(v=>v.date.slice(5,7)+' '+v.date.slice(0,4))))
}
let workbook
function setup(){
  workbook=null
  modal('<h2>Import Patient Register.xlsb</h2><p>Choose your trusted original workbook. The clinic PC processes the workbook. Excel macros do not run. Load lists only for a trial, or preview all visits before the first entry.</p><input id="file" type="file" accept=".xlsb"><p id="preview"></p><div class="actions">'+btn('close','Cancel')+btn('lists','Load lists only')+(db.practice?'<small>Practice register · lists only</small>':!db.visits.length?btn('preview','Preview visits','','primary'):'<small>Full import requires an empty register.</small>')+'</div>')
  $('#file').onchange=()=>{workbook=null;$('#preview').innerHTML=''}
}
async function action(a,id){
  if($('form')?.record&&['back','home','companies','manual','clients','calendar','stats'].includes(a))await keepDraft()
  const view={home:'Opened register',companies:'Viewed companies',manual:'Viewed user manual',calendar:'Viewed calendar',calDay:'Viewed calendar',
    stats:'Viewed statistics',reports:'Viewed SITREP archive',dayReport:'Viewed SITREP',reportEmail:'Viewed SITREP'}
  if(view[a])noteView(view[a],['dayReport','reportEmail','calDay'].includes(a)?displayDate(id):'')
  if(a==='tab')noteView(id==='Monthly comparison'?'Viewed monthly comparison':'Viewed statistics',id)
  switch(a){
    case 'drafts':await visitDrafts();break
    case 'keepDraft':await keepDraft(true);home();break
    case 'resumeDraft':await resumeDraft(id);break
    case 'deleteDraft':await removeWork('draft',id);break
    case 'readExam':await readExam(id);break
    case 'addAllergies':addAllergies();break
    case 'vitalHistory':vitalHistory();break
    case 'timeline':timeline();break
    case 'medicineList':importMedicineList();break
    case 'templates':await templateLibrary();break
    case 'generate':await templateLibrary(id);break
    case 'fillTemplate':await fillTemplate(id);break
    case 'removeTemplate':await removeWork('template',id);break
    case 'downloadTemplate':await fillTemplate(id,true);break
    case 'quality':await qualityReview();break
    case 'acceptQC':await acknowledge(id);break
    case 'reopenQC':await removeWork('quality',id);break
    case 'release':await releaseInfo();break
    case 'labHistory':labTrends();break
    case 'patientFiles':patientDocuments();break
    case 'versionFile':documentRecord(id,false);break
    case 'sentFile':documentRecord(id,true);break
    case 'worklist':worklist(Number(id));break
    case 'openWork':openDayVisit(id);break
    case 'printManagement':if(canManageCompanies())window.print();break
    case 'backups':await showBackup('status',true);break
    case 'backup-now':await showBackup('now',true);break
    case 'backup-select':
      if(confirm('Save encrypted register copies to '+id+'? Confirm this account is approved for patient data.'))await showBackup('select',true,id)
      break
    case 'chooseFiles':main.querySelector('.file-slot[data-kind="'+id+'"] input').click();break
    case 'reviewFile':await reviewFiles([$('form').staged.find(x=>x.uid===id)]);break
    case 'unstage':{
      const staged=$('form').staged
      const pos=staged.findIndex(x=>x.uid===id)
      if(pos>=0)staged.splice(pos,1)
      refreshFiles()
      break
    }
    case 'labUpload':uploadDialog(id,uploadKinds.lab);break
    case 'imagingUpload':uploadDialog(id,uploadKinds.imaging);break
    case 'upload':uploadDialog(id);break
    case 'emailPicker':emailPicker();break
    case 'draftEmail':await draftEmail();break
    case 'labOrder':orderLabs(id);break
    case 'extractLab':await reviewLab(id);break
    case 'removeDocument':removeDocument(id);break
    case 'viewDoc':await viewDoc(id);break
    case 'checkMail':checkMail(id);break
    case 'confirmMail':case 'retryMail':await resolveMail(id,a==='retryMail');break
    case 'sync':await syncCalendar();break
    case 'calendar':plannedCalendar();break
    case 'calPrev':plannedCalendar('',-1);break
    case 'calNext':plannedCalendar('',1);break
    case 'calDay':plannedCalendar(id);break
    case 'calMonth':selectedDay='';plannedCalendar();break
    case 'moveBooking':appointmentDialog(id,'move');break
    case 'missBooking':appointmentDialog(id,'miss');break
    case 'reopenBooking':appointmentDialog(id,'reopen');break
    case 'calVisit':case 'calEdit':case 'calFollow':{
      const v=db.visits.find(x=>x.id===id)
      if(a==='calVisit'){
        historyPage(v.pid)
        document.getElementById('visit-'+id).scrollIntoView({block:'nearest'})
      }else if(a==='calEdit'){
        form(v.pid,id)
        $('form').elements.followDate.focus()
      }else form(v.pid,'',id)
      break
    }
    case 'completeVisit':completeVisit(id);break
    case 'reports':reportArchive();break
    case 'resetReports':reportArchive();break
    case 'dayReport':modal('<div class="daily">'+reportCard(id,true)+'</div><p></p>'+btn('close','Close'));break
    case 'reportEmail':previewReport(id);break
    case 'saveReadings':await saveReport(id,false);break
    case 'reportDraft':await saveReport(id,true);break
    case 'dayList':dayRegister(id||today());break
    case 'dayPatient':openDayVisit(id);break
    case 'dayDocument':{
      const [visitId,fileId]=id.split(':')
      await viewDoc(fileId,visitId)
      break
    }
    case 'back':goBack();break
    case 'home':home();break
    case 'manual':userManual();break
    case 'clients':clientReports();break
    case 'companies':companyDirectory();break
    case 'addCompany':companyEditor();break
    case 'editCompany':companyEditor(id);break
    case 'archiveCompany':case 'restoreCompany':case 'deleteCompany':await changeCompany(a.replace('Company',''),id);break
    case 'setup':setup();break
    case 'switch':case 'lock':await switchStaff();break
    case 'procedures':manageProcedures();break
    case 'accounts':await staffAccounts();break
    case 'addStaff':editStaff('create');break
    case 'resetStaff':editStaff('reset',id);break
    case 'disableStaff':
      if(confirm('Disable this account and revoke its sessions?')){
        await staffCall('account',{op:'disable',id});await staffAccounts()
      }
      break
    case 'ownPin':editStaff('own');break
    case 'audit':await activityAudit();break
    case 'close':dialog.close();break
    case 'new':form();break
    case 'patient':historyPage(id);break
    case 'problem':form(patient);break
    case 'cancel':patient?historyPage(patient):home();break
    case 'follow':form(patient,'',id);break
    case 'edit':form(patient,id);break
    case 'link':link();break
    case 'combine':
      if(confirm('Move all visits from '+db.patients[id].name+' ('+db.patients[id].patientNumber+') to '+db.patients[patient].name+' ('+db.patients[patient].patientNumber+')? Confirm you verified the same person. This cannot be undone in the app.')){
        const reason=prompt('Explain why you are linking these patient files. This is recorded in the audit.')
        if(reason===null)break
        await api('merge',JSON.stringify({source:id,target:patient,editReason:checkReason(reason)}));historyPage(patient)
      }break
    case 'duplicates':duplicates();break
    case 'enterNumber':dialog.close();$('form').elements.employee.focus();break
    case 'skipNumber':await submitVisit(id==='separate',true);break
    case 'separate':await submitVisit(true);break
    case 'existing':
      modal('<h2>'+esc(db.patients[id].name)+'</h2><p>Use existing demographics. Choose New Visit for a different problem or follow up a specific visit.</p>'+btn('reuse','New Visit',id,'primary')+' '+btn('close','Back')+mine(id).map(v=>'<p>'+btn('reuseFollow',v.number,v.id)+' '+esc(displayDate(v.date)+' · '+v.complaint)+'</p>').join(''));break
    case 'reuse':await usePatient(id);break
    case 'reuseFollow':await usePatient(db.visits.find(v=>v.id===id).pid,id);break
    case 'pick':picker(id);break
    case 'apply':applyProcedures(id);break
    case 'stats':stats();break
    case 'tab':section=id;stats();break
    case 'clear':filters={};comparisonMonths=null;annual=null;stats();break
    case 'preview':case 'lists':case 'masked':case 'import':{
      const file=$('#file').files[0]
      if(!file)throw Error('Choose a workbook first.')
      if(['import','masked'].includes(a)&&file!==workbook)throw Error('Preview this file first.')
      let d=await api(a,file)
      if(a==='preview'){
        workbook=file
        $('#preview').innerHTML=`${d.count} visits including ${d.follow} follow-ups. ${d.review} source rows flagged for review. Different numbers stay in separate files until you link them.<br><br>`+btn('import','Import original names','','primary')+' '+btn('masked','Import with aliases')+'<br>Aliases replace patient names and employee fields. Clinical notes and other identifying details remain confidential.'
      }else{workbook=null;home();notice(a==='lists'?'Lists loaded':'Register imported')}
      break
    }
  }
}
document.addEventListener('toggle',e=>{
  if(e.target.open&&e.target.matches('details')){
    if(e.target.id==='incomplete')noteView('Viewed incomplete files')
    else if(e.target.closest('[id^="visit-"]'))noteView('Viewed visit details',db.patients[patient]?.patientNumber)
  }
},true)
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-act]')
  if(b&&$('form')&&['back','home','companies','clients','manual','stats','calendar','cancel','setup'].includes(b.dataset.act)&&!confirm(['cancel','setup'].includes(b.dataset.act)?'Leave this form? Changes since the last draft save will be lost. Saved drafts remain available.':'Save changes as a draft and leave this form?'))return
  if(b&&db){b.disabled=true;action(b.dataset.act,b.dataset.id).catch(fail).finally(()=>b.disabled=false)}
})
setInterval(()=>{if(token&&operator)api('ping').catch(fail)},240000)
async function showBackup(action='status',open=false,root=''){
  if(!db||db.practice||operator?.role==='Staff')return
  const info=await api('backup-'+action,root)
  if(!db)return
  const b=$('#backup')
  b.hidden=false
  const last=info.last?new Date(info.last*1000):null
  b.textContent=info.error?'Backup alert':last?'Backup '+last.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):'Backups'
  b.classList.toggle('warn',Boolean(info.error))
  b.title=info.message
  let warning=$('#backupWarning')
  if(!warning&&$('#daily')){
    warning=document.createElement('div')
    warning.id='backupWarning'
    warning.setAttribute('role','alert')
    $('#daily').before(warning)
  }
  if(warning)warning.innerHTML=info.error?'<p class="allergy alert">'+esc(info.message)+' '+btn('backups','Review backups')+'</p>':''
  if(!open)return
  modal('<h2>Clinic PC · Hourly OneDrive backups</h2><p>'+esc(info.message)+'</p>'+
    (info.folder?'<p>'+esc(info.folder)+'</p>':'')+
    (last?'<p>Last local copy · '+esc(localStamp(last))+'<br>'+esc(info.filename)+'</p>':'')+
    '<p>Use an approved OneDrive account. Hourly copies require the original Windows profile. Use Register recovery.cmd to stage a restore or create a portable encrypted copy. See README.md. Run Enable hourly backups.cmd once to continue while the register is closed and Windows is signed in.</p>'+
    (info.roots.length>1||info.error?info.roots.map(r=>'<p>'+btn('backup-select','Use '+r,r)+'</p>').join(''):'')+
    btn('close','Close')+' '+btn('backup-now','Back up now','','primary'))
}
setInterval(()=>showBackup().catch(fail),60000)
// Only the clinic owns the database. A manager launch has no local write fallback.
let polling=false,repainting=false
function linkState(message='',warning=false){
  const area=$('#connection')
  area.hidden=!db||db.practice
  area.classList.toggle('warn',warning)
  area.textContent=db?[db.mode,message].filter(Boolean).join(' · '):''
}
async function liveRequest(action){
  const res=await staffFetch('/'+action,{method:'POST',headers:{'X-Session':token},body:'',signal:AbortSignal.timeout(12000)})
  if(!res.ok)throw Error('Connection unavailable')
  return res.json()
}
function repaint(){
  const y=scrollY
  const filter=$('#medFilter')||$('#topicSearch')||$('#companyFilter')||$('#search')||$('#reportSearch')
  const q=filter?.value
  const date=$('#reportDate')?.value
  if($('#daily'))home()
  else if($('#clientReports')){
    const {client,month}=$('#clientReports').dataset
    const grid=$('.client-scroll')
    clientReports(client,month,true)
    $('.client-scroll')?.scrollTo(grid?.scrollLeft||0,grid?.scrollTop||0)
  }
  else if($('#dayRegister')){
    const box=$('.day-scroll')
    dayRegister($('#dayRegister').dataset.day,{refresh:true,left:box?.scrollLeft||0,top:box?.scrollTop||0})
  }
  else if($('#manualTopics'))userManual($('#guideCompany')?.value,[...main.querySelectorAll('#manualTopics details')].flatMap((el,i)=>el.open?[i]:[]))
  else if($('#metrics'))stats()
  else if($('#calJump'))plannedCalendar()
  else if($('#companyFilter')){
    const opened=Array.from(main.querySelectorAll('details[open] summary'),x=>x.firstChild.textContent)
    companyDirectory('', $('#companyStatus').value)
    for(const el of main.querySelectorAll('details summary'))if(opened.includes(el.firstChild.textContent))el.parentElement.open=true
  }else if($('#reportDate')){
    reportArchive()
    $('#reportDate').value=date
    $('#reportDate').dispatchEvent(new Event('input'))
    $('#reportDate').onchange()
  }else if(db.patients[patient]){
    const collapsed=Array.from(main.querySelectorAll('.visit-details:not([open])'),el=>el.closest('.visit-card').id)
    historyPage(patient)
    for(const id of collapsed){
      const details=document.getElementById(id)?.querySelector('.visit-details')
      if(details)details.open=false
    }
  }
  else home()
  if(filter&&document.getElementById(filter.id)){
    const input=document.getElementById(filter.id)
    input.value=q
    input.dispatchEvent(new Event('input'))
  }
  scrollTo(0,y)
}
async function pollRegister(){
  if(!token||!db||db.practice||polling||window.saving)return
  polling=true
  const old=db
  try{
    const revision=await liveRequest('revision')
    if(db!==old||!token)return
    if(revision.version===old.version)updateMailStatus(revision.medMail)
    if(revision.version!==old.version||old.sitrepThrough!==today()&&$('#daily')){
      if(dialog.open||$('.date-menu[open]')||syncing.size||window.saving){
        linkState('Updates pending. Finish or close this task to refresh.',true)
        return
      }
      const fresh=await liveRequest('load')
      if(db!==old||!token||window.saving||dialog.open||$('.date-menu[open]'))return
      if($('form')){
        // Only rebase independent changes. Leave conflicting fields and staged attachments untouched.
        const snapshot=d=>JSON.stringify([d.patients[patient],d.visits.filter(v=>v.pid===patient)])
        if(patient&&snapshot(fresh)!==snapshot(old)){
          linkState('This patient changed on another PC. Your draft is unsaved. Cancel and reopen to review the latest record.',true)
          return
        }
        db=fresh
        const choice=$('#companyChoice')
        if(choice){
          const selected=choice.value
          choice.innerHTML=companyOptions(selected,!!edit)
          choice.value=selected
        }
        $('form').onchange()
      }else if(document.activeElement.matches('input,textarea,select')){
        linkState('Updates pending. Leave the field to refresh.',true)
        return
      }else{
        db=fresh
        repainting=true
        try{repaint()}finally{repainting=false}
      }
      syncCalendar()
    }
    linkState('Connected · Checked '+new Date().toTimeString().slice(0,8))
  }catch{
    if(token&&db===old)linkState('Disconnected. Displayed records may be out of date. Check saved changes after reconnecting.',true)
  }finally{polling=false}
}
setInterval(pollRegister,5000)
window.addEventListener('focus',pollRegister)
startAccess().catch(e=>{
  if(db)return fail(e)
  page('<section><h2>Register unavailable</h2><p>'+esc(e.message)+'</p><p>Check the clinic host and Wi-Fi, then reopen the app.</p></section>')
})
