import {desktopTarget} from '../server/platform.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import {generateKeyPairSync,createHash,sign} from 'node:crypto'
import {mkdtemp,readFile,rm,writeFile,readdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {installers,project,manifestName,fetchManifest,verifyManifest,downloadUpdate,checkFile,newer} from '../scripts/gui/update-feed.mjs'
import {createUpdates} from '../scripts/gui/updates.mjs'
import {applyDownloaded} from '../scripts/gui/update-worker.mjs'

const {privateKey,publicKey}=generateKeyPairSync('ed25519')
const binary=Buffer.from('fixture installer')
const name=desktopTarget('win32','x64').installer
const item={bytes:binary.length,sha256:createHash('sha256').update(binary).digest('hex')}
function signed(version='2.10.0',overrides={}){
  const release={format:2,version,project,assets:Object.fromEntries(installers.map(n=>[n,item])),...overrides}
  const signature=sign(null,Buffer.from(JSON.stringify(release)),privateKey).toString('base64')
  return {release,signature}
}
async function fixture(t){
  const directory=await mkdtemp(join(tmpdir(),'AP 更新テスト '))
  t.after(()=>rm(directory,{recursive:true,force:true,maxRetries:3}))
  const states=[]
  const options={directory,version:'2.9.9',publicKey,verifyTarget:async()=>{},name,
    notify:s=>states.push(s),feed:async()=>signed(),download:args=>downloadUpdate({...args,fetcher:async()=>new Response(binary)})}
  return {directory,states,options}
}

test('Only strictly newer stable release versions trigger upgrades',()=>{
  assert.equal(newer('2.10.0','2.9.9'),true)
  assert.equal(newer('3.0.0','2.10.1'),true)
  for(const next of ['1.2.0','1.1.9','v2.0.0','1.2.1-beta','2.0.00','../2.0.0',null])
    assert.equal(newer(next,'1.2.0'),false)
})

test('Only signed metadata for this project with the requested package can be used',()=>{
  const doc=signed()
  assert.equal(verifyManifest(doc,name,publicKey).version,'2.10.0')
  assert.throws(()=>verifyManifest(doc,name))
  doc.release.version='9.1.0'
  assert.throws(()=>verifyManifest(doc,name,publicKey))
  for(const change of [{project:'fork/repo'},{format:1},{assets:{}},{version:'2.0.0-rc.1'}])
    assert.throws(()=>verifyManifest(signed('2.10.0',change),name,publicKey))
})

test('The feed follows GitHub release redirects only, with a size limit',async()=>{
  const url='https://github.com/h-rock-dev/ap-note/releases/'
  const urls=[]
  const doc=signed()
  assert.deepEqual(await fetchManifest(new AbortController().signal,async request=>{
    urls.push(request)
    return urls.length===1?Response.redirect(url+'download/v2.10.0/'+manifestName):Response.json(doc)
  }),doc)
  assert.equal(urls[0],url+'latest/download/'+manifestName)
  for(const response of [Response.redirect('https://github.com.invalid/release'),new Response('x'.repeat(16385))])
    await assert.rejects(fetchManifest(new AbortController().signal,async()=>response))
})

test('Known installer paths, sizes, hashes and signatures are checked again before install',async t=>{
  const {directory}=await fixture(t)
  const doc=signed()
  const input={directory,document:doc,name,signal:new AbortController().signal,publicKey,progress:()=>{}}
  for(const data of [Buffer.alloc(binary.length),Buffer.alloc(binary.length+1),Buffer.alloc(1)]){
    await assert.rejects(downloadUpdate({...input,fetcher:async()=>new Response(data)}))
    assert.deepEqual(await readdir(directory),[])
  }
  await downloadUpdate({...input,fetcher:async url=>{
    assert.equal(url,'https://github.com/h-rock-dev/ap-note/releases/download/v2.10.0/'+name)
    return new Response(binary)
  }})
  const file=join(directory,name)
  assert.deepEqual(await readFile(file),binary)
  await checkFile(file,item)
  await writeFile(file,Buffer.alloc(binary.length))
  await assert.rejects(checkFile(file,item))
  // Even a correctly structured update signed by the test key cannot run.
  await assert.rejects(applyDownloaded({directory,current:'1.0.0',executable:'never'}),/検証/)
})

test('An automatic check stages a background download and waits for a normal quit',async t=>{
  const {options,states}=await fixture(t)
  const app=await createUpdates(options)
  assert.equal(app.state().automatic,true)
  await Promise.all([app.check(),app.check()])
  assert.deepEqual(states.map(s=>s.status),['checking','downloading','downloading','ready'])
  assert.equal(states.at(-1).progress,100)
  assert.equal(app.stop(),true)
  assert.equal(app.stop(),false)
})

test('Opting out persists, bypasses polling, and permits an explicit restart only',async t=>{
  const {options,states}=await fixture(t)
  const app=await createUpdates(options)
  await app.setAutomatic(false)
  app.stop()
  for(const restart of [false,true]){
    const launched=await createUpdates(options)
    assert.equal(launched.state().automatic,false)
    const count=states.length
    launched.start()
    await launched.check()
    assert.equal(states.length,count)
    await launched.check(true)
    assert.equal(launched.state().status,'ready')
    assert.equal(launched.stop(restart),restart)
  }
})

test('Turning off during download cancels in-flight work without a pending install',async t=>{
  const {options}=await fixture(t)
  let begin
  const started=new Promise(resolve=>{begin=resolve})
  const app=await createUpdates({...options,download:({signal})=>new Promise((_,reject)=>{
    signal.addEventListener('abort',()=>reject(signal.reason),{once:true})
    begin()
  })})
  const check=app.check()
  await started
  await app.setAutomatic(false)
  await check
  assert.equal(app.state().status,'idle')
  assert.equal(app.stop(),false)
})

test('Failure is nonfatal, same and older signed releases never install',async t=>{
  const {options,directory}=await fixture(t)
  await writeFile(join(directory,'failed'),options.version)
  let latest
  const app=await createUpdates({...options,feed:async()=>{if(!latest)throw Error('offline');return signed(latest)}})
  app.start()
  assert.equal(app.state().status,'error')
  await app.check(true)
  assert.equal(app.state().status,'error')
  for(latest of ['2.9.9','1.0.0']){
    await app.check(true)
    assert.equal(app.state().status,'current')
  }
  assert.equal(app.stop(),false)
})

test('Only Apple silicon and Windows x64 have a desktop release',()=>{
  assert.deepEqual(installers,['AP-Note-macOS-arm64.dmg','AP-Note-Windows-x64.exe'])
  assert.equal(desktopTarget('darwin','arm64').installer,installers[0])
  assert.equal(desktopTarget('win32','x64').installer,installers[1])
  for(const [os,cpu] of [['linux','x64'],['darwin','x64'],['win32','arm64']]){
    assert.throws(()=>desktopTarget(os,cpu),/Appleシリコン/)
  }
})

test('Each desktop can stage its own signed update without the other installer',async t=>{
  for(const target of installers){
    const {directory,options}=await fixture(t)
    const doc=signed('2.10.0',{assets:{[target]:item}})
    const app=await createUpdates({...options,name:target,feed:async()=>doc})
    await app.check()
    assert.equal(app.state().status,'ready')
    assert.deepEqual(await readFile(join(directory,target)),binary)
    assert.equal(app.stop(),true)
  }
})

test('Invalid target metadata stops the update before any download',async t=>{
  const {options}=await fixture(t)
  const mac=desktopTarget('darwin','arm64').installer
  let downloads=0
  for(const invalid of [undefined,{...item,bytes:0},{...item,sha256:'bad'}]){
    const doc=signed('2.10.0',{assets:{[mac]:item,[name]:invalid}})
    const app=await createUpdates({...options,feed:async()=>doc,download:async()=>{downloads++}})
    await app.check()
    assert.equal(app.state().status,'error')
    assert.equal(app.stop(),false)
  }
  assert.equal(downloads,0)
  const unknown='../unknown.exe'
  assert.throws(()=>verifyManifest(signed('2.10.0',{assets:{[unknown]:item}}),unknown,publicKey))
})
