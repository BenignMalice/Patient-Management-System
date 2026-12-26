// One selected line at a time. Inference stays in this worker, with no remote fallback.
import * as ort from './ocr/ort.wasm.min.mjs'
ort.env.wasm.numThreads=1
ort.env.wasm.proxy=false
ort.env.wasm.wasmPaths=new URL('./ocr/',self.location.href).href
let encoder,decoder,vocab
async function readLine(pixels){
  if(!vocab){
    const options={executionProviders:['wasm'],graphOptimizationLevel:'all'}
    encoder=await ort.InferenceSession.create('/ocr/encoder_model_quantized.onnx',options)
    decoder=await ort.InferenceSession.create('/ocr/decoder_model_quantized.onnx',options)
    vocab=(await (await fetch('/ocr/tokenizer.json')).json()).model.vocab
  }
  const size=384*384, rgb=new Float32Array(3*size)
  for(let i=0;i<size;i++)for(let c=0;c<3;c++)rgb[c*size+i]=pixels[4*i+c]/127.5-1
  const encoded=await encoder.run({pixel_values:new ort.Tensor('float32',rgb,[1,3,384,384])})
  const ids=[2],pieces=[],flags=[]
  let uncertain=false,ended=false
  for(let step=0;step<48;step++){
    const feeds={input_ids:new ort.Tensor('int64',BigInt64Array.from(ids,BigInt),[1,ids.length]),encoder_hidden_states:encoded.last_hidden_state}
    const {logits}=await decoder.run(feeds,['logits'])
    const start=logits.data.length-logits.dims.at(-1)
    let best=start
    for(let i=start+1;i<logits.data.length;i++)if(logits.data[i]>logits.data[best])best=i
    const token=best-start
    if(token===2){ended=true;break}
    // Small logit margins flag competing readings, not a calibrated accuracy score.
    let weak=token<4
    for(let i=start;i<logits.data.length;i++){
      if(i!==best&&logits.data[best]-logits.data[i]<1.5){weak=true;break}
    }
    flags.push(weak)
    if(weak)uncertain=true
    if(ids.length>=5&&ids.slice(-5).every(id=>id===token))return {text:'',uncertain:true}
    ids.push(token)
    pieces.push(token<4?' [unclear] ':vocab[token][0])
  }
  const text=pieces.join('').replaceAll('▁',' ').trim()
  // SentencePiece can emit several tokens per word. Flag the whole word if
  // any piece was ambiguous. Also flag digits, negation and laterality.
  const checks=new Set()
  let word='',weak=false
  function flush(){
    if(word&&(weak||/\d|\b(no|not|none|denies|without|negative|positive|left|right|bilateral)\b/i.test(word)))checks.add(word)
    word='';weak=false
  }
  pieces.forEach((piece,i)=>{
    for(const ch of piece){
      if(ch==='▁'||/\s/.test(ch))flush()
      else{word+=ch;weak||=flags[i]}
    }
  })
  flush()
  return {checks:[...checks],text:ended?text:text+' [incomplete]',uncertain:uncertain||!ended}
}
self.onmessage=async e=>{
  try{self.postMessage(await readLine(e.data))}
  catch(error){self.postMessage({error:error.message})}
}
