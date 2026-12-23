// Started with the bundled Node runtime. Windows locks active executables,
// so its helper runtime runs outside the directory that NSIS replaces.
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {constants,copyFile,readFile,rm,stat,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {checkFile,manifestName,newer,verifyManifest} from './update-feed.mjs'
import {platformAsset} from './updates.mjs'

const win=process.platform==='win32'
const runtime=win?'update-runtime.exe':'update-runtime'
const marker='applying'
function running(pid){
  if(!Number.isSafeInteger(pid)||pid<=0)return false
  try{process.kill(pid,0);return true}catch(error){return error.code==='EPERM'}
}

export async function isApplying(directory){
  const lock=join(directory,marker)
  const pid=Number(await readFile(lock,'utf8').catch(()=>''))
  if(running(pid)&&Date.now()-(await stat(lock).catch(()=>({mtimeMs:0}))).mtimeMs<30*60*1000)return true
  await rm(join(directory,runtime),{force:true,maxRetries:2,recursive:false}).catch(()=>{})
  return false
}

export async function launchUpdate({directory,root,version,restart}){
  const node=process.platform==='linux'?join(root,'node'):join(directory,runtime)
  if(process.platform!=='linux'){
    await copyFile(join(root,win?'node.exe':'node'),node,constants.COPYFILE_EXCL|constants.COPYFILE_FICLONE)
  }
  const env={...process.env}
  delete env.NODE_PATH
  delete env.NODE_OPTIONS
  const child=spawn(node,[join(root,'gui','update-worker.mjs'),String(process.pid),
    process.execPath,version,restart?'restart':'quit'],{
    env,cwd:directory,windowsHide:true,detached:true,stdio:'ignore',shell:false,
  })
  await once(child,'spawn')
  child.unref()
  await writeFile(join(directory,marker),String(child.pid),{mode:0o600})
}

export async function applyDownloaded({directory,executable,current}){
  const document=JSON.parse(await readFile(join(directory,manifestName),'utf8'))
  const release=verifyManifest(document)
  if(!newer(release.version,current))throw Error('更新のバージョンが一致しません。')
  const name=await platformAsset()
  const file=join(directory,name)
  await checkFile(file,release.assets[name])
  const install=process.platform==='darwin'?(await import('./update-mac.mjs')).installMac:
    win?(await import('./update-pc.mjs')).installWindows:(await import('./update-pc.mjs')).installLinux
  await install({file,executable,version:release.version})
  await rm(file,{force:true}).catch(()=>{})
  await rm(join(directory,manifestName),{force:true}).catch(()=>{})
}

async function run(){
  const [parent,executable,current,mode]=process.argv.slice(2)
  const directory=process.cwd()
  try{
    for(let i=0;i<300&&running(Number(parent));i++)await delay(100)
    if(running(Number(parent)))throw Error('アプリが終了していません。')
    const pid=await readFile(join(directory,marker),'utf8')
    if(pid!==String(process.pid))throw Error('別の更新を処理しています。')
    await applyDownloaded({directory,executable,current})
  }catch{
    process.exitCode=1
    await writeFile(join(directory,'failed'),current,{mode:0o600})
  }finally{
    await rm(join(directory,marker),{force:true})
    if(process.platform==='darwin')await rm(join(directory,runtime),{force:true}).catch(()=>{})
  }
  if(mode==='restart'){
    const start=spawn(executable,[],{detached:true,stdio:'ignore',shell:false,windowsHide:false})
    await once(start,'spawn')
    start.unref()
  }
}

if(import.meta.main)await run()
