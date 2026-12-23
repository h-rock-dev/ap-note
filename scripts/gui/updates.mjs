import {mkdir,readFile,rename,rm,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {assets,downloadUpdate,fetchManifest,newer,verifyManifest} from './update-feed.mjs'

export const interval=6*60*60*1000
export const failedMessage='前回の更新を適用できませんでした。アプリの保存場所と空き容量を確認して、もう一度お試しください。'

export async function platformAsset(){
  const format=process.platform==='linux'?'-'+await (await import('./update-pc.mjs')).linuxPackage():''
  const name=assets[process.platform+'-'+process.arch+format]
  if(!name)throw Error('この環境では自動更新を利用できません。')
  return name
}

// No request, install path, or version is ever supplied by the page.
export async function createUpdates({directory,version,notify,feed=fetchManifest,download=downloadUpdate,
  choose=platformAsset,publicKey,verifyTarget=async()=>{
    if(process.platform==='darwin'){
      const target=await (await import('./update-mac.mjs')).preflightMac(process.execPath)
      if(!target.supported)throw Error(target.reason)
    }
  }}){
  await mkdir(directory,{recursive:true,mode:0o700})
  const preference=join(directory,'automatic')
  const failed=join(directory,'failed')
  const automatic=await readFile(preference,'utf8').then(value=>value==='on',e=>e.code==='ENOENT')
  const failure=await readFile(failed,'utf8').catch(()=>'')
  if(failure)await rm(failed,{force:true})
  const previousFailure=failure===version
  let state={version,linux:process.platform==='linux',automatic,status:previousFailure?'error':'idle',
    error:previousFailure?failedMessage:undefined}
  let active,timer,closed=false
  function change(data){
    state={...state,...data}
    if(!closed)notify(state)
  }

  async function check(manual=false){
    if(closed||active||(!manual&&!state.automatic)||state.status==='ready')return
    const controller=new AbortController()
    const {signal}=controller
    active=controller
    change({status:'checking',error:undefined,progress:undefined,latest:undefined})
    try{
      const document=await feed(signal)
      signal.throwIfAborted()
      const release=verifyManifest(document,publicKey)
      const latest=release.version
      const checkedAt=Date.now()
      if(!newer(latest,version)){
        change({status:'current',checkedAt})
        return
      }
      const name=await choose()
      await verifyTarget()
      signal.throwIfAborted()
      change({status:'downloading',latest,checkedAt,progress:0})
      await download({directory,document,name,signal,publicKey,
        progress:value=>{if(!signal.aborted)change({progress:value})}})
      signal.throwIfAborted()
      change({status:'ready',progress:100})
    }catch(error){
      if(signal.aborted)return
      const detail=/^[一-龯ぁ-んァ-ヶ]/u.test(error.message)?error.message:
        state.status==='downloading'?'更新をダウンロードできませんでした。ネット接続と空き容量を確認してください。':
          '更新を確認できませんでした。ネット接続を確認してください。'
      change({status:'error',error:detail})
    }finally{active=null}
  }

  return {
    state:()=>state,
    check,
    start(){
      if(timer||closed)return
      if(!previousFailure)void check()
      timer=setInterval(()=>void check(),interval)
      timer.unref()
    },
    async setAutomatic(enabled){
      if(typeof enabled!=='boolean'||closed)throw Error('設定を変更できません。')
      const temporary=preference+'.new'
      await rm(temporary,{force:true})
      await writeFile(temporary,enabled?'on':'off',{flag:'wx',mode:0o600})
      await rename(temporary,preference)
      if(!enabled&&active){
        active.abort()
        change({status:'idle',progress:undefined,latest:undefined})
      }
      change({automatic:enabled})
      if(enabled)void check()
      return state
    },
    stop(restart=false){
      if(closed)return false
      const apply=state.status==='ready'&&(state.automatic||restart)
      if(apply)change({status:'installing'})
      closed=true
      clearInterval(timer)
      active?.abort()
      return apply
    },
  }
}
