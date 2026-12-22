// Only explicitly listed files go into installers. Never package a developer's
// local PDF cache, Codex configuration, Vite dev server, or browser test data.
import {cp,mkdir,readFile,writeFile,rm,chmod} from 'node:fs/promises'
import {dirname,join,resolve} from 'node:path'
import {build} from 'vite'
import manifest from '../../package.json' with {type:'json'}

const stage=resolve('release/stage')
const copy=(src,dest=src)=>cp(src,join(stage,dest),{recursive:true,dereference:true})
const platform=process.platform
const native={darwin:'darwin-'+process.arch,win32:'win32-x64-msvc',linux:'linux-x64-gnu'}[platform]
if(!native||(platform!=='darwin'&&process.arch!=='x64'))throw Error('対象外のOSまたはCPUです。')
if(!/^v24\./.test(process.version))throw Error('配布版の作成には公式のNode.js 24を使用してください。')
const node=platform==='win32'?'node.exe':'node'
const license=join(dirname(process.execPath),platform==='win32'?'.':'..','LICENSE')
const nodeLicense=await readFile(license,'utf8')
if(!nodeLicense.includes('Node.js'))throw Error('Node.jsのライセンスを確認できません。')

await rm(stage,{force:true,recursive:true})
await mkdir(stage,{recursive:true})
await build({publicDir:false,build:{outDir:join(stage,'public'),copyPublicDir:false}})
await copy(process.execPath,node)
await chmod(join(stage,node),0o755)
const {name,version,type}=manifest
await writeFile(join(stage,'package.json'),JSON.stringify({name,version,type,productName:'AP 演習ノート',main:'gui/main.mjs',apNotePackaged:true})+'\n')
for(const name of ['LICENSE','NOTICE','server','scripts/desktop.mjs','scripts/sync-ipa.mjs',
  'scripts/auto-import-public-morning.mjs','scripts/import-written.mjs','public/ipa/sources.json',
  'public/ipa/audit.json','public/morning.json','public/written.json','public/explanations.json','public/ap.svg']){
  await copy(name)
}
await copy('scripts/gui','gui')
await copy('scripts/icons/ap-note.png','gui/ap-note.png')

for(const folder of ['cmaps','wasm','iccs','standard_fonts','LICENSE']){
  await copy('node_modules/pdfjs-dist/'+folder,'public/pdfjs/'+folder)
}
for(const file of ['legacy/build/pdf.mjs','legacy/build/pdf.worker.mjs','legacy/build/pdf.renderer.mjs','package.json','LICENSE']){
  await copy('node_modules/pdfjs-dist/'+file)
}
await copy('node_modules/@napi-rs/canvas')
await copy('node_modules/@napi-rs/canvas-'+native)

const notices=['Node.js '+process.version+'\n'+nodeLicense]
for(const name of [...Object.keys(manifest.dependencies),'scheduler','@napi-rs/canvas','tailwindcss','vite']){
  const folder='node_modules/'+name+'/'
  const info=JSON.parse(await readFile(folder+'package.json','utf8'))
  const file={'idb-keyval':'LICENCE',vite:'LICENSE.md'}[name]??'LICENSE'
  const license=await readFile(folder+file,'utf8')
  notices.push(name+' '+info.version+'\n'+license)
}
await writeFile(join(stage,'THIRD-PARTY-NOTICES.txt'),notices.join('\n\n--------------------------------\n\n'))
console.log('配布用ファイルを作成しました。',platform,process.arch,process.version)
