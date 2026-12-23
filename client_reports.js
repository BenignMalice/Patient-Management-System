'use strict'

// The report is a live view. Keep edits separate from the underlying clinical record.
function clientReports(client='SLS',month='',refresh=false){
  const current=today().slice(0,7)
  const code=v=>v.company.trim().toUpperCase()
  const eligible=db.visits.filter(v=>['SLS','DOS'].includes(code(v)))
  const months=unique(eligible.map(v=>v.date.slice(0,7))).sort().reverse()
  month=month||(db.demo?months[0]:'')||current
  const scope=client+'-'+month
  const saved=db.demo?JSON.parse(sessionStorage.getItem('demoClientReports')||'{}'):(db.clientReports||{})
  const profile=saved[scope]||{notes:'',rows:{}}
  const visits=eligible.filter(v=>v.date.startsWith(month+'-'))
  const rows=visits.filter(v=>code(v)===client).sort((a,b)=>a.date.localeCompare(b.date)||(a.arrival||'99:99').localeCompare(b.arrival||'99:99')).map(v=>{
    const source={name:db.patients[v.pid].name,kind:v.kind,follow:v.follow?'Yes':'No',notes:''}
    if(client==='SLS')source.employee=v.employee||''
    const override=profile.rows[v.id]
    return {v,source,edited:!!override,values:{...source,...override}}
  })
  const labels={name:'Staff member',employee:'Employee no.',kind:'Visit type',follow:'Follow-up',notes:'Remarks'}
  const headers=['Date','Staff member',...(client==='SLS'?['Employee no.']:[]),'MSS number','Visit type','Follow-up','Remarks']
  const matrix=rows.map(({v,values:r})=>[displayDate(v.date),r.name,...(client==='SLS'?[r.employee]:[]),v.number,r.kind,r.follow,r.notes])
  const title=client+' monthly visit report'
  const period=monthName(month)
  const count=(n,word)=>n+' '+word+(n===1?'':'s')
  const totals=count(rows.length,'visit')+' · '+count(rows.filter(r=>r.values.follow==='Yes').length,'follow-up')
  const report={client,month}
  const filename=scope+'.docx'
  const tabs=['SLS','DOS'].map(c=>'<button data-client="'+c+'" aria-pressed="'+(client===c)+'">'+c+' <span>'+visits.filter(v=>code(v)===c).length+'</span></button>').join('')
  const list=matrix.map((row,i)=>'<tr>'+row.map(text=>'<td>'+esc(text)+'</td>').join('')+
    '<td class="report-action"><button class="link" data-report-row="'+i+'">'+(rows[i].edited?'Edit again':'Edit')+'</button></td></tr>').join('')
  const latest=months.find(m=>eligible.some(v=>code(v)===client&&v.date.startsWith(m+'-')))
  page('<div id="clientReports" data-month="'+month+'" data-client="'+client+'">'+head('Client reports')+
    '<div class="client-toolbar"><div class="client-tabs">'+tabs+'</div>'+
    '<div class="client-period"><button id="reportPrev" aria-label="Previous report month">‹</button>'+
    '<input aria-label="Report month" id="clientMonth" type="month" min="1000-01" max="9999-12" value="'+month+'">'+
    '<button id="reportNext" aria-label="Next report month">›</button></div>'+
    '<button id="reportNow">This month</button></div>'+
    '<p class="client-info">Provisional layout · Visits update automatically. Check the client and every entry before sharing. Edits here affect this report only.</p>'+
    (rows.length?'<section id="clientPaper"><small>MSS &nbsp; / &nbsp; CONFIDENTIAL</small><h2>'+title+'</h2>'+
    '<p>'+period+' &nbsp; | &nbsp; '+totals+'</p><div class="client-scroll" tabindex="0" role="region" aria-label="Monthly visit list"><table><thead><tr>'+
    headers.map(x=>'<th>'+x+'</th>').join('')+'<th class="report-action">Review</th></tr></thead><tbody>'+list+'</tbody></table></div>'+
    (profile.notes?'<h3>Report notes</h3><p class="client-notes">'+esc(profile.notes)+'</p>':'')+
    '<button class="link report-action" id="reportNotes">'+(profile.notes?'Edit report notes':'＋ Add report notes')+'</button></section>'+
    '<div class="actions client-exports"><button id="clientWord" class="primary">Download Word</button><button id="clientPrint">Print</button><button id="clientEmail">Email report</button></div>'+
    '<p>Keep printed and downloaded copies secure. Downloaded files are snapshots. Download a fresh copy after changes.</p>':
    '<section><h2>No '+client+' visits in '+period+'</h2><p>Saved visits for this client will appear here automatically.</p>'+
    (latest?'<button id="clientLatest">Open '+monthName(latest)+'</button>':'')+'</section>')+'</div>','clients')
  if(!refresh)noteView('Viewed client report',scope)
  for(const button of main.querySelectorAll('[data-client][aria-pressed]'))button.onclick=()=>clientReports(button.dataset.client,month)
  const picker=$('#clientMonth')
  function changeMonth(value){
    if(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value))clientReports(client,value)
    else picker.value=month
  }
  picker.onchange=()=>changeMonth(picker.value)
  $('#reportPrev').onclick=()=>changeMonth(previousMonth(month))
  $('#reportNext').onclick=()=>{
    const d=new Date(month+'-01T12:00:00Z')
    d.setUTCMonth(d.getUTCMonth()+1)
    changeMonth(d.toISOString().slice(0,7))
  }
  $('#reportNow').onclick=()=>changeMonth(current)
  if(!rows.length){
    if($('#clientLatest'))$('#clientLatest').onclick=()=>changeMonth(latest)
    return
  }
  const paper=$('#clientPaper')
  const scroll=$('.client-scroll')
  function editor(row){
    const base=row?row.source:{notes:''}
    const before=row?row.values:{notes:profile.notes}
    const keys=row?['name',...(client==='SLS'?['employee']:[]),'kind','follow','notes']:['notes']
    const fields=keys.map(k=>{
      const label=row?labels[k]:'Report notes'
      if(k==='notes')return '<label>'+label+'<textarea data-report-key="notes" rows="4" maxlength="3000"></textarea></label>'
      if(k==='follow')return '<label>'+label+'<select data-report-key="follow"><option>Yes</option><option>No</option></select></label>'
      return '<label>'+label+'<input data-report-key="'+k+'" maxlength="500" '+(k==='employee'?'':'required')+'></label>'
    })
    modal('<div id="clientEditor"><h2>'+client+' · '+period+'</h2>'+
      (row?'<p>'+displayDate(row.v.date)+' · '+esc(row.v.number)+'</p>':'')+
      '<p>Only include information approved for this client. Changes do not edit the patient file.</p>'+
      '<div class="client-fields">'+fields.join('')+'</div>'+
      (row?'<button id="restoreReportRow" class="link">Restore visit values</button>':'')+
      '<label>Reason for report edit<input id="clientReason" required maxlength="500"></label>'+
      '<div class="actions">'+btn('close','Cancel')+'<button id="clientSave" class="primary">Save report</button></div></div>')
    const inputs=Array.from(dialog.querySelectorAll('[data-report-key]'))
    const populate=data=>inputs.forEach(el=>el.value=data[el.dataset.reportKey])
    populate(before)
    if(row)$('#restoreReportRow').onclick=()=>populate(base)
    $('#clientSave').onclick=async e=>{
      const button=e.currentTarget
      if(inputs.some(el=>!el.reportValidity()))return
      button.disabled=true
      try{
        const values=Object.fromEntries(inputs.map(el=>[el.dataset.reportKey,el.value.trim()]))
        if(row&&(!values.name||!values.kind))throw Error('Enter the name and visit type.')
        const editReason=checkReason($('#clientReason').value)
        const visit=row?.v.id||''
        const x=scroll.scrollLeft,y=scroll.scrollTop,top=window.scrollY
        if(db.demo){
          if(row){
            const changed=keys.filter(k=>values[k]!==base[k])
            if(changed.length)profile.rows[visit]=Object.fromEntries(changed.map(k=>[k,values[k]]))
            else delete profile.rows[visit]
          }else profile.notes=values.notes
          saved[scope]=profile
          sessionStorage.setItem('demoClientReports',JSON.stringify(saved))
          noteView('Edited client report',scope,editReason,'Report',keys.filter(k=>before[k]!==values[k]).map(k=>({field:labels[k],before:before[k],after:values[k]})))
        }else await api('client-report',JSON.stringify({...report,visit,values,editReason}))
        if(!paper.isConnected)return
        clientReports(client,month,true)
        $('.client-scroll').scrollTo(x,y)
        window.scrollTo(0,top)
        notice('Report saved.')
      }catch(err){fail(err)}finally{button.disabled=false}
    }
  }
  for(const b of paper.querySelectorAll('[data-report-row]'))b.onclick=()=>editor(rows[Number(b.dataset.reportRow)])
  $('#reportNotes').onclick=()=>editor(null)
  $('#clientWord').onclick=async e=>{
    const button=e.currentTarget
    button.disabled=true
    try{
      let blob
      if(db.demo){
        blob=demoWord(title,period+' | '+totals,headers,matrix,profile.notes)
        noteView('Downloaded client report',scope)
      }else{
        const response=await staffFetch('/client-word',{method:'POST',headers:{'X-Session':token,'X-Version':String(db.version)},body:JSON.stringify(report)})
        if(!response.ok)throw Error((await response.json()).error||'Unable to download this report.')
        blob=await response.blob()
      }
      if(!paper.isConnected)return
      const a=document.createElement('a')
      a.href=URL.createObjectURL(blob)
      a.download=filename
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),30000)
    }catch(err){fail(err)}finally{button.disabled=false}
  }
  $('#clientPrint').onclick=()=>{
    noteView('Requested client report print',scope)
    window.print()
  }
  $('#clientEmail').onclick=()=>{
    const subject=title+' - '+period
    const demo=db.demo||db.practice
    modal('<h2>Email '+client+' report</h2><p>'+esc(subject)+'<br>'+esc(filename)+' · '+totals+'</p>'+
      (demo?'<p>Preview only. Live email requires the Windows register and classic Outlook.</p>':
      '<label>Approved recipient for '+client+'<input id="clientRecipient" type="email" required autocomplete="off"></label>'+
      '<p>Verify the recipient and attachment in Outlook before sending. The draft will contain confidential patient names.</p>')+
      '<div class="actions">'+btn('close',demo?'Close':'Cancel')+(demo?'':'<button class="primary" id="clientDraft">Open Outlook draft</button>')+'</div>')
    if(demo)return
    $('#clientDraft').onclick=async e=>{
      const recipient=$('#clientRecipient'),button=e.currentTarget
      if(!recipient.reportValidity())return
      button.disabled=true
      try{
        await api('email',JSON.stringify({...report,recipient:recipient.value.trim().toLowerCase()}))
        if(button.isConnected){dialog.close();notice('Review the report and recipient in Outlook.')}
      }catch(err){fail(err)}finally{button.disabled=false}
    }
  }
}
