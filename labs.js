'use strict'
// Offline OCR only proposes values. No ranges or diagnoses are supplied by the app.
const labLabels={
  wbc:'WBC',gran:'Gran',granulocytes:'Gran',lymph:'Lymph',lymphocytes:'Lymph',mono:'Mono',monocytes:'Mono',
  rbc:'RBC',hb:'Hb',hgb:'Hb',haemoglobin:'Hb',hemoglobin:'Hb',hct:'HCT',mcv:'MCV',mch:'MCH',mchc:'MCHC',
  plt:'Platelets',platelets:'Platelets',rdw:'RDW',mpv:'MPV',na:'Sodium',sodium:'Sodium',k:'Potassium',
  potassium:'Potassium',cl:'Chloride',chloride:'Chloride',glucose:'Glucose',urea:'Urea',creatinine:'Creatinine',
  ph:'pH',pco2:'PCO2',po2:'PO2',be:'BE',hco3:'HCO3',thb:'tHb',so2:'SO2',haematocrit:'Haematocrit'
}
Object.assign(labLabels,{
  neut:'Neutrophils',neu:'Neutrophils',neutrophils:'Neutrophils',lym:'Lymph',mon:'Mono',
  eos:'Eosinophils',eosinophils:'Eosinophils',baso:'Basophils',basophils:'Basophils',
  hematocrit:'Hematocrit',mchc:'MCHC',hba1c:'HbA1c',esr:'ESR',crp:'CRP',
  alt:'ALT',ast:'AST',alp:'ALP',ggt:'GGT',bilirubin:'Bilirubin',albumin:'Albumin',
  bun:'BUN',egfr:'eGFR',calcium:'Calcium',magnesium:'Magnesium',lactate:'Lactate',
  cholesterol:'Cholesterol',hdl:'HDL',ldl:'LDL',triglycerides:'Triglycerides',tsh:'TSH',
  'd-dimer':'D-dimer',troponin:'Troponin',fbs:'FBS',rbs:'RBS',inr:'INR',pt:'PT',aptt:'APTT',
  malaria:'Malaria',dengue:'Dengue',typhoid:'Typhoid',syphilis:'Syphilis',hiv:'HIV',
  hbsag:'HBsAg',hcv:'HCV','covid-19':'COVID-19',hcg:'hCG'
})
const labPhrases=new Map([
  ['white blood cells','WBC'],['red blood cells','RBC'],['blood glucose','Blood glucose'],
  ['fasting blood glucose','Fasting blood glucose'],['random blood glucose','Random blood glucose'],
  ['total bilirubin','Total bilirubin'],['direct bilirubin','Direct bilirubin'],
  ['total protein','Total protein'],['total cholesterol','Total cholesterol'],
  ['uric acid','Uric acid'],['troponin i','Troponin I'],['troponin t','Troponin T'],
  ['malaria rapid test','Malaria rapid test'],['malaria smear','Malaria smear'],
  ['dengue ns1','Dengue NS1'],['dengue igg','Dengue IgG'],['dengue igm','Dengue IgM'],
  ['pregnancy test','Pregnancy test'],['hepatitis b','Hepatitis B'],['hepatitis c','Hepatitis C']
])
const labUnit=/^(%|(?:[x×]?\s*10(?:[³⁶⁹]|\^?(?:12|9|6|3)|¹²)|[munpµμ]?mol|[munpµμ]?g|[mk]?i?u|meq|cells?)\s*\/\s*(?:[uµμmd]?l|mm³)|mm\s*hg|mm\s*\/\s*h(?:r)?|fl|pg|seconds?|sec|s)(?=\s|$|[([])/i
const labRange=/^[([]?\s*([+−-]?\d+(?:[.,]\d+)?\s*(?:[-–—−]|to)\s*[+−-]?\d+(?:[.,]\d+)?|[<>≤≥]=?\s*\d+(?:[.,]\d+)?)(?=$|\s|[)\]])/i
const labKey=s=>s.normalize('NFKC').toLowerCase().replace(/[:+%#-]+$/,'')
const labCenter=w=>(w.bbox.y0+w.bbox.y1)/2
function labRows(words){
  const rows=[],used=new Set()
  // Some analysers print label and value as a single word, e.g. Hb:13.2.
  const sorted=words.flatMap(w=>{
    const i=w.text.search(/[:=]/)
    if(i<1||i===w.text.length-1||!/[a-z]/i.test(w.text.slice(0,i)))return [w]
    const split=w.bbox.x0+(w.bbox.x1-w.bbox.x0)*(i+1)/w.text.length
    return [{...w,text:w.text.slice(0,i),bbox:{...w.bbox,x1:split}},
      {...w,text:w.text.slice(i+1),bbox:{...w.bbox,x0:split}}]
  }).sort((a,b)=>a.bbox.x0-b.bbox.x0)
  const otherColumns=sorted.filter(w=>/^(previous|prior|prev\.?|historical|reference|normal|range)$/i.test(w.text))

  // Multiple collection dates or times can surround empty result cells.
  // Never assume the first populated column is the current specimen.
  const stamps=sorted.filter(w=>/^(?:\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}:\d{2}(?::\d{2})?)$/.test(w.text))
  const headers=[]
  for(const stamp of stamps){
    const height=stamp.bbox.y1-stamp.bbox.y0
    const y=labCenter(stamp)
    const group=headers.find(h=>Math.abs(h.y-y)<height*.6)
    if(group)group.right=stamp.bbox.x1
    else headers.push({x:stamp.bbox.x0,y,height,right:0})
  }
  for(const label of sorted){
    if(used.has(label))continue
    const key=labKey(label.text)
    if(!Object.hasOwn(labLabels,key)&&!['white','red','blood','fasting','random','direct','total','uric','pregnancy','hepatitis'].includes(key))continue
    const height=label.bbox.y1-label.bbox.y0
    const right=sorted.filter(w=>w.bbox.x0>=label.bbox.x1&&w.bbox.x0-label.bbox.x1<height*34&&
      Math.abs(labCenter(w)-labCenter(label))<height*0.61&&!/^[|:=]+$/.test(w.text))
    let test=labLabels[key]
    for(const n of [2,1]){
      const phrase=[key,...right.slice(0,n).map(w=>labKey(w.text))].join(' ')
      if(right.length>=n&&labPhrases.has(phrase)){
        test=labPhrases.get(phrase)
        right.splice(0,n).forEach(w=>used.add(w))
        break
      }
    }
    if(!test)continue
    const differential=['Gran','Lymph','Mono','Neutrophils','Eosinophils','Basophils'].includes(test)
    if(/^count$|^\(rel\)$/i.test(right[0]?.text))right.shift()
    let marker=label.text.match(/[%#]$/)?.[0]
    if(differential&&/^[%#]$/.test(right[0]?.text))marker=right.shift().text
    const start=right[0]
    if(!start||used.has(start)||start.bbox.x0-label.bbox.x1>height*23)continue
    let token=right.shift(),value=token.text,unit='',flag=false
    const tokens=[token]
    function take(){
      token=right.shift()
      tokens.push(token)
      return token.text
    }
    if(/^(?:[<>≤≥]=?|[-+−])$/.test(value)&&right.length)value+=take()
    if(/^(?:not|non)$/i.test(value)&&/^(?:detected|reactive)$/i.test(right[0]?.text))value+=' '+take()
    const qualitative=/^(?:positive|negative|reactive|non[- ]?reactive|(?:not )?detected|indeterminate|trace)$/i.test(value)
    // A colon between digits can be an OCR error or a printed ratio.
    const unclearNumber=/^\d+:\d+$/.test(value)
    if(unclearNumber)value=''
    if(!qualitative&&!unclearNumber){
      // Avoid interpreting assay names (HIV 1 & 2) or a broken decimal as a result.
      if(['HIV','HCV','HBsAg','COVID-19','Hepatitis B','Hepatitis C'].includes(test))continue
      if(/^(?:[.,]\d*|[eE][+-]?\d+)$/.test(right[0]?.text))continue
      const match=value.match(/^([<>≤≥]=?)?([+−-]?(?:\d+(?:[.,]\d+)?|[.,]\d+))([HL*↑↓])?(.*)$/)
      if(!match)continue
      value=(match[1]||'')+match[2]
      flag=!!match[3]
      if(match[4]){
        if(match[4].match(labUnit)?.[1]!==match[4])continue
        unit=match[4]
      }
      // Never use the first bound of an unbracketed range or a unit multiplier as a result.
      if(/^(?:[-–—−]|to)(?:\d|$)/i.test(right[0]?.text)||/^10[369]?$/.test(value)&&/^[/^³⁶⁹]/.test(right[0]?.text))continue
      if(/^[HL*↑↓]$/.test(right[0]?.text)){take();flag=true}
    }
    const tail=right.map(w=>w.text).join(' ')
    const separate=unit?'':tail.match(labUnit)?.[1]||''
    unit=unit||separate
    const rest=tail.slice(separate.length).trim()
    const range=rest.match(labRange)?.[1]||''
    const suffix=!differential?'':unit==='%'||marker==='%'?' (%)':unit.includes('10')||marker==='#'?' (absolute)':''
    // A flattened superscript must never turn a multiplier into a literal 103 or 106.
    const exponent=/^[x×]?\s*10(?:[369]|12)\s*\//i.test(unit)
    if(exponent)unit=''
    // A blank result cell may leave the previous measurement directly after the label.
    const underOtherHeader=otherColumns.some(w=>w.bbox.y1<label.bbox.y0&&
      label.bbox.y0-w.bbox.y1<height*55&&start.bbox.x0>=w.bbox.x0-height*.65&&
      start.bbox.x0<=w.bbox.x1+height*.4)
    const header=headers.filter(h=>h.right&&h.y<label.bbox.y0&&label.bbox.y0-h.y<height*55&&
      start.bbox.x1>=h.x-height&&start.bbox.x0<=h.right+height).sort((a,b)=>b.y-a.y)[0]
    const ambiguous=!!header||underOtherHeader||(!separate&&!range&&/^[+−-]?(?:\d+(?:[.,]\d+)?|positive|negative|reactive|non-reactive)(?:\s|$)/i.test(tail))
    if(ambiguous){value='';unit=''}
    const confidence=Math.min(label.confidence,...tokens.map(w=>w.confidence))
    for(const w of tokens)used.add(w)
    const end=right.find(w=>Object.hasOwn(labLabels,labKey(w.text))&&w.bbox.x0>token.bbox.x1)
    rows.push({test:test+suffix,value,unit,range:ambiguous?'':range,confidence,ambiguous,header,exponent,unclearNumber,
      resultBox:tokens.length===1?start.bbox:null,readings:[start.text],
      uncertain:exponent||unclearNumber||ambiguous||confidence<80||flag||(differential&&!suffix)||(!unit&&!qualitative)||!!(rest&&!range&&!end),
      x:label.bbox.x0,y:labCenter(label),height,right:end?Math.max(token.bbox.x1,end.bbox.x0-height*.65):right.at(-1)?.bbox.x1||token.bbox.x1})
  }
  return rows.sort((a,b)=>a.y-b.y||a.x-b.x)
}

// PDF.js gives each run a baseline. Split the run into positioned words for the same parser.
function pdfLabWords(items,viewport,util){
  const words=[]
  for(const item of items){
    if(!item.str?.trim())continue
    const m=util.transform(viewport.transform,item.transform)
    if(m[0]<=0||Math.abs(m[1])>Math.abs(m[0])*0.1)continue
    const height=Math.hypot(m[2],m[3]),step=item.width*viewport.scale/item.str.length
    for(const match of item.str.matchAll(/\S+/gu)){
      const x0=m[4]+step*match.index
      words.push({text:match[0],confidence:100,bbox:{x0,x1:x0+step*match[0].length,y0:m[5]-height,y1:m[5]}})
    }
  }
  return words
}

async function* labPages(blob,pdf,extract=false){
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
        if(extract){
          const content=await page.getTextContent().catch(()=>null)
          if(content){
            canvas.textItems=content.items
            canvas.textWords=pdfLabWords(content.items,viewport,reader.Util)
            const ops=await page.getOperatorList()
            canvas.hasImages=ops.fnArray.some(n=>n===reader.OPS.paintImageXObject||n===reader.OPS.paintInlineImageXObject)
          }
        }
        yield canvas
        page.cleanup()
      }
    }finally{await task.destroy()}
  }else{
    if(blob.type==='image/heic'){
      const photos=await documentPages(blob,'heic')
      try{
        if(photos.numPages>4)throw Error('Split into files of up to four photos.')
        for(let i=1;i<=photos.numPages;i++)yield labPhoto(await photos.render(i))
      }finally{photos.destroy()}
    }else{
      const img=await createImageBitmap(blob)
      try{yield labPhoto(img)}finally{img.close()}
    }
  }
}
function labPhoto(img){
  const scale=Math.min(2,2400/Math.max(img.width,img.height))
  const canvas=document.createElement('canvas')
  canvas.width=img.width*scale
  canvas.height=img.height*scale
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='white'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.drawImage(img,0,0,canvas.width,canvas.height)
  return canvas
}
function labIds(text,ids){
  for(const match of text.matchAll(/\bMSS\s*(\d{8})\s*\.\s*(\d{2,})([a-z]*)\b/gi)){
    ids.add('MSS'+match[1]+'.'+match[2]+match[3].toUpperCase())
  }
}
function mergeLabReadings(rows,found){
  for(const next of found){
    const same=rows.find(r=>Math.abs(r.y-next.y)<Math.max(r.height,next.height)*0.65&&
      Math.abs(r.x-next.x)<Math.max(r.height,next.height)*1.6)
    if(!same){rows.push(next);continue}
    if(same.resultBox&&next.resultBox){
      same.readings.push(...next.readings)
      const a=same.resultBox,b=next.resultBox
      same.resultBox=a.x1>b.x0&&b.x1>a.x0&&a.y1>b.y0&&b.y1>a.y0?
        {x0:Math.min(a.x0,b.x0),x1:Math.max(a.x1,b.x1),y0:Math.min(a.y0,b.y0),y1:Math.max(a.y1,b.y1)}:null
    }else same.resultBox=null
    same.uncertain ||= next.uncertain
    same.ambiguous ||= next.ambiguous
    same.header ||= next.header
    same.exponent ||= next.exponent
    same.unclearNumber ||= next.unclearNumber
    if(same.ambiguous)same.value=same.unit=same.range=''

    same.right=Math.max(same.right,next.right)
    if(same.test!==next.test||same.value!==next.value){
      // A staff member must resolve conflicting readings from the original.
      same.value=''
      same.uncertain=true
      same.conflict=true
      if(same.test!==next.test)same.test=''
      continue
    }
    for(const k of ['unit','range']){
      if(same[k+'Conflict'])continue
      if(!same[k])same[k]=next[k]
      else if(next[k]&&same[k].replace(/\s/g,'')!==next[k].replace(/\s/g,'')){
        same[k]=''
        same[k+'Conflict']=true
        same.uncertain=true
      }
    }
  }
}
function labStrip(canvas,row){
  const strip=document.createElement('canvas'),h=row.height
  const x=Math.max(0,row.x-h*.5),y=Math.max(0,row.y-h)
  const width=Math.min(canvas.width-x,row.right-x+h*.4),height=Math.min(canvas.height-y,2*h)
  const scale=Math.min(1,1400/width,160/height)
  strip.width=Math.ceil(width*scale)
  strip.height=Math.ceil(height*scale)
  strip.setAttribute('aria-label','Original report row')
  strip.className='lab-strip'
  strip.getContext('2d').drawImage(canvas,x,y,width,height,0,0,strip.width,strip.height)
  return strip
}
// Find the rotation that best aligns text edges into rows. Use a small copy
// and ignore weak edges so uneven lighting contributes less than printed text.
function labTilt(page){
  const scale=Math.min(1,900/Math.max(page.width,page.height))
  const sample=document.createElement('canvas')
  const w=sample.width=Math.round(page.width*scale),h=sample.height=Math.round(page.height*scale)
  if(Math.min(w,h)<90)return 0
  const ctx=sample.getContext('2d')
  ctx.drawImage(page,0,0,w,h)
  const data=ctx.getImageData(0,0,w,h).data
  const xs=[],ys=[]
  for(let y=2;y<h-2;y++){
    for(let x=2;x<w-2;x++){
      const i=(y*w+x)*4
      if(data[i+1]-data[i+4*w+1]>45){xs.push(x);ys.push(y)}
    }
  }
  if(xs.length<250)return 0
  const counts=new Uint32Array(h+w+2)
  function score(degrees){
    counts.fill(0)
    const slope=Math.tan(degrees*Math.PI/180)
    let sum=0
    for(let i=0;i<xs.length;i++){
      const bin=Math.round(ys[i]+w/2+xs[i]*slope)
      sum+=counts[bin]++
    }
    return sum
  }
  const base=score(0)
  let best=base,angle=0
  function check(t){
    const value=score(t)
    if(value>best){best=value;angle=t}
  }
  for(let i=-12;i<=12;i++)check(i)
  const coarse=angle
  for(let i=-5;i<=5;i++)check(coarse+i/5)
  return best>base*1.12&&Math.abs(angle)>=0.4?angle:0
}
function rotateLab(original,angle){
  const canvas=document.createElement('canvas')
  const radians=angle*Math.PI/180
  const c=Math.abs(Math.cos(radians)),s=Math.abs(Math.sin(radians))
  canvas.width=Math.round(original.width*c+original.height*s)
  canvas.height=Math.round(original.width*s+original.height*c)
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  ctx.fillStyle='white'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.translate(canvas.width/2,canvas.height/2)
  ctx.rotate(radians)
  ctx.drawImage(original,-original.width/2,-original.height/2)
  return canvas
}
// Estimate local paper brightness from the lighter pixels in each tile.
// Smoothly interpolate between tiles to avoid drawing seams through digits.
function correctLabLighting(page){
  const w=page.width,h=page.height,tile=64
  const nx=Math.ceil(w/tile),ny=Math.ceil(h/tile)
  const copy=rotateLab(page,0),ctx=copy.getContext('2d')
  const pixels=ctx.getImageData(0,0,w,h),d=pixels.data
  const paper=new Float32Array(nx*ny),bin=new Uint16Array(256)
  let dim=0
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
    bin.fill(0)
    let count=0
    for(let y=j*tile;y<Math.min(h,(j+1)*tile);y+=2){
      for(let x=i*tile;x<Math.min(w,(i+1)*tile);x+=2){
        bin[d[4*(y*w+x)+1]]++
        count++
      }
    }
    let level=255,left=count*.15
    while(level>0&&(left-=bin[level])>0)level--
    if(level<210)dim++
    paper[j*nx+i]=Math.max(60,level)
  }
  if(dim<paper.length*.08)return page
  for(let y=0;y<h;y++){
    const v=Math.max(0,Math.min(ny-1,y/tile-.5)),j=Math.floor(v)
    const top=j*nx,bottom=Math.min(ny-1,j+1)*nx
    for(let x=0;x<w;x++){
      const u=Math.max(0,Math.min(nx-1,x/tile-.5)),i=Math.floor(u),k=Math.min(nx-1,i+1)
      const a=paper[top+i]+(paper[top+k]-paper[top+i])*(u-i)
      const b=paper[bottom+i]+(paper[bottom+k]-paper[bottom+i])*(u-i)
      const gain=255/(a+(b-a)*(v-j)),offset=4*(y*w+x)
      for(let c=0;c<3;c++)d[offset+c]*=gain
    }
  }
  ctx.putImageData(pixels,0,0)
  return copy
}
// Detect long printed rules before erasing either axis so crossings don't
// break a vertical line into short segments. Only alter the OCR copy.
function removeLabGrid(image){
  const {data,width,height}=image
  const lines=[]
  function trace(length,count,step,stride){
    const limit=Math.max(90,Math.ceil(length*.10))
    for(let n=0;n<count;n++){
      const offset=n*stride
      let start=0
      for(let i=0;i<=length;i++){
        const pos=(offset+i*step)*4
        if(i<length&&data[pos]<155&&data[pos+1]<155&&data[pos+2]<155)continue
        if(i-start>=limit)lines.push([offset+start*step,step,i-start])
        start=i+1
      }
    }
  }
  trace(width,height,1,width)
  trace(height,width,width,1)
  if(!lines.some(l=>l[1]===1)||!lines.some(l=>l[1]===width))return false
  for(const [offset,step,length] of lines){
    for(let n=0;n<length;n++){
      const pos=4*(offset+n*step)
      // Clear pale antialiasing at the rule edge without touching dark glyphs.
      const across=4*(step===1?width:1)
      for(const edge of [pos-across,pos+across]){
        if(data[edge]>154&&data[edge+1]>154&&data[edge+2]>154)
          data[edge]=data[edge+1]=data[edge+2]=255
      }
      data[pos]=data[pos+1]=data[pos+2]=255
    }
  }
  return true
}
// Re-read a disputed number in isolation. Keep the unmodified pixels for
// review and avoid guessing missing decimal places from reference ranges.
function labNumberCrop(page,box,scale){
  const h=box.y1-box.y0,w=box.x1-box.x0
  if(h<6||w<3||w>h*12||h>240)return
  const pad=Math.ceil(h*.18)
  const crop=document.createElement('canvas')
  crop.width=Math.ceil((w+2*pad)*scale)+32
  crop.height=Math.ceil((h+2*pad)*scale)+32
  const ctx=crop.getContext('2d')
  ctx.fillStyle='white'
  ctx.fillRect(0,0,crop.width,crop.height)
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(page,box.x0-pad,box.y0-pad,w+2*pad,h+2*pad,16,16,crop.width-32,crop.height-32)
  return crop
}
async function recheckLabNumbers(worker,rows,original,processed,active,status){
  const pending=rows.filter(r=>r.resultBox&&r.test&&!r.value&&!r.ambiguous&&(r.conflict||r.unclearNumber))
  if(!pending.length)return
  for(const [index,row] of pending.slice(0,12).entries()){
    if(!active())return
    status.textContent='Checking unclear number '+(index+1)+' of '+Math.min(12,pending.length)+'…'
    const crop=labNumberCrop(original,row.resultBox,2)
    if(!crop)continue
    row.detail=crop
    try{
      await worker.setParameters({tessedit_pageseg_mode:'8'})
      const readings=[]
      for(const image of [crop,labNumberCrop(processed,row.resultBox,3)]){
        if(!active())return
        const {data}=await worker.recognize(image)
        if(!(data.confidence>=85))break
        readings.push(data.text.trim())
      }
      const [first,second]=readings
      // Do not infer decimals or signs. At least one full-page pass must
      // corroborate the digits and separator position seen in both crops.
      if(first&&first===second&&/^[+−-]?\d{1,6}[.,]\d{1,5}$/.test(first)&&
         row.readings.some(v=>v===first||v===first.replace(/[.,]/,':')))row.retry=first
    }catch{
      // A failed optional check must not discard the other extracted rows.
      break
    }
  }
}
async function scanLab(blob,pdf,active,status,showPage){
  let worker
  const rows=[],ids=new Set(),emptyPages=[],stamps=new Set()
  async function read(canvas,mode){
    if(!window.Tesseract)await new Promise((resolve,reject)=>{
      const script=document.createElement('script')
      script.src='/ocr/tesseract.min.js'
      script.onload=resolve
      script.onerror=reject
      document.head.append(script)
    })
    worker??=await Tesseract.createWorker('eng',1,{
      workerPath:'/ocr/worker.min.js',workerBlobURL:false,corePath:'/ocr/tesseract-core-lstm.wasm.js',
      langPath:'/ocr',cacheMethod:'none',errorHandler:()=>{}
    })
    if(!active())return []
    await worker.setParameters({tessedit_pageseg_mode:mode})
    const {data}=await worker.recognize(canvas,{}, {blocks:true,text:true})
    labIds(data.text,ids)
    specimenStamps(data.text,stamps)
    const words=(data.blocks||[]).flatMap(b=>b.paragraphs.flatMap(p=>p.lines.flatMap(l=>l.words)))
    return labRows(words)
  }
  try{
    let page=0
    for await(const canvas of labPages(blob,pdf,true)){
      if(!active())break
      showPage?.(canvas)
      status.textContent='Reading page '+(++page)+' on this device…'
      const found=[]
      if(canvas.textItems){
        labIds(canvas.textItems.map(t=>t.str).join(' '),ids)
        specimenStamps(canvas.textItems.map(t=>t.str).join(' '),stamps)
        const textRows=labRows(canvas.textWords)
        found.push(...textRows.map(row=>({...row,source:'PDF text'})))
      }
      let original=canvas
      // An embedded table can coexist with scanned content. Check raster pages as well.
      if(!found.length||canvas.hasImages){
        for(const angle of [0,90,270,180]){
          if(!active())break
          if(angle)status.textContent='Checking page '+page+' at '+angle+'°…'
          original=angle?rotateLab(canvas,angle):canvas
          // Keep the text layer and raster in the same coordinate system.
          const tilt=found.length?0:labTilt(original)
          if(tilt)original=rotateLab(original,tilt)
          const balanced=correctLabLighting(original)
          const enhanced=rotateLab(balanced,0)
          const ctx=enhanced.getContext('2d'),pixels=ctx.getImageData(0,0,enhanced.width,enhanced.height)
          const grid=removeLabGrid(pixels)
          let table
          if(grid){
            status.textContent='Reading table cells on page '+page+'…'
            table=rotateLab(balanced,0)
            table.getContext('2d').putImageData(pixels,0,0)
          }
          const d=pixels.data
          for(let i=0;i<d.length;i+=4){
            if(d[i]>d[i+1]+22&&d[i]>d[i+2]+15){
              const boost=grid?d[i]-d[i+1]:65
              d[i]=d[i+1]=d[i+2]=Math.max(0,d[i+1]-boost)
            }
          }
          ctx.putImageData(pixels,0,0)
          mergeLabReadings(found,await read(enhanced,'11'))
          if(!active())break
          if(!angle||found.length){
            status.textContent='Checking printed rows on page '+page+'…'
            mergeLabReadings(found,await read(table||balanced,'6'))
          }
          if(found.length){
            if(active())await recheckLabNumbers(worker,found,original,enhanced,active,status)
            break
          }
        }
      }
      if(!found.length)emptyPages.push(page)
      for(const row of found.sort((a,b)=>a.y-b.y||a.x-b.x)){
        if(rows.length>=100)throw Error('Too many results')
        let strip=labStrip(original,row)
        if(row.header){
          // Keep the date headings and the result cells at the same horizontal scale.
          const bounds={x:Math.min(row.x,row.header.x),right:Math.max(row.right,row.header.right)}
          const heading=labStrip(original,{...row.header,...bounds})
          const cells=labStrip(original,{...row,...bounds})
          strip.width=Math.max(heading.width,cells.width)
          strip.height=heading.height+cells.height
          const ctx=strip.getContext('2d')
          ctx.drawImage(heading,0,0,strip.width,heading.height)
          ctx.drawImage(cells,0,heading.height,strip.width,cells.height)
          strip.setAttribute('aria-label','Collection headings and result row')
        }
        rows.push({...row,page,strip})
      }
    }
    return {rows,ids,emptyPages,stamps}
  }finally{await worker?.terminate()}
}

const labFields={test:'Test',value:'Result',unit:'Unit',range:'Reference range'}
const readableLab=f=>f.category==='Laboratory results'&&['png','jpg','jpeg','webp','bmp','heic','pdf'].includes(f.ext)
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
    el.innerHTML='<b></b>'+(queue.includes(f.id)?' '+tag('New'):'')+'<p>'+esc(f.filename)+'<br><small>Uploaded '+esc(displayStamp(f.created))+(f.labs?.collected?' · Collected '+displayStamp(f.labs.collected):'')+'</small></p>'+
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
      const pending=ids.filter(id=>queue.includes(id)).concat(queue.filter(id=>!ids.includes(id)))
      if(pending.length)reviewLab(pending[0],pending.slice(1)).catch(fail)
      else notice('Lab report order confirmed.')
    }catch(e){fail(e)}finally{save.disabled=false}
  }
}

function reviewUploads(visitId,count){
  if(!count)return false
  const visit=mine(patient).find(v=>v.id===visitId)
  // Both upload paths append attachments in selection order. Never reopen older files on edit.
  const batch=filesFor(visit).slice(-count)
  const notes=batch.filter(f=>f.category==='Examination notes'&&readableExam(f)).map(f=>f.id)
  const added=batch.filter(isLab)
  if(notes.length&&!added.length){
    readExam(notes[0],notes.slice(1)).catch(fail)
    return true
  }
  if(!added.length)return false
  const queue=added.filter(readableLab).map(f=>f.id).concat(notes)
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
  if(!readableLab(f))return '<p>To extract results, attach a JPEG, PNG, WebP, BMP, HEIC or PDF.</p>'
  const summary=f.labs?'<p>Reviewed lab results · '+esc(displayStamp(f.labs.confirmedAt))+' · '+esc(f.labs.reviewer||'Reviewer unavailable')+(f.labs.collected?' · Collected '+displayStamp(f.labs.collected):'')+'</p>'+
    table(Object.values(labFields),f.labs.rows.map(row=>Object.keys(labFields).map(k=>esc(row[k]||'—')))):''
  return '<div class="lab-summary">'+summary+btn('extractLab',f.labs?'Edit reviewed results':'Extract results',f.id,'primary')+'</div>'
}
function labEditor(container,r){
  const row=document.createElement('fieldset')
  row.innerHTML='<legend>'+esc(r.source==='Selected area'?'Selected area · Check full report':r.page?'Page '+r.page+' · '+(r.source||'OCR')+' suggestion':'Manual review')+'</legend>'+
    (r.header?'<small>Multiple dates or times. Check the collection column against the original. Enter only the result for this visit or remove the row.</small>':
      r.ambiguous?'<small>Possible previous result or reference column. Enter the current result only if clear on the original. Otherwise remove this row.</small>':
      r.retry?'<small>Initial readings differed. Compare the enlarged number with the full row before using the suggestion.</small>':
      r.unclearNumber?'<small>Unclear punctuation between digits. Check the original before entering the result.</small>':
      r.conflict?'<small>Readings disagree. Check the original and enter the missing fields.</small>':
      r.uncertain&&!r.exponent?'<small>Check the reading, units and column against the original.</small>':'')+
    (r.exponent?' <small>Check the printed exponent and verify the complete unit against the original.</small>':'')+
    '<div class="lab-inputs">'+Object.entries(labFields).map(([k,title])=>
      '<label>'+title+'<input autocomplete="off" maxlength="100" data-col="'+k+'" value="'+esc(r[k])+'" '+(['test','value'].includes(k)?'required':'')+'></label>').join('')+
    '</div><div class="row"><label><input type="checkbox" required>Checked against report</label><button type="button" class="link">Remove</button></div>'
  if(r.strip)row.querySelector('.lab-inputs').before(r.strip)
  if(r.previous){
    const previous=document.createElement('small')
    previous.textContent=r.previous
    row.querySelector('.lab-inputs').after(previous)
    row.querySelector('.lab-inputs').addEventListener('input',e=>{
      if(['unit','test'].includes(e.target.dataset.col))previous.remove()
    })
  }
  if(r.uncertain)row.classList.add('lab-check')
  row.querySelector('button').onclick=()=>row.remove()
  const inputs=row.querySelector('.lab-inputs')
  const result=inputs.querySelector('[data-col=value]')
  let use
  if(r.detail){
    const detail=document.createElement('div')
    detail.className='lab-number'
    r.detail.setAttribute('aria-label','Enlarged original result for '+r.test)
    detail.append(r.detail)
    if(r.retry){
      use=document.createElement('button')
      use.type='button'
      use.textContent='Use '+r.retry
      use.onclick=()=>{
        if(result.value||inputs.querySelector('[data-col=test]').value!==r.test)return
        result.value=r.retry
        result.dispatchEvent(new Event('input',{bubbles:true}))
      }
      detail.append(use)
    }
    inputs.before(detail)
  }
  inputs.oninput=()=>{
    row.querySelector('[type=checkbox]').checked=false
    if(use)use.disabled=!!result.value||inputs.querySelector('[data-col=test]').value!==r.test
  }
  container.append(row)
}
async function reviewLab(id,remaining=[]){
  const v=mine(patient).find(x=>filesFor(x).some(d=>d.id===id))
  const f=filesFor(v).find(d=>d.id===id)
  if(readableExam(f))return readExam(id,remaining)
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
  if((pdf&&db.demo)||f.ext==='heic'){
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
      for await(const canvas of labPages(blob,pdf)){
        if(!active())return
        showPage(canvas)
      }
    }
  }
  let collected=f.labs?.collected||'',proposed=false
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
      if(scan.stamps.size===1){collected=[...scan.stamps][0];proposed=true}
      rows=scan.rows
      if(!scan.ids.size)warning='MSS number not verified. '+warning
      if(rows.length){
        const flagged=rows.filter(r=>r.uncertain).length
        warning=rows.length+' suggested · '+flagged+' flagged for closer review. '+
          (scan.emptyPages.length?'No suggestions on page '+scan.emptyPages.join(', ')+'. ':'')+warning
      }
      if(!rows.length)warning='No supported results detected. Enter values manually. '+warning
    }catch{
      rows=[]
      warning='Could not read this file automatically. Enter results manually only if the report is legible. '+warning
    }
  }
  if(!active())return
  status.textContent=warning
  const collection=document.createElement('div')
  collection.innerHTML=grid(field('sampleDay',collected.slice(0,10),null,'date',false,'Collected on'),field('sampleTime',collected.slice(11),null,'time',false,'Collection time'))+
    (proposed?'<p>Suggested from report. Verify the date and time or clear both.</p>':'')+
    (f.labs?'':'<button type="button" id="readArea">Read selected area</button>')
  list.before(collection)
  dateControls(collection)
  if(!f.labs)$('#readArea').onclick=()=>{if(!dialog.querySelector('.area-picker'))selectLabArea(blob,pdf,list,active,status,id).catch(fail)}
  const controls=document.createElement('div')
  controls.innerHTML=(f.labs?reasonInput('labReason'):'')+'<button type="button" class="link">＋ Add row</button><p><label><input type="checkbox" required>I verified the patient and visit against the original report.</label></p><button class="primary" type="button">Save reviewed results</button>'
  list.after(controls)
  const prior=new Map()
  for(const visit of mine(patient)){
    if(visit.date>=v.date)continue
    for(const report of currentLabReports(orderedDocuments(visit)).reverse()){
      if(!report.labs)continue
      for(const r of report.labs.rows){
        const key=JSON.stringify([r.test.toLowerCase(),r.unit])
        if(r.unit&&!prior.has(key))prior.set(key,'Prior visit '+displayDate(visit.date)+' · '+r.value+' '+r.unit)
      }
    }
  }
  for(const row of rows)labEditor(list,{...row,previous:prior.get(JSON.stringify([row.test.toLowerCase(),row.unit]))})
  const add=()=>labEditor(list,{})
  if(!rows.length)add()
  controls.querySelector('button').onclick=add
  const save=controls.querySelector('.primary')
  save.onclick=async()=>{
    if(!list.children.length){status.textContent='Add at least one result.';return}
    for(const input of dialog.querySelectorAll('input'))if(!input.reportValidity())return
    const day=collection.querySelector('[name=sampleDay]').value,time=collection.querySelector('[name=sampleTime]').value
    if(!!day!==!!time){status.textContent='Enter both collection date and time or leave both blank.';return}
    collected=day?day+'T'+time:''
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
        f.labs={rows:data,collected,reviewer:operator.name,confirmedAt:today()+'T'+new Date().toTimeString().slice(0,5)}
      }else await api('confirm-labs',JSON.stringify({pid:v.pid,visit:v.id,document:id,confirmed:true,rows:data,collected,editReason}))
      if(active()){
        historyPage(v.pid)
        document.getElementById('visit-'+v.id)?.scrollIntoView()
        if(remaining.length){next();return}
        notice(db.demo?'Reviewed results kept in this tab until refresh.':'Reviewed results saved with the lab report.')
      }
    }catch(e){fail(e)}finally{save.disabled=false;if(skip)skip.disabled=false}
  }
}
