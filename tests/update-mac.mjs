import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {access,mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises'
import {constants as fsConstants} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import manifest from '../package.json' with {type:'json'}
import {installMac,preflightMac} from '../scripts/gui/update-mac.mjs'

const codesign='/usr/bin/codesign'
const plutil='/usr/bin/plutil'
const archive=process.argv[2]
assert.ok(archive&&resolve(archive)===archive,'Pass an absolute, verified release DMG.')
const work=await mkdtemp(join(tmpdir(),'ap-note-update-integration-'))
const apps=join(work,'Applications')
const app=join(apps,'AP 演習ノート.app')
const info=join(app,'Contents','Info.plist')
const executable=join(app,'Contents','MacOS','AP 演習ノート')
const data=join(work,'data')
await mkdir(join(app,'Contents','MacOS'),{recursive:true})
await mkdir(data)
await writeFile(info,'<?xml version="1.0" encoding="UTF-8"?>\n'+
  '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n'+
  '<plist version="1.0"><dict>\n'+
  '<key>CFBundlePackageType</key><string>APPL</string>\n'+
  '<key>CFBundleIdentifier</key><string>jp.hrockdev.ap-note</string>\n'+
  '<key>CFBundleName</key><string>AP 演習ノート</string>\n'+
  '<key>CFBundleExecutable</key><string>AP 演習ノート</string>\n'+
  '<key>CFBundleShortVersionString</key><string>0.1.0</string>\n'+
  '<key>CFBundleVersion</key><string>0.1.0</string>\n'+
  '</dict></plist>\n')
await writeFile(executable,'#!/bin/sh\nexit 0\n',{mode:0o755})
await writeFile(join(data,'preserved.json'),'fixture user data')

function verify(file,args){
  return execFileSync(file,args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:120000,maxBuffer:2*1024*1024}).trim()
}

try{
  verify(plutil,['-lint',info])
  verify(codesign,['--force','--deep','--sign','-',app])
  const original=await preflightMac(executable,{applicationRoots:[apps]})
  assert.deepEqual(original,{supported:true,appPath:app,version:'0.1.0'})

  const result=await installMac({file:archive,executable,version:manifest.version},{applicationRoots:[apps]})
  assert.deepEqual(result,{updated:true,version:manifest.version,appPath:app})
  assert.deepEqual(await preflightMac(executable,{applicationRoots:[apps]}),
    {supported:true,appPath:app,version:manifest.version})
  assert.equal(await readFile(join(data,'preserved.json'),'utf8'),'fixture user data')
  await access(executable,fsConstants.X_OK)

  await assert.rejects(installMac({file:archive,executable,version:'0.1.0'},{applicationRoots:[apps]}),/新しいMac版アプリ/)
  await assert.rejects(installMac({file:archive,executable,version:'9.9.9'},{applicationRoots:[apps]}),/更新バージョンが一致しません/)
  assert.deepEqual(await preflightMac(executable,{applicationRoots:[apps]}),
    {supported:true,appPath:app,version:manifest.version})
  assert.equal((await readdir(apps)).some(name=>name.startsWith('.ap-note-update-')),false)
  console.log('Mac updater replaced an isolated signed app, preserved fixture data, and rejected old or mismatched updates.')
}finally{
  await rm(work,{recursive:true,force:true,maxRetries:6,retryDelay:500})
}
