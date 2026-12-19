import { cpSync } from 'node:fs'
for (const folder of ['cmaps','wasm','iccs','standard_fonts','LICENSE']){
  cpSync('node_modules/pdfjs-dist/'+folder,'public/pdfjs/'+folder,{recursive:true})
}
