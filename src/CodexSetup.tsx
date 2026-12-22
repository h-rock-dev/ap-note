import {useCallback, useEffect, useRef, useState, type ReactNode} from 'react'
import {CheckCircle, Download, ExternalLink, LoaderCircle, RefreshCw, ShieldCheck} from 'lucide-react'
import './settings.css'

type Action='inspect'|'install'|'login'
type SetupState={installed:boolean;loggedIn:boolean;managed:boolean}
const endpoint='/api/ap-tutor/setup'

async function send(action:Action,signal:AbortSignal):Promise<SetupState>{
  const response=await fetch(endpoint,{
    method:'POST',
    headers:{'Content-Type':'application/json','X-AP-Note':'study'},
    body:JSON.stringify({action}),
    signal,
    redirect:'error'
  })
  if(!response.headers.get('content-type')?.includes('application/json'))throw Error('応答を確認できません。')
  const result=await response.json()
  if(!response.ok)throw Error(typeof result.error==='string'?result.error:'処理に失敗しました。')
  if(typeof result.installed!=='boolean'||typeof result.loggedIn!=='boolean'||typeof result.managed!=='boolean')
    throw Error('設定の応答を確認できません。')
  return result as SetupState
}

export function CodexSetup({children}:{children:ReactNode}){
  const [state,setState]=useState<SetupState>()
  const [busy,setBusy]=useState<Action>()
  const [error,setError]=useState('')
  const [cancelled,setCancelled]=useState(false)
  const pending=useRef<AbortController|null>(null)
  const refresh=useCallback(async(action:Action='inspect')=>{
    if(pending.current)return
    const controller=new AbortController()
    pending.current=controller
    setBusy(action)
    setError('')
    setCancelled(false)
    try{
      const next=await send(action,controller.signal)
      if(controller.signal.aborted)return
      setState(next)
    }catch(reason){
      if(pending.current!==controller)return
      if(controller.signal.aborted)setCancelled(true)
      else setError(reason instanceof Error?reason.message:'Codex の設定を確認できませんでした。')
    }finally{
      if(pending.current===controller){
        pending.current=null
        setBusy(undefined)
      }
    }
  },[])
  useEffect(()=>{
    void refresh()
    return ()=>{pending.current?.abort();pending.current=null}
  },[refresh])
  const cancel=()=>pending.current?.abort()

  return <>
  <section className="ap-codex-setup" aria-labelledby="ap-codex-setup-title">
    <div className="ap-codex-setup-copy">
      <div className="ap-codex-setup-heading">
        <ShieldCheck size={19}/>
        <strong id="ap-codex-setup-title">Codex CLI と ChatGPT</strong>
      </div>
    </div>
    {busy?<div className="ap-codex-setup-progress" role="status" aria-live="polite">
      <LoaderCircle size={17} className="ap-codex-spin"/>
      <span>{busy==='inspect'?'設定を確認しています…':busy==='install'?'Codex CLI をインストールしています…':'ChatGPT のログインを待っています…'}</span>
      <button type="button" className="text-link" onClick={cancel}>中止</button>
    </div>:state?<div className="ap-codex-setup-result">
      {state.loggedIn?<p className="ap-codex-setup-state connected"><CheckCircle size={17}/>ChatGPT にログイン済みです</p>:
        !state.installed?<p className="ap-codex-setup-state">Codex CLI が見つかりません</p>:
        <p className="ap-codex-setup-state">ChatGPT へのログインが必要です</p>}
      {state.installed&&<p className="ap-codex-setup-detail">{state.managed?'このアプリ用に導入した Codex CLI を使います。':'このPCにある Codex CLI を使います。'}</p>}
      <div className="ap-codex-setup-actions">
        {!state.installed?<button type="button" className="btn primary" onClick={()=>void refresh('install')}>
          <Download size={16}/>Codex CLI をインストール
        </button>:!state.loggedIn?<button type="button" className="btn primary" onClick={()=>void refresh('login')}>
          <ExternalLink size={16}/>ChatGPT にログイン
        </button>:null}
        <button type="button" className="text-link" onClick={()=>void refresh('inspect')}>
          <RefreshCw size={15}/>状態を再確認
        </button>
      </div>
    </div>:<div className="ap-codex-setup-actions">
      <p role="alert" className="ap-codex-setup-error">{!cancelled&&(error||'Codex CLI の状態を確認できませんでした。')}</p>
      <button type="button" className="text-link" onClick={()=>void refresh('inspect')}><RefreshCw size={15}/>再試行</button>
    </div>}
    {cancelled&&<p className="ap-codex-setup-cancelled" role="status">処理を中止しました。Codex の状態を再確認できます。</p>}
    {error&&state&&<p className="ap-codex-setup-error" role="alert">{error}</p>}
    {state?.installed&&!state.loggedIn&&!busy&&<p className="ap-codex-setup-hint">既定のブラウザで OpenAI の認証画面が開きます。認証が終わったらアプリに戻ってください。</p>}
    {state?.loggedIn&&!busy&&<p className="ap-codex-setup-hint">ログイン状態はこのPCのCodexで共有されます。AI連携をオフにしてもログアウトしません。</p>}
    {state&&!state.installed&&!busy&&<p className="ap-codex-setup-hint">公式の Codex CLI（約130 MB）をこのアプリ用にダウンロードします。インストール後に ChatGPT でログインしてください。</p>}
  </section>
  {state?.loggedIn&&children}
  </>
}
