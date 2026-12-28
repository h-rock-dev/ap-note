import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {generateKeyPairSync} from 'node:crypto'
import {copyFile,mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import test from 'node:test'
import {checkFile,installers,manifestName,verifyManifest} from '../scripts/gui/update-feed.mjs'

test('Publishing requires both installers and signs their actual sizes and hashes',async t=>{
  const cwd=await mkdtemp(join(tmpdir(),'AP release '))
  t.after(()=>rm(cwd,{recursive:true,force:true,maxRetries:3}))
  const out=join(cwd,'release','out')
  await mkdir(out,{recursive:true})
  const script='scripts/release/sign-update.mjs'
  for(const file of [script,'scripts/gui/update-feed.mjs','server/platform.mjs','package.json']){
    await mkdir(dirname(join(cwd,file)),{recursive:true})
    await copyFile(new URL('../'+file,import.meta.url),join(cwd,file))
  }
  const {privateKey,publicKey}=generateKeyPairSync('ed25519')
  await writeFile(join(cwd,'scripts/gui/update-public.pem'),publicKey.export({type:'spki',format:'pem'}))
  const run=()=>execFileSync(process.execPath,[script],{cwd,stdio:'pipe',env:{
    ...process.env,AP_NOTE_UPDATE_SIGNING_KEY:privateKey.export({type:'pkcs8',format:'pem'}),
  }})
  await writeFile(join(out,installers[0]),'DMG fixture')
  assert.throws(run,/ENOENT/)
  await assert.rejects(readFile(join(out,manifestName)),{code:'ENOENT'})
  await writeFile(join(out,installers[1]),'EXE fixture')
  run()
  const document=JSON.parse(await readFile(join(out,manifestName),'utf8'))
  assert.deepEqual(Object.keys(document.release.assets),installers)
  for(const name of installers){
    const release=verifyManifest(document,name,publicKey)
    await checkFile(join(out,name),release.assets[name])
  }
})
