import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {gzipSync} from 'node:zlib'
import {mkdtemp,mkdir,readFile,readdir,rm,stat,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {installCodexArtifactForTest,managedCodexPath,selectCodexDistribution} from '../server/codex-install.mjs'

function tarEntry(name,payload){
  const header=Buffer.alloc(512)
  header.write(name,0,100,'utf8')
  header.write('0000755\0',100,8,'ascii')
  header.write('0000000\0',108,8,'ascii')
  header.write('0000000\0',116,8,'ascii')
  header.write(payload.length.toString(8).padStart(11,'0')+'\0',124,12,'ascii')
  header.write('00000000000\0',136,12,'ascii')
  header.fill(32,148,156)
  header[156]=48
  header.write('ustar\0',257,6,'ascii')
  header.write('00',263,2,'ascii')
  const sum=header.reduce((value,byte)=>value+byte,0)
  header.write(sum.toString(8).padStart(6,'0')+'\0 ',148,8,'ascii')
  const padding=Buffer.alloc((512-payload.length%512)%512)
  return gzipSync(Buffer.concat([header,payload,padding,Buffer.alloc(1024)]))
}

const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
const fileReply=(bytes,url='')=>({
  ok:true,status:200,url,headers:new Headers({'content-length':String(bytes.length)}),
  body:new Response(bytes).body,
})

test('Pinned Codex release selects only supported OS/architecture assets',()=>{
  assert.equal(selectCodexDistribution('darwin','arm64').tag,'rust-v0.179.0')
  assert.equal(selectCodexDistribution('darwin','arm64').sha256,'284f2bc9c57035c21502ccbec64ffee0f3b10f869f84c639b2cfaf636c9bfb60')
  assert.equal(selectCodexDistribution('darwin','x64').name,'codex-x86_64-apple-darwin.tar.gz')
  assert.equal(selectCodexDistribution('win32','x64').entry,'codex-x86_64-pc-windows-msvc.exe')
  assert.equal(selectCodexDistribution('linux','x64').entry,'codex-x86_64-unknown-linux-musl')
  assert.throws(()=>selectCodexDistribution('win32','arm64'),/ありません/)
  const binary=process.platform==='win32'?'codex.exe':'codex'
  assert.ok(managedCodexPath().endsWith(join('ap-note','codex-cli','rust-v0.179.0',binary)))
})

test('Install verifies official URL, exact size and pinned SHA before exposing the binary',async()=>{
  const root=await mkdtemp(join(tmpdir(),'AP CLI 管理 '))
  const dist=selectCodexDistribution('darwin','arm64')
  dist.platform='darwin'
  const payload=Buffer.concat([Buffer.from('cffaedfe','hex'),Buffer.from('local fixture')])
  const archive=tarEntry(dist.entry,payload)
  dist.bytes=archive.length
  dist.sha256=digest(archive)
  const url=dist.url
  let downloads=0
  const fetchImpl=async received=>{
    downloads++
    assert.equal(received,url)
    return fileReply(archive)
  }
  try{
    const installed=await installCodexArtifactForTest(root,dist,new AbortController().signal,fetchImpl)
    assert.equal(installed,join(root,dist.tag,'codex'))
    assert.deepEqual(await readFile(installed),payload)
    if(process.platform!=='win32')assert.ok((await stat(installed)).mode&0o100)
    const previous=await readFile(installed)
    assert.equal(await installCodexArtifactForTest(root,dist,new AbortController().signal,async()=>assert.fail('verified install must be reused')),installed)
    assert.equal(downloads,1)
    assert.deepEqual(await readFile(installed),previous)
    assert.deepEqual((await readdir(join(root,dist.tag))).sort(),['.ap-note-codex.json','codex'])
  }finally{await rm(root,{recursive:true,force:true})}
})

test('Windows and Linux installers preserve their platform filenames and verify executable headers',async()=>{
  const root=await mkdtemp(join(tmpdir(),'AP Codex platform '))
  try{
    const cases=[
      ['win32','x64',Buffer.from('MZ fixture'),'codex.exe'],
      ['linux','x64',Buffer.from([0x7f,0x45,0x4c,0x46,0,0,0,0]),'codex'],
    ]
    for(const [platform,arch,payload,filename] of cases){
      const dist=selectCodexDistribution(platform,arch)
      dist.platform=platform
      const archive=tarEntry(dist.entry,payload)
      dist.bytes=archive.length
      dist.sha256=digest(archive)
      const installed=await installCodexArtifactForTest(join(root,platform),dist,undefined,async()=>fileReply(archive))
      assert.equal(installed,join(root,platform,dist.tag,filename))
      assert.deepEqual(await readFile(installed),payload)
    }
  }finally{await rm(root,{recursive:true,force:true})}
})

test('Bad hashes, an untrusted redirect and a cancellation leave no runnable partial binary',async()=>{
  const dist=selectCodexDistribution('darwin','arm64')
  dist.platform='darwin'
  const payload=Buffer.from('cffaedfe fixture')
  const archive=tarEntry(dist.entry,payload)
  dist.bytes=archive.length
  dist.sha256='0'.repeat(64)
  const root=await mkdtemp(join(tmpdir(),'AP CLI 失敗 '))
  try{
    await assert.rejects(installCodexArtifactForTest(root,dist,undefined,async()=>fileReply(archive)),/SHA-256/)
    const install=join(root,dist.tag)
    assert.equal((await readdir(install)).filter(name=>name.startsWith('download-')||name.startsWith('extract-')).length,0)
    assert.equal((await readdir(install)).includes('codex'),false)
    const evil={...dist,sha256:digest(archive)}
    await assert.rejects(installCodexArtifactForTest(join(root,'redirect'),evil,undefined,async()=>fileReply(archive,'https://attacker.example/codex')),/許可されていない/)
    const controller=new AbortController()
    controller.abort(new DOMException('cancelled','AbortError'))
    await assert.rejects(installCodexArtifactForTest(join(root,'cancel'),evil,controller.signal,async()=>assert.fail('must stop before fetch')),{name:'AbortError'})
    await assert.rejects(stat(join(root,'cancel')),{code:'ENOENT'})
  }finally{await rm(root,{recursive:true,force:true})}
})

test('Install refuses a pre-existing unowned version folder and preserves it',async()=>{
  const root=await mkdtemp(join(tmpdir(),'AP CLI 保護 '))
  const dist=selectCodexDistribution('darwin','arm64')
  const target=join(root,dist.tag)
  await mkdir(target)
  await writeFile(join(target,'user-file'),'keep')
  try{
    await assert.rejects(installCodexArtifactForTest(root,{...dist,platform:'darwin'},new AbortController().signal),/既存ファイル/)
    assert.equal(await readFile(join(target,'user-file'),'utf8'),'keep')
  }finally{await rm(root,{recursive:true,force:true})}
})
