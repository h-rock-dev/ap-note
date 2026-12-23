import test from 'node:test'
import assert from 'node:assert/strict'
import {linuxInstallCommand,registryInstallPath,sameWindowsPath} from '../scripts/gui/update-pc.mjs'

test('Windows install location is read from UTF-8 output and compared without case differences',()=>{
  const value=registryInstallPath('InstallLocation    REG_SZ    C:\\Users\\受験者\\Apps\\AP 演習ノート')
  assert.equal(value,'C:\\Users\\受験者\\Apps\\AP 演習ノート')
  assert.equal(registryInstallPath('C:\\Users\\受験者\\Apps\\AP 演習ノート\r\n'),'C:\\Users\\受験者\\Apps\\AP 演習ノート')
  assert.equal(sameWindowsPath(value,'c:\\users\\受験者\\apps\\AP 演習ノート\\'),true)
  assert.throws(()=>registryInstallPath('No registered install location'))
})

test('Linux update requires a GUI authorization and selects the system dependency resolver',()=>{
  const deb=linuxInstallCommand('deb','/tmp/AP-Note-Linux-amd64.deb')
  assert.deepEqual(deb,{command:'/usr/bin/pkexec',args:[
    '/usr/bin/apt-get','install','--yes','--no-install-recommends','/tmp/AP-Note-Linux-amd64.deb'
  ]})
  const rpm=linuxInstallCommand('rpm','/tmp/AP Note-Linux-x86_64.rpm')
  assert.deepEqual(rpm,{command:'/usr/bin/pkexec',args:[
    '/usr/bin/dnf','install','--assumeyes','/tmp/AP Note-Linux-x86_64.rpm'
  ]})
  assert.throws(()=>linuxInstallCommand('rpm','relative-file.rpm'))
  assert.throws(()=>linuxInstallCommand('unknown','/tmp/package'))
})
