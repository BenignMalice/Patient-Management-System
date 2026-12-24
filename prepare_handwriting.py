"""Build-time downloads only. The clinic application has no external model requests."""
from hashlib import sha256
from pathlib import Path
import io
import sys
import tarfile
from urllib.request import urlopen

BASE='https://huggingface.co/Xenova/trocr-small-handwritten/resolve/02bea33ca09a70e2e2d91140a7e6e1a729606a5b/'
ASSETS={
    'encoder_model_quantized.onnx':(BASE+'onnx/encoder_model_quantized.onnx','2f29edbd925f8a49c9c7d1349895f960cf09d2efdc76fe23f957048d476e0d03'),
    'decoder_model_quantized.onnx':(BASE+'onnx/decoder_model_quantized.onnx','40166e4f975b3cecd24bb422db80eb06912777c8e8a56ab44f6bd771ec5df553'),
    'tokenizer.json':(BASE+'tokenizer.json','68bcb5468c854362a615f3d2ff6a5e4091a85f4c8198993ed9a30afe0b143737'),
    'ort.tgz':('https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.20.1.tgz','0a38facf0672dfaaeaf352e8a9f44533732b60b4af93b9dd507fe7c2d2be437b'),
    'ort-license.txt':('https://raw.githubusercontent.com/microsoft/onnxruntime/v1.20.1/LICENSE','2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c'),
    'trocr-license.txt':('https://raw.githubusercontent.com/microsoft/unilm/master/LICENSE','904dc4d8749877f1dba1cda48200d2462dccbeb7c134d5e4ef6fa75e0198c8fe')
}
RUNTIME=('ort.wasm.min.mjs','ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.wasm')
FILES=(*RUNTIME,*(f for f in ASSETS if f!='ort.tgz'))

if __name__=='__main__':
    dest=Path('ocr')
    dest.mkdir(exist_ok=True)
    for name,(url,digest) in ASSETS.items():
        if len(sys.argv)>1:raw=(Path(sys.argv[1])/name).read_bytes()
        else:
            with urlopen(url,timeout=150) as stream:raw=stream.read()
        if sha256(raw).hexdigest()!=digest:raise ValueError('Unexpected model asset '+name)
        if name=='ort.tgz':
            with tarfile.open(fileobj=io.BytesIO(raw)) as archive:
                for asset in RUNTIME:
                    (dest/asset).write_bytes(archive.extractfile('package/dist/'+asset).read())
        else:(dest/name).write_bytes(raw)
