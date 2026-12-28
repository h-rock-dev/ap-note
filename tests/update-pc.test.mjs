import test from 'node:test'
import assert from 'node:assert/strict'
import {registryInstallPath,sameWindowsPath} from '../scripts/gui/update-pc.mjs'

test('Windows install location is read from UTF-8 output and compared without case differences',()=>{
  const value=registryInstallPath('InstallLocation    REG_SZ    C:\\Users\\受験者\\Apps\\AP 演習ノート')
  assert.equal(value,'C:\\Users\\受験者\\Apps\\AP 演習ノート')
  assert.equal(registryInstallPath('C:\\Users\\受験者\\Apps\\AP 演習ノート\r\n'),'C:\\Users\\受験者\\Apps\\AP 演習ノート')
  assert.equal(sameWindowsPath(value,'c:\\users\\受験者\\apps\\AP 演習ノート\\'),true)
  assert.throws(()=>registryInstallPath('No registered install location'))
})
