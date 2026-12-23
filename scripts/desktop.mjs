// Windows and Linux launchers own this process through a pipe. No shell, PID
// lookup or process-tree termination is needed, even when two windows open.
import {spawn} from 'node:child_process'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {projectId} from '../server/instance.mjs'
import {packaged} from '../server/paths.mjs'

const project=fileURLToPath(new URL('../',import.meta.url))
const host='127.0.0.1'

async function prepare(root,signal){
  for(const filename of ['sync-ipa.mjs','auto-import-public-morning.mjs']){
    signal.throwIfAborted()
    const job=spawn(process.execPath,[join(root,'scripts',filename)],{
      cwd:root,windowsHide:true,stdio:['ignore','inherit','inherit'],signal
    })
    const [code]=await once(job,'close')
    if(code!==0)throw new Error('過去問の準備に失敗しました。起動ログを確認してください。')
  }
}

async function isSameProject(root,port){
  try{
    const response=await fetch('http://'+host+':'+port+'/api/ap-note/instance',{
      method:'HEAD',redirect:'error',signal:AbortSignal.timeout(2500)
    })
    return response.status===204&&response.headers.get('x-ap-note-project')===projectId(root)
  }catch{return false}
}

export async function startDesktop({root=project,port=5173,signal,prepareFiles=prepare}){
  let vite,handler
  // Reserve the fixed origin before touching the PDF cache. A second click
  // during a download cannot start another importer or use a different port.
  const server=createServer((req,res)=>{
    if(!handler)return res.writeHead(503,{'Retry-After':'2'}).end()
    handler(req,res)
  })
  const close=async()=>{
    server.close()
    server.closeAllConnections()
    await vite?.close()
  }
  try{
    signal.throwIfAborted()
    server.listen({host,port})
    await once(server,'listening')
  }catch(error){
    if(error.code!=='EADDRINUSE')throw error
    if(await isSameProject(root,port))return {reused:true,close:async()=>{}}
    throw new Error('ポート '+port+' を使用中です。起動処理中は完了までお待ちください。ほかのアプリは停止していません。')
  }
  try{
    await prepareFiles(root,signal)
    signal.throwIfAborted()
    if(packaged){
      const {installedSite}=await import('../server/site.mjs')
      handler=installedSite(root)
    }else{
      const {createServer:createVite}=await import('vite')
      vite=await createVite({root,server:{host,port,strictPort:true,middlewareMode:true,hmr:{server}}})
      signal.throwIfAborted()
      // Complete the first transform before the window announces readiness.
      await vite.transformRequest('/src/main.tsx')
      await vite.waitForRequestsIdle()
      handler=vite.middlewares
    }
    signal.throwIfAborted()
    const bound=server.address().port
    if(!await isSameProject(root,bound))throw new Error('AP 演習ノートの起動を確認できませんでした。')
    return {port:bound,reused:false,close}
  }catch(error){
    await close()
    throw error
  }
}

async function main(){
  const controller=new AbortController()
  const stop=()=>{
    if(controller.signal.aborted)return
    controller.abort()
    // Vite can keep its initial dependency scan alive if the user closes
    // immediately after startup. Only this launcher's own process may exit.
    setTimeout(()=>process.exit(process.exitCode??0),3000).unref()
  }
  process.stdin.once('end',stop)
  process.stdin.once('error',stop)
  process.once('SIGTERM',stop)
  process.once('SIGINT',stop)
  process.stdin.resume()
  const {signal}=controller
  let instance
  try{
    const port=packaged?Number(new URL((await import('../gui/links.mjs')).origin).port):5173
    instance=await startDesktop({signal,port})
    if(signal.aborted)return
    console.log(instance.reused?'AP_NOTE_REUSED':'AP_NOTE_READY')
    await once(signal,'abort')
  }catch(error){
    if(!signal.aborted){
      console.error(error.message)
      process.exitCode=1
    }
  }finally{
    process.stdin.pause()
    await instance?.close()
  }
}

// macOS can start us through /var -> /private/var or a normalized DMG path.
// Node's module identity handles those aliases. Fall back on early Node 24.
if(import.meta.main??(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)))await main()
