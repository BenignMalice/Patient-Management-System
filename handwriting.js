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
  const ids=[2],pieces=[]
  for(let step=0;step<48;step++){
    const feeds={input_ids:new ort.Tensor('int64',BigInt64Array.from(ids,BigInt),[1,ids.length]),encoder_hidden_states:encoded.last_hidden_state}
    const {logits}=await decoder.run(feeds,['logits'])
    const start=logits.data.length-logits.dims.at(-1)
    let best=start
    for(let i=start+1;i<logits.data.length;i++)if(logits.data[i]>logits.data[best])best=i
    const token=best-start
    if(token===2)break
    ids.push(token)
    pieces.push(token<4?' [unclear] ':vocab[token][0])
  }
  return pieces.join('').replaceAll('▁',' ').trim()
}
self.onmessage=async e=>{
  try{self.postMessage({text:await readLine(e.data)})}
  catch(error){self.postMessage({error:error.message})}
}
