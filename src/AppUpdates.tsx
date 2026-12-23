import {useEffect,useState} from 'react'
import {AlertCircle,CheckCircle,Download,LoaderCircle,RefreshCw} from 'lucide-react'
import './settings.css'

export type UpdateStatus='idle'|'checking'|'current'|'downloading'|'ready'|'error'|'installing'
export type UpdateState={
  version:string
  automatic:boolean
  status:UpdateStatus
  latest?:string
  progress?:number
  error?:string
  checkedAt?:number
  linux:boolean
}

declare global {
  interface Window {
    apUpdates?:{
      state():Promise<UpdateState>
      setAutomatic(enabled:boolean):Promise<UpdateState>
      check():Promise<UpdateState>
      restart():Promise<void>
      subscribe(fn:(state:UpdateState)=>void):()=>void
    }
  }
}

const date=(value?:number)=>value
  ?new Date(value).toLocaleString('ja-JP',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
  :''

export default function AppUpdates(){
  const [available,setAvailable]=useState(false)
  const [state,setState]=useState<UpdateState>()
  const [pending,setPending]=useState(false)
  const [error,setError]=useState('')

  useEffect(()=>{
    const updates=window.apUpdates
    if(!updates)return
    let active=true
    let changed=false
    setAvailable(true)
    const unsubscribe=updates.subscribe(next=>{changed=true;if(active)setState(next)})
    void updates.state().then(next=>{if(active&&!changed)setState(next)}).catch(reason=>{
      if(active)setError(reason instanceof Error?reason.message:'更新の状態を取得できませんでした。')
    })
    return ()=>{active=false;unsubscribe()}
  },[])

  async function setAutomatic(enabled:boolean){
    const updates=window.apUpdates
    if(!updates)return
    setPending(true)
    setError('')
    try{setState(await updates.setAutomatic(enabled))}
    catch(reason){setError(reason instanceof Error?reason.message:'更新の設定を保存できませんでした。')}
    finally{setPending(false)}
  }

  async function check(){
    const updates=window.apUpdates
    if(!updates)return
    setPending(true)
    setError('')
    try{setState(await updates.check())}
    catch(reason){setError(reason instanceof Error?reason.message:'更新を確認できませんでした。')}
    finally{setPending(false)}
  }

  async function restart(){
    const updates=window.apUpdates
    if(!updates||!window.confirm('演習内容を保存しましたか？ 更新を適用して AP 演習ノートを再起動します。'))return
    setPending(true)
    setError('')
    try{await updates.restart()}
    catch(reason){setError(reason instanceof Error?reason.message:'更新を適用できませんでした。')}
    finally{setPending(false)}
  }

  if(!available)return null
  const busy=pending||state?.status==='checking'||state?.status==='downloading'||state?.status==='installing'
  const status=state?.status
  const statusText=error||!state?'更新の状態を確認しています…':
    status==='checking'?'新しいバージョンを確認しています…':
    status==='downloading'?'更新をダウンロードしています…':
    status==='installing'?'更新を適用しています…':
    status==='ready'?'バージョン '+state.latest+' を適用できます。':
    status==='error'?state.error||'更新を確認できませんでした。':
    status==='current'?'現在のバージョン（'+state.version+'）を使用しています。':
    '現在のバージョンは '+state.version+' です。'

  return <section className="card ap-update-settings" aria-labelledby="ap-update-title">
    <div className="ap-update-heading">
      <div>
        <h2 id="ap-update-title">アプリの更新</h2>
        <p>現在のバージョン　{state?.version??'確認中…'}</p>
      </div>
      <button type="button" role="switch" aria-label="アプリを自動更新する"
        aria-checked={state?.automatic??false} aria-describedby="ap-update-auto-hint"
        disabled={!state||pending} onClick={()=>void setAutomatic(!state?.automatic)}>
        {state?.automatic?'オン':'オフ'}<span aria-hidden="true"/>
      </button>
    </div>
    <p id="ap-update-auto-hint" className="ap-update-hint">
      {state?.automatic
        ?'起動時と6時間ごとに確認します。更新があれば、演習を終えてアプリを閉じたときに適用します。'
        :'自動確認と終了時の自動適用を停止しています。更新ボタンからいつでも確認できます。'}
    </p>
    <p className={'ap-update-status'+(error||status==='error'?' error':status==='ready'?' ready':'')}
      role={error||status==='error'?'alert':'status'} aria-live="polite">
      {busy?<LoaderCircle size={16} className="ap-update-spin"/>:
        error||status==='error'?<AlertCircle size={16}/>:
        status==='ready'?<Download size={16}/>:
        status==='current'?<CheckCircle size={16}/>:
        <RefreshCw size={16}/>}
      <span>{error||statusText}</span>
      {status==='downloading'&&state?.progress!==undefined&&<span>{Math.round(state.progress)}%</span>}
    </p>
    {state?.checkedAt!==undefined&&<p className="ap-update-checked">最終確認　{date(state.checkedAt)}</p>}
    <div className="ap-update-actions">
      <button type="button" className={status==='ready'?'btn primary':'btn'} disabled={busy||(!state&&!error)} onClick={status==='ready'?()=>void restart():()=>void check()}>
        {busy?(status==='downloading'?'ダウンロード中…':'確認中…'):
          status==='ready'?'更新して再起動':
          error||status==='error'?'もう一度確認':'更新を確認'}
      </button>
      {status==='ready'&&<span className="ap-update-save-hint">演習内容を保存してから再起動してください。</span>}
    </div>
    {state?.linux&&<p className="ap-update-linux-hint">Linux版では更新の適用時にシステム認証が表示されることがあります。</p>}
  </section>
}
