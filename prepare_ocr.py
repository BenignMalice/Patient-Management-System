"""Stage the offline browser assets after npm ci --ignore-scripts."""
from pathlib import Path
from shutil import copyfile
import sys
root=Path(sys.argv[1] if len(sys.argv)>1 else 'node_modules')
out=Path('ocr')
out.mkdir(exist_ok=True)
copyfile(root/'pdf-lib/LICENSE.md',out/'pdf-lib-license.txt')
for source in ('pdf-lib/dist/pdf-lib.min.js','@e965/xlsx/xlsx.mjs','tesseract.js/dist/tesseract.min.js','tesseract.js/dist/worker.min.js',
               'tesseract.js-core/tesseract-core-lstm.wasm.js',
               '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
               'fflate/esm/browser.js','libheif-js/libheif-wasm/libheif-bundle.mjs',
               'pdfjs-dist/build/pdf.min.mjs','pdfjs-dist/build/pdf.worker.min.mjs'):
    copyfile(root/source,out/Path(source).name)
with (out/'NOTICE.txt').open('w',encoding='utf-8') as notice:
    for license_path in ('@e965/xlsx/LICENSE','fflate/LICENSE','libheif-js/LICENSE','libheif-js/libheif-wasm/LICENSE',
                         'tesseract.js/LICENSE.md','tesseract.js-core/LICENSE','pdfjs-dist/LICENSE',
                         'tesseract.js/dist/worker.min.js.LICENSE.txt','tesseract.js/dist/tesseract.min.js.LICENSE.txt',
                         '@tesseract.js-data/eng/package.json'):
        print(license_path,(root/license_path).read_text(encoding='utf-8'),sep='\n',file=notice)
