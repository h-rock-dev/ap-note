import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,readFile,rm,writeFile,stat} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {installWindows,quoteWindowsArgument,windowsShortcutCommand} from '../scripts/install-windows.mjs'

test('Windows argument quoting preserves spaces, quotes and trailing separators',()=>{
  assert.equal(quoteWindowsArgument('C:\\Apps\\AP 演習\\'), String.raw`"C:\Apps\AP 演習\\"`)
  assert.equal(quoteWindowsArgument('C:\\Apps\\AP "Test"'), String.raw`"C:\Apps\AP \"Test\""`)
})

test('Start menu shortcut script reads paths from the environment and refuses unrelated shortcuts',()=>{
  const command=windowsShortcutCommand()
  assert.ok(command.includes('\n'))
  assert.ok(command.includes('Test-Path -LiteralPath $path'))
  assert.ok(command.includes('[IO.Path]::GetFullPath($previous.TargetPath)'))
  assert.ok(command.includes("$shortcut.IconLocation = $env:AP_NOTE_LAUNCHER + ',0'"))
  assert.ok(command.includes('$shortcut.Arguments = $env:AP_NOTE_ARGUMENTS'))
  assert.ok(command.includes('AP_NOTE_PROGRAMS_DIR'))
})

test('Windows installer compiles the GUI and creates a per-user shortcut with Unicode paths',async()=>{
  const root=await mkdtemp(join(tmpdir(),'AP 演習 ノート '))
  try{
    const scripts=join(root,'scripts')
    const dir=join(root,'.launcher')
    const icon=join(root,'AP 演習ノート.ico')
    const node=join(root,'Node JS','node.exe')
    await mkdir(join(root,'Node JS'),{recursive:true})
    await mkdir(scripts)
    await writeFile(join(scripts,'desktop.mjs'),'')
    await writeFile(join(scripts,'launcher-windows.cs'),'')
    await writeFile(icon,'icon')
    await writeFile(node,'node')
    const calls=[]
    const execFileImpl=async(file,args,options)=>{
      calls.push({file,args,options})
      if(file.endsWith('csc.exe')){
        const output=args.find(arg=>arg.startsWith('/out:'))?.slice('/out:'.length)
        assert.ok(output)
        await writeFile(output,'compiled launcher')
      }else assert.equal(file,'powershell.exe')
      return {stdout:'',stderr:''}
    }
    const env={WINDIR:'C:\\Windows',AP_NOTE_PROGRAMS_DIR:join(root,'Start Menu')}
    const result=await installWindows({root,dir,icon,node,execFileImpl,platform:'win32',env,
      existsImpl:path=>path.endsWith('csc.exe')||path===icon||path===node||path.endsWith('launcher-windows.cs')||path.endsWith('desktop.mjs')})
    assert.equal(result,join(dir,'APNoteLauncher.exe'))
    assert.equal((await readFile(result,'utf8')),'compiled launcher')
    const marker=JSON.parse(await readFile(join(dir,'.windows-launcher.json'),'utf8'))
    assert.equal(marker.root,root)
    assert.equal(marker.executable,'APNoteLauncher.exe')
    assert.equal(calls.length,2)
    const compiler=calls[0]
    assert.equal(compiler.file,'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe')
    assert.ok(compiler.args.includes('/codepage:65001'))
    assert.ok(compiler.args.includes('/target:winexe'))
    assert.ok(compiler.args.includes('/main:LauncherForm'))
    assert.ok(compiler.args.includes('/reference:System.Windows.Forms.dll'))
    assert.ok(compiler.args.includes('/reference:System.Drawing.dll'))
    assert.ok(compiler.args.indexOf('/main:LauncherForm') < compiler.args.indexOf(join(scripts,'launcher-windows.cs')))
    const shortcut=calls[1]
    assert.equal(shortcut.file,'powershell.exe')
    assert.deepEqual(shortcut.args.slice(0,3),['-NoProfile','-NonInteractive','-Command'])
    assert.equal(shortcut.options.env.AP_NOTE_PROGRAMS_DIR,env.AP_NOTE_PROGRAMS_DIR)
    assert.equal(shortcut.options.env.AP_NOTE_ROOT,root)
    assert.equal(shortcut.options.env.AP_NOTE_LAUNCHER,result)
    assert.ok(shortcut.options.env.AP_NOTE_ARGUMENTS.includes(root))
    assert.ok(shortcut.options.env.AP_NOTE_ARGUMENTS.includes(node))
    await stat(join(dir,'.windows-launcher.json'))
  }finally{await rm(root,{recursive:true,force:true})}
})

test('Windows installer refuses an executable without its owned matching marker',async()=>{
  const root=await mkdtemp(join(tmpdir(),'AP launcher ownership '))
  try{
    const dir=join(root,'.launcher')
    const exe=join(dir,'APNoteLauncher.exe')
    await mkdir(dir,{recursive:true})
    await mkdir(join(root,'scripts'))
    await writeFile(join(root,'scripts','desktop.mjs'),'')
    await writeFile(join(root,'scripts','launcher-windows.cs'),'')
    await writeFile(join(root,'launcher.ico'),'')
    await writeFile(join(root,'node.exe'),'')
    await writeFile(exe,'user file')
    await assert.rejects(installWindows({root,dir,icon:join(root,'launcher.ico'),node:join(root,'node.exe'),
      platform:'win32',env:{WINDIR:'C:\\Windows'},execFileImpl:async()=>assert.fail('must not compile')}),/上書きしません/)
    assert.equal(await readFile(exe,'utf8'),'user file')
  }finally{await rm(root,{recursive:true,force:true})}
})
