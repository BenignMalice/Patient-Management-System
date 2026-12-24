'use strict'
let operator=null,staffSession='',switching=false
async function staffFetch(path,options){
  const res=await fetch(path,{...options,headers:{...options.headers,'X-Staff':staffSession}})
  if(res.status===401&&operator&&!switching)await switchStaff(true)
  return res
}
async function staffCall(action,data={}){
  const res=await staffFetch('/'+action,{method:'POST',headers:{'X-Session':token},body:JSON.stringify(data)})
  const info=await res.json()
  if(!res.ok)throw Error(info.error||'Access unavailable.')
  return info
}
function noteView(event,target=''){
  if(operator&&!switching)staffCall('view',{event,target}).catch(()=>notice('Activity could not be recorded. Check the connection.'))
}
function pinField(id,label){
  return '<label>'+label+'<input id="'+id+'" type="password" inputmode="numeric" autocomplete="off" maxlength="4" pattern="[0-9]{4}" required></label>'
}
function newPin(){
  const pin=$('#newPin').value
  if(!/^\d{4}$/.test(pin)||pin!==$('#repeatPin').value)throw Error('Enter the same four digits twice.')
  return pin
}
const choosePin=()=>grid(pinField('newPin','New PIN'),pinField('repeatPin','Repeat PIN'))
async function startAccess(){
  $('header').hidden=true
  const {setup,local}=await staffCall('access')
  if(setup&&!local)throw Error('Ask the administrator to set up access on the clinic PC first.')
  main.innerHTML='<section class="signin"><small>MSS · PATIENT REGISTER</small><h1>'+(setup?'Set up administrator':'Enter your PIN')+'</h1>'+
    (setup?'<p>Set up your own account first. Keep your PIN safe. There is no default PIN or in-app administrator recovery. Add your manager and staff under Staff access.</p><label>Your display name<input id="staffName" maxlength="60" autocomplete="off"></label>'+choosePin():
    pinField('loginPin','Personal four-digit PIN'))+
    '<p role="alert"></p><button type="button" class="primary">'+(setup?'Create administrator':'Sign in')+'</button></section>'
  const submit=$('.signin button'),pin=$('#loginPin'),error=$('.signin [role=alert]')
  async function signIn(){
    if(submit.disabled)return
    submit.disabled=true
    error.textContent=''
    try{
      const info=setup?await staffCall('bootstrap',{name:$('#staffName').value,pin:newPin()}):await staffCall('login',{pin:pin.value})
      operator=info.user
      staffSession=info.session
      await api('load')
      $('header').hidden=false
      $('[data-act=setup]').hidden=operator.role==='Staff'
      const bar=$('#userBar')
      bar.hidden=false
      bar.innerHTML='<b>'+esc(operator.name)+' · '+esc(operator.role)+'</b>'+
        (operator.role!=='Staff'?btn('procedures','Test & exam lists')+btn('accounts','Staff access'):'')+
        (info.audit?btn('audit','Activity audit'):'')+btn('ownPin','Change PIN')+btn('switch','Switch staff','','primary')
      home()
      linkState(db.mode==='Standalone'?'':'Connected')
      showBackup().catch(fail)
    }catch(e){
      if(operator){
        operator=null
        staffSession=''
        main.innerHTML='<section><h2>Register unavailable</h2><p>'+esc(e.message)+'</p><p>Close and reopen the register.</p></section>'
        return
      }
      error.textContent=e.message
      if(pin){pin.value='';pin.focus()}
    }finally{submit.disabled=false}
  }
  submit.onclick=signIn
  $('.signin').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();signIn()}}
  if(pin)pin.oninput=()=>{if(/^\d{4}$/.test(pin.value))signIn()}
  $('.signin input').focus()
}
async function switchStaff(expired=false){
  if(switching)return
  if(!expired&&$('form')&&!confirm('Discard this unsaved form and switch staff?'))return
  switching=true
  document.body.hidden=true
  dialog.close()
  releaseDoc()
  const launch=token
  try{
    await staffFetch('/logout',{method:'POST',headers:{'X-Session':token},signal:AbortSignal.timeout(3000)})
  }catch{}
  history.replaceState(null,'','/#'+launch)
  location.reload()
}
async function staffAccounts(){
  const {users}=await staffCall('accounts')
  modal('<h2>Staff access</h2><p>Give each person a different PIN. Staff have clinical access. Disable access to remove a staff member and keep their audit history. Only the administrator can manage manager accounts.</p>'+
    '<div class="account-list">'+users.map(u=>'<article><b>'+esc(u.name)+'</b> · '+esc(u.role)+(u.active?'':' · Disabled')+
      (u.role==='Admin'?'':'<div class="actions">'+btn('resetStaff',u.active?'Reset PIN':'Enable with new PIN',u.id)+(u.active?btn('disableStaff','Disable',u.id):'')+'</div>')+'</article>').join('')+
    '</div><div class="actions">'+btn('close','Close')+btn('addStaff','Add staff member','','primary')+'</div>')
}
function editStaff(op,id){
  modal('<h2>'+(op==='create'?'Add staff member':op==='reset'?'Reset PIN and enable account':'Change your PIN')+'</h2>'+
    (op==='create'?grid('<label>Display name<input id="staffName" maxlength="60" autocomplete="off"></label>','<label>Role<select id="staffRole"><option>Staff</option>'+(operator.role==='Admin'?'<option>Manager</option>':'')+'</select></label>'):op==='own'?pinField('oldPin','Current PIN'):'')+
    choosePin()+'<p>Use a unique four-digit PIN.</p><div class="actions">'+btn('close','Cancel')+'<button class="primary" id="saveStaff">Save PIN</button></div>')
  $('#saveStaff').onclick=async e=>{
    e.target.disabled=true
    try{
      const pin=newPin()
      if(op==='own'){
        await staffCall('change-pin',{pin,current:$('#oldPin').value})
        dialog.close()
        notice('PIN changed.')
      }else{
        await staffCall('account',{op,id,pin,name:$('#staffName')?.value,role:$('#staffRole')?.value})
        await staffAccounts()
      }
    }catch(err){fail(err)}finally{e.target.disabled=false}
  }
}
function auditEdit(row){
  const person=row.patientName||row.currentName
  const heading=person?'<p class="audit-patient"><b>'+(row.patientName?'Patient':'Current patient name')+'</b> · '+esc(person)+'</p>':''
  const value=(field,x)=>{
    if(x===''||x==null)return '<em>Blank</em>'
    const date=['Date of birth','Age recorded on','Visit date','Follow-up date'].includes(field)
    return esc(date?displayDate(x):x)
  }
  const details=(row.changes||[]).map(c=>
    '<div class="audit-change"><b>'+esc(c.field)+'</b>'+(c.context?' · '+esc(c.context):'')+
    '<div class="audit-values"><div><small>Original</small><div>'+value(c.field,c.before)+'</div></div>'+
    '<div><small>Changed to</small><div>'+value(c.field,c.after)+'</div></div></div></div>').join('')
  const legacy=row.changes===undefined?'<small>Original and revised values were not recorded for this entry.</small>':''
  return heading+esc(row.target)+(row.reason?'<p><b>Reason</b> · '+esc(row.reason)+'</p>'+
    (details||'<p><b>Changed fields</b> · '+esc(row.fields)+'</p>'+legacy):details)
}
async function activityAudit(before=0,term=''){
  const {rows,more}=await staffCall('audit',{before,term})
  modal('<h2>Activity audit</h2><label>Search by patient, staff, field, value, reason or number<input id="auditQuery" value="'+esc(term)+'" type="search" autocomplete="off"></label>'+
    '<div class="actions"><button id="auditSearch">Search activity</button>'+btn('close','Close')+'</div><div class="account-list">'+
    (rows.map(r=>'<article><b>'+esc(r.name)+'</b> · '+esc(r.action)+'<br>'+auditEdit(r)+'<br><small>'+esc(displayStamp(r.at)+r.at.slice(16,19)+' · '+r.desk+' · '+r.role)+'</small></article>').join('')||'<p>No matching activity.</p>')+
    '</div>'+(more?'<button id="older">Older entries</button>':''))
  dialog.scrollTop=0
  $('#auditSearch').onclick=()=>activityAudit(0,$('#auditQuery').value).catch(fail)
  if(more)$('#older').onclick=()=>activityAudit(rows.at(-1).id,term).catch(fail)
}
