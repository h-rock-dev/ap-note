import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtemp, readFile, rm, mkdir, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {
  buildDesktopEntry,
  installLinux,
} from '../scripts/install-linux.mjs'

const png=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0])
const fakePython='/usr/bin/python3'

async function fixture(){
  const base=await mkdtemp(join(tmpdir(),'ap launcher % 日本語 "学習" '))
  const root=join(base,'project % "応用情報"')
  const launcherDir=join(root,'.launcher')
  const scripts=join(root,'scripts')
  const xdg=join(base,'xdg % "menu"')
  const icon=join(base,'icon.png')
  const node=join(base,'node executable')
  await mkdir(scripts,{recursive:true})
  await mkdir(launcherDir)
  await writeFile(join(scripts,'launcher-linux.py'),'# launcher')
  await writeFile(join(scripts,'desktop.mjs'),'// app runner')
  await writeFile(icon,png)
  await writeFile(node,'// node')
  return {base,root,dir:launcherDir,scripts,xdg,icon,node}
}

function mockedPython(result='3\t12\t'+fakePython+'\n'){
  const calls=[]
  return {
    calls,
    execFileImpl:async (file,args,options)=>{
      calls.push({file,args,options})
      return {stdout:result,stderr:''}
    },
  }
}

function execArgs(entry){
  const line=entry.split('\n').find(s=>s.startsWith('Exec=')).slice(5)
  const unescaped=line.replaceAll('\\\\','\\')
  return [...unescaped.matchAll(/"((?:\\.|[^"\\])*)"/gu)].map(m=>
    m[1].replace(/\\(.)/gu,'$1').replaceAll('%%','%'))
}

test('Linux application entry quotes Unicode, percent, quotes and spaces safely',{
  skip:process.platform==='win32',
},()=>{
  const root='/home/ユーザー/AP 100% "project"'
  const entry=buildDesktopEntry({
    root,launcher:root+'/scripts/launcher-linux.py',
    python:'/usr/bin/python 3',node:'/opt/node % $dollar "latest"/node',
    icon:root+'/.launcher/AP note.png',
  })
  assert.match(entry,/^\[Desktop Entry\]$/mu)
  assert.deepEqual(execArgs(entry),[
    '/usr/bin/python 3',root+'/scripts/launcher-linux.py','--root',root,'--node','/opt/node % $dollar "latest"/node',
    '--icon',root+'/.launcher/AP note.png',
  ])
  assert.match(entry,/^TryExec=python3$/mu)
  assert.ok(entry.includes('Icon=/home/ユーザー/AP\\s100%\\s"project"/.launcher/AP\\snote.png'))
  assert.match(entry,/^Terminal=false$/mu)
  assert.match(entry,/^X-APNote-Launcher=true$/mu)
  assert.match(entry,/^X-APNote-Project-SHA256=[a-f0-9]{16}$/mu)
})

test('Linux registration installs a user menu entry, icon and the actual Node path',{
  skip:process.platform==='win32',
},async()=>{
  const item=await fixture()
  const python=mockedPython()
  try{
    const result=await installLinux({
      ...item,platform:'linux',env:{XDG_DATA_HOME:item.xdg,HOME:item.base},
      execFileImpl:python.execFileImpl,
    })
    assert.equal(result.python,fakePython)
    assert.equal(result.desktop,join(item.xdg,'applications','ap-note.desktop'))
    assert.equal(result.icon,join(item.xdg,'icons','hicolor','256x256','apps',
      'ap-note-'+(await import('node:crypto')).createHash('sha256').update(item.root).digest('hex').slice(0,16)+'.png'))
    assert.equal((await readFile(result.icon)).compare(png),0)
    const entry=await readFile(result.desktop,'utf8')
    assert.deepEqual(execArgs(entry),[fakePython,join(item.root,'scripts','launcher-linux.py'),
      '--root',item.root,'--node',item.node,'--icon',result.icon])
    assert.equal(python.calls.length,1)

    const updated=Buffer.concat([png,Buffer.from('new icon')])
    await writeFile(item.icon,updated)
    const again=await installLinux({
      ...item,platform:'linux',env:{XDG_DATA_HOME:item.xdg,HOME:item.base},
      execFileImpl:python.execFileImpl,
    })
    assert.equal(again.desktop,result.desktop)
    assert.equal((await readFile(again.icon)).compare(updated),0)
  }finally{await rm(item.base,{recursive:true,force:true})}
})

test('Linux installer reports missing tkinter and protects another application entry',{
  skip:process.platform==='win32',
},async()=>{
  const item=await fixture()
  try{
    await assert.rejects(installLinux({
      ...item,platform:'linux',env:{XDG_DATA_HOME:item.xdg},
      execFileImpl:async()=>{throw new Error('No module named tkinter')},
    }),/python3-tk/)
    const python=mockedPython()
    const applications=join(item.xdg,'applications')
    await mkdir(applications,{recursive:true})
    const desktop=join(applications,'ap-note.desktop')
    await writeFile(desktop,'[Desktop Entry]\nName=another app\n')
    await assert.rejects(installLinux({
      ...item,platform:'linux',env:{XDG_DATA_HOME:item.xdg},
      execFileImpl:python.execFileImpl,
    }),/上書きしません/)
    assert.equal(await readFile(desktop,'utf8'),'[Desktop Entry]\nName=another app\n')
  }finally{await rm(item.base,{recursive:true,force:true})}
})

test('Linux launcher parses ordinary absolute paths without changing them',async t=>{
  if(process.platform==='win32'){
    t.skip('POSIX path arguments are checked on macOS and Linux.')
    return
  }
  const item=await fixture()
  try{
    const python=spawnSync('python3',['--version'],{encoding:'utf8'})
    if(python.error){
      t.skip('Python 3 is not installed on this machine.')
      return
    }
    const module=join(item.scripts,'launcher-linux.py')
    await writeFile(module,await readFile(new URL('../scripts/launcher-linux.py',import.meta.url)))
    const runner=[
      'import importlib.util,json,sys',
      'spec=importlib.util.spec_from_file_location("launcher",sys.argv[1])',
      'module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)',
      'options=module.parse_arguments(sys.argv[2:])',
      'print(json.dumps([str(options.root),str(options.node),str(options.icon)],ensure_ascii=False))',
    ].join(';')
    const result=spawnSync('python3',['-c',runner,module,
      '--root',item.root,'--node',item.node,'--icon',item.icon],{encoding:'utf8'})
    assert.equal(result.status,0,result.stderr)
    assert.deepEqual(JSON.parse(result.stdout),[item.root,item.node,item.icon])
  }finally{await rm(item.base,{recursive:true,force:true})}
})
