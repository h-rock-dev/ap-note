import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import {cliEnv, resolveCodex, TutorError} from '../server/codex.mjs'

test('Windows uses an installed codex.exe directly and never selects batch shims',()=>{
  const root='C:\\Program Files\\Codex'
  const exe=path.win32.join(root,'codex.exe')
  const cmd=path.win32.join(root,'codex.cmd')
  const exists=file=>file===exe||file===cmd
  assert.deepEqual(resolveCodex({Path:root},'win32','C:\\node\\node.exe',exists),{command:exe,args:[]})
  assert.throws(()=>resolveCodex({Path:root},'win32','C:\\node\\node.exe',file=>file===cmd),TutorError)
})

test('Windows npm global path runs its JavaScript entry point with the current Node executable',()=>{
  const root='C:\\Users\\student\\AppData\\Roaming\\npm'
  const script=path.win32.join(root,'node_modules','@openai','codex','bin','codex.js')
  const shim=path.win32.join(root,'codex.cmd')
  assert.deepEqual(resolveCodex({Path:root},'win32','C:\\Program Files\\nodejs\\node.exe',
    file=>file===script||file===shim),{command:'C:\\Program Files\\nodejs\\node.exe',args:[script]})
  assert.deepEqual(resolveCodex({APPDATA:'C:\\Users\\student\\AppData\\Roaming'},'win32',
    'C:\\node\\node.exe',file=>file===script),{command:'C:\\node\\node.exe',args:[script]})
})

test('Windows Codex environment retains account, temp and OS paths while excluding secrets',()=>{
  const env=cliEnv({
    Path:'C:\\Windows\\system32;C:\\node',USERPROFILE:'C:\\Users\\student',APPDATA:'C:\\Users\\student\\AppData\\Roaming',
    LOCALAPPDATA:'C:\\Users\\student\\AppData\\Local',TEMP:'C:\\Users\\student\\AppData\\Local\\Temp',
    SystemRoot:'C:\\Windows',ComSpec:'C:\\Windows\\system32\\cmd.exe',PATHEXT:'.COM;.EXE;.BAT;.CMD',
    OPENAI_API_KEY:'secret',CODEX_API_KEY:'secret',OPENAI_BASE_URL:'https://proxy.invalid',HTTP_PROXY:'http://proxy.invalid'
  },'win32')
  assert.equal(env.PATH,'C:\\Windows\\system32;C:\\node')
  assert.equal(env.HOME,'C:\\Users\\student')
  assert.equal(env.USERPROFILE,'C:\\Users\\student')
  assert.equal(env.TEMP,'C:\\Users\\student\\AppData\\Local\\Temp')
  assert.equal(env.SYSTEMROOT,'C:\\Windows')
  assert.equal(env.COMSPEC,'C:\\Windows\\system32\\cmd.exe')
  assert.equal(env.PATHEXT,'.COM;.EXE;.BAT;.CMD')
  assert.ok(!JSON.stringify(env).includes('secret'))
  assert.ok(!JSON.stringify(env).includes('proxy.invalid'))
})

test('Linux and macOS use the executable in PATH or common per-user npm locations',()=>{
  const home='/home/受験者'
  const script=home+'/.npm-global/bin/codex'
  for(const os of ['linux','darwin']){
    assert.deepEqual(resolveCodex({HOME:home,PATH:'/empty'},os,'/usr/bin/node',file=>file===script),
      {command:script,args:[]})
    const candidates=['./codex','/opt/bin/codex',script]
    assert.equal(resolveCodex({PATH:'.:/opt/bin',HOME:home},os,'/usr/bin/node',file=>candidates.includes(file)).command,'/opt/bin/codex')
  }
})

test('Missing Codex fails only when an AI command needs it',()=>{
  const env={PATH:'/does/not/exist',HOME:'/no-user'}
  assert.throws(()=>resolveCodex(env,'linux','/missing/node',()=>false),/Codex CLI が見つかりません/)
  assert.equal(cliEnv(env,'linux').HOME,'/no-user')
  assert.deepEqual(cliEnv({PATH:'/bin',HOME:'/home',TMPDIR:'/tmp',LANG:'ja_JP.UTF-8',OPENAI_API_KEY:'secret'},'linux'),{
    PATH:'/bin',HOME:'/home',TMPDIR:'/tmp',LANG:'ja_JP.UTF-8'
  })
})
