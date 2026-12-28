// Prepare a tiny offline cache shared by the staged runtime and installer
// smoke tests. The packaged manifests and all installer bytes stay untouched.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {mkdir,readdir,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'

const stage=resolve('release/stage')
const data=resolve('release','AP 起動テスト')
const ipa=join(data,'ipa')
await mkdir(ipa,{recursive:true})
const name='2025r07a_ap_am_qs.pdf'
const sample=Buffer.from('%PDF-1.7\n%%EOF\n')
const metadata={bytes:sample.length,sha256:createHash('sha256').update(sample).digest('hex')}
await writeFile(join(ipa,name),sample)
await writeFile(join(ipa,'sources.json'),JSON.stringify({[name]:'https://www.ipa.go.jp/test/'+name}))
await writeFile(join(ipa,'audit.json'),JSON.stringify({'2025r07a':{pdfs:{am_qs:metadata}}}))
await writeFile(join(ipa,'update-status.json'),JSON.stringify({checkedAt:new Date().toISOString(),message:'確認済み'}))
assert.deepEqual((await readdir(join(stage,'public','ipa'))).sort(),['audit.json','sources.json'])
assert.equal((await readdir(stage,{recursive:true})).some(file=>file.endsWith('.pdf')),false)
const node=join(stage,process.platform==='win32'?'node.exe':'node')
execFileSync(node,['--input-type=module','-e',String.raw`
  import {startDesktop} from './scripts/desktop.mjs'
  import {createUpdates} from './scripts/gui/updates.mjs'
  import {applyDownloaded} from './scripts/gui/update-worker.mjs'
  import {desktopTarget} from './server/platform.mjs'
  import {installers} from './scripts/gui/update-feed.mjs'
  import {createCanvas} from '@napi-rs/canvas'
  import assert from 'node:assert/strict'
  assert.ok(installers.includes(desktopTarget().installer))
  assert.equal(typeof createUpdates,'function')
  assert.equal(typeof applyDownloaded,'function')
  assert.ok(createCanvas(2,2).toBuffer('image/png').length>0)
  const instance=await startDesktop({port:0,signal:AbortSignal.timeout(30000)})
  try{
    const base='http://127.0.0.1:'+instance.port
    const index=await (await fetch(base)).text()
    assert.match(index,/AP 演習ノート/)
    const src=index.match(/src="(\/assets\/[^"]+\.js)"/)[1]
    assert.equal((await fetch(base+src)).status,200)
    assert.ok((await (await fetch(base+'/morning.json')).json()).length>=2640)
    assert.match(await (await fetch(base+'/ipa/2025r07a_ap_am_qs.pdf')).text(),/^%PDF/)
    assert.equal((await fetch(base+'/api/ap-tutor/models',{method:'POST'})).status,403)
    console.log('Staged runtime, canvas, web assets, PDF cache and local API verified.')
  }finally{await instance.close()}
`],{cwd:stage,stdio:'inherit',timeout:45000,env:{...process.env,
  AP_NOTE_DATA_DIR:data,AP_NOTE_LAUNCHER_NO_BROWSER:'1',AP_NOTE_LAUNCHER_QUIT_AFTER_READY:'1'}})
