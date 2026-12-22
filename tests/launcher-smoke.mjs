// Use a private menu and a one-file PDF fixture. No calls to IPA, Codex or a browser.
import {cp, mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {join,resolve} from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import assert from 'node:assert/strict'

const run=promisify(execFile)
const out=resolve('test-results')
await mkdir(out,{recursive:true})
const root=await mkdtemp(join(out,'AP 起動テスト '))
const env={...process.env,AP_NOTE_LAUNCHER_NO_BROWSER:'1',AP_NOTE_LAUNCHER_QUIT_AFTER_READY:'1',
  AP_NOTE_PROGRAMS_DIR:join(root,'Programs'),XDG_DATA_HOME:join(root,'xdg')}
const opts={cwd:root,env,timeout:45000}
const url='http://127.0.0.1:5173/'
const listening=()=>fetch(url,{signal:AbortSignal.timeout(2000)}).then(()=>true,()=>false)
try{
  assert.equal(await listening(),false,'Port 5173 must be unused for this isolated smoke test')
  for(const name of ['scripts','server','src','vite.config.ts','package.json','index.html']){
    await cp(name,join(root,name),{recursive:true})
  }
  const ipa=join(root,'public','ipa')
  await mkdir(ipa,{recursive:true})
  const name='2025r07a_ap_am_qs.pdf'
  const sample=Buffer.from('%PDF-1.7\n%%EOF\n')
  const metadata={bytes:sample.length,sha256:createHash('sha256').update(sample).digest('hex')}
  await writeFile(join(ipa,name),sample)
  await writeFile(join(ipa,'sources.json'),JSON.stringify({[name]:'https://www.ipa.go.jp/test/'+name}))
  await writeFile(join(ipa,'audit.json'),JSON.stringify({'2025r07a':{pdfs:{am_qs:metadata}}}))
  await writeFile(join(ipa,'update-status.json'),JSON.stringify({checkedAt:new Date().toISOString(),message:'確認済み'}))

  for(let i=0;i<2;i++){
    const result=await run(process.execPath,['scripts/install-launcher.mjs'],opts)
    console.log(result.stdout.trim())
  }
  if(process.platform==='win32'){
    // Let Windows resolve the registered .lnk, including its Unicode paths.
    await run('powershell.exe',['-NoProfile','-NonInteractive','-Command',[
      "$ErrorActionPreference = 'Stop'",
      "$file = Get-ChildItem -LiteralPath $env:AP_NOTE_PROGRAMS_DIR -Filter '*.lnk' | Select-Object -First 1",
      '$info = New-Object System.Diagnostics.ProcessStartInfo',
      '$info.UseShellExecute = $true',
      '$info.FileName = $file.FullName',
      '$process = [System.Diagnostics.Process]::Start($info)',
      'if ($null -eq $process) { throw "Shortcut did not start the launcher" }',
      'if (-not $process.WaitForExit(30000)) { throw "Launcher timeout" }',
      'exit $process.ExitCode',
    ].join('\n')],opts)
  }else{
    const entry=join(env.XDG_DATA_HOME,'applications','ap-note.desktop')
    await run('desktop-file-validate',[entry],opts)
    // Wait for the actual Tk window to finish, including its Node child.
    await run('python3',['-c',[
      'import shlex, subprocess, sys',
      'line = next(s for s in open(sys.argv[1], encoding="utf-8") if s.startswith("Exec="))',
      'subprocess.run(shlex.split(line[5:]), check=True, timeout=30)',
    ].join('\n'),entry],opts)
  }
  assert.equal(await listening(),false,'Launcher did not release its server')
  console.log('Launcher installed twice, GUI started and stopped, port released.')
}finally{
  await rm(root,{recursive:true,force:true,maxRetries:3})
}
