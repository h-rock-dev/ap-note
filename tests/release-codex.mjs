// Release runners only. No pre-existing CLI credentials or browser session.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdir,mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,sep} from 'node:path'

const home=await mkdtemp(join(tmpdir(),'ap-note-cli-'))
try{
  Object.assign(process.env,{
    HOME:home,USERPROFILE:home,APPDATA:join(home,'Roaming'),LOCALAPPDATA:join(home,'Local'),
    XDG_DATA_HOME:join(home,'data'),CODEX_HOME:join(home,'.codex'),
  })
  await mkdir(process.env.CODEX_HOME,{mode:0o700})
  const {managedCodexPath,selectCodexDistribution}=await import('../release/stage/server/codex-install.mjs')
  const {setupCodex}=await import('../release/stage/server/codex-setup.mjs')
  const cli=managedCodexPath()
  assert.ok(cli.startsWith(home+sep))
  const signal=AbortSignal.timeout(180000)
  const expected={installed:true,loggedIn:false,managed:true}
  assert.deepEqual(await setupCodex('install',signal),expected)
  assert.equal(execFileSync(cli,['--version'],{encoding:'utf8'}).trim(),'codex-cli '+selectCodexDistribution().version)
  assert.deepEqual(await setupCodex('inspect',signal),expected)

  // Exercise the real OAuth handshake up to the browser handoff, then cancel.
  let requested=false
  await assert.rejects(setupCodex('login',signal,{open:async()=>{
    requested=true
    throw Error('No browser in CI')
  }}),/認証画面を開けません/)
  assert.equal(requested,true)
  console.log('Verified official CLI install, version, account check and ChatGPT sign-in handoff.')
}finally{
  await rm(home,{recursive:true,force:true,maxRetries:8,retryDelay:250})
}
