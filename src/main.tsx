import {createRoot} from 'react-dom/client'
import {lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode} from 'react'
import {House,Grid2x2,Calendar,RotateCcw,BookOpen,ChartNoAxesColumn,Database,Settings as Gear,HardDrive,PanelLeft, Clock,Bookmark,ChevronRight, ArrowRight, TriangleAlert, X} from 'lucide-react'
import '@fontsource-variable/noto-sans-jp'
import './style.css'
import type {AppProps, Route, Question, StudyData, Task} from './types'
import {makeAttempt,summary,timeText,dateKey} from './model'
import {loadStudy,saveStudy,saving} from './storage'
import {mergeCatalog,optionalFile} from './catalog'
import {validateCbt} from './cbt/validate'
import {validatePractice} from './practice-state'
import {PdfMode} from './PdfMode'
import Study from './Study'
import {Monitor} from 'lucide-react'

const CbtTutorial=lazy(()=>import('./cbt/TutorialScreen'))
const CbtExam=lazy(()=>import('./cbt/Exam'))
const Cbt=lazy(()=>import('./cbt/Lobby'))
const Exam=lazy(()=>import('./Exam'))
const Settings=lazy(()=>import('./Settings'))
const Notes=lazy(()=>import('./Notes'))
const Manage=lazy(()=>import('./Manage'))
const nav=[
  ['home','ホーム',House],['fields','分野別演習',Grid2x2],['years','年度別演習',Calendar],
  ['cbt','CBT演習',Monitor],
  ['review','復習',RotateCcw],['notes','間違いノート',BookOpen],['stats','学習記録',ChartNoAxesColumn],
  ['manage','問題管理',Database],['settings','設定',Gear]
] as const
const labels:Record<Route,string>={home:'ホーム',fields:'分野別演習',years:'年度別演習',setup:'演習条件の設定',review:'復習',notes:'間違いノート',detail:'ノート詳細',history:'回答履歴',stats:'学習記録',manage:'問題管理',edit:'問題の登録・編集',settings:'設定',ai:'AI連携',backup:'バックアップ',restore:'データ復元',exam:'演習',results:'演習結果',cbt:'CBT演習','cbt-run':'CBT演習中','cbt-result':'CBT演習結果','cbt-tutorial':'操作チュートリアル'}
const parents:Partial<Record<Route,Route>>={setup:'fields',detail:'notes',history:'notes',edit:'manage',ai:'settings',backup:'settings',restore:'settings','cbt-result':'cbt','cbt-run':'cbt'}
function locationInfo():[Route,string]{
  const [r,...arg]=location.hash.slice(1).split('/')
  try{if(Object.hasOwn(labels,r))return [r as Route,decodeURIComponent(arg.join('/'))]}catch{}
  return ['home','']
}

function Shell({route,data,go,children}:AppProps & {children:ReactNode}){
  const [folded,fold]=useState(window.innerWidth<1080)
  const [update,setUpdate]=useState('')
  useEffect(()=>{
    const api=window.apUpdates
    if(!api)return
    let received=false
    const off=api.subscribe(state=>{
      received=true
      setUpdate(state.status==='ready'?state.latest??'':'')
    })
    void api.state().then(state=>{
      if(!received&&state.status==='ready')setUpdate(state.latest??'')
    }).catch(()=>{})
    return off
  },[])
  const current=parents[route]??route
  const now=dateKey(new Date())
  const seconds=summary(data.attempts.filter(a=>dateKey(new Date(a.time))===now)).seconds
  return <div className={'shell'+(folded?' folded':'')}>
    <aside className="side">
      <button className="identity" aria-label="AP 演習ノート ホーム" onClick={()=>go('home')}><b>AP</b>
        <span>演習ノート<small>応用情報技術者試験</small></span></button>
      <nav aria-label="メインナビゲーション">{nav.map(([r,t,I])=>
        <div key={r}>{(r==='review'||r==='manage')&&<hr/>}
        <button className={current===r?'selected':''} aria-label={t} title={t} aria-current={current===r?'page':undefined}
          onClick={()=>{go(r);if(innerWidth<800)fold(true)}}><I size={18}/><span>{t}</span>{r==='review'&&<b>{data.review.length}</b>}</button></div>)}</nav>
      <div className="side-end"><div className="flex items-center gap-3"><HardDrive size={18}/>このPCに保存</div>
        <button onClick={()=>go('backup')}>バックアップ <ArrowRight size={13}/></button></div>
    </aside>
    {!folded&&<button aria-label="メニューを閉じる" className="side-overlay" onClick={()=>fold(true)}/>}
    <div className="workspace">
      <header className="top"><button className="tool" title="メニューの開閉" aria-expanded={!folded} onClick={()=>fold(!folded)}><PanelLeft size={18}/></button>
        {current!==route&&<><button className="crumb" onClick={()=>go(current)}>{labels[current]}</button><ChevronRight size={15}/></>}
        <span>{labels[route]}</span><div className="grow"/>
        {update&&route!=='settings'&&<button className="text-link" onClick={()=>go('settings')}>
          v{update} に更新できます <ArrowRight size={14}/>
        </button>}
        <div className="today"><Clock size={16}/> 今日の学習　{timeText(seconds)}</div>
        <button className="tool" title="お気に入り" onClick={()=>go('review','favorites')}><Bookmark size={18}/></button>
        <button className="tool" title="設定を開く" onClick={()=>go('settings')}><Gear size={18}/></button>
      </header>
      <main className="content">{children}</main>
    </div>
  </div>
}

function Rescue({data}:{data:StudyData}){
  const [message,report]=useState('')
  async function download(){
    try{
      const {downloadBackup}=await import('./backup')
      report('書き出し完了　'+downloadBackup({...data,lastBackup:Date.now()}))
    }catch(e){report(e instanceof Error?e.message:'書き出しに失敗しました。')}
  }
  return <><button onClick={download}>バックアップを書き出す</button>{message&&<span role="status">{message}</span>}</>
}

function App({initial,bank}:{initial:StudyData;bank:Question[]}){
  const [data,setData]=useState(initial)
  const ref=useRef(data)
  const [notice,toast]=useState('')
  const [error,setError]=useState('')
  const [writing,setWriting]=useState(false)
  const [want,setWant]=useState<{tasks:Task[];review:boolean}>()
  const [[requested,arg],navigate]=useState(locationInfo)
  // Back / reload must not reveal explanations or suspend a running test.
  const route=data.cbt&&data.cbt.since!==null?'cbt-run':requested==='cbt-run'&&!data.cbt?'cbt':requested
  const questions=useMemo(()=>[...data.custom,...bank],[data.custom,bank])
  const byId=useMemo(()=>new Map([...data.deleted,...questions].map(q=>[q.id,q])),[questions,data.deleted])
  const go=useCallback((r:Route,a='',historyMode?:'replace')=>{
    const url='#'+r+(a?'/'+encodeURIComponent(a):'')
    if(location.hash!==url){
      if(historyMode==='replace')history.replaceState(null,'',url)
      else history.pushState(null,'',url)
    }
    navigate([r,a])
    if(historyMode!=='replace')window.scrollTo(0,0)
  },[])
  useEffect(()=>{
    const change=()=>{navigate(locationInfo());window.scrollTo(0,0)}
    window.addEventListener('hashchange',change)
    return ()=>window.removeEventListener('hashchange',change)
  },[])
  useEffect(()=>{
    document.title=labels[route]+'｜AP 演習ノート'
    if(route==='cbt-run'&&requested!==route){
      history.replaceState(null,'','#cbt-run')
      navigate(['cbt-run',''])
    }
    document.documentElement.dataset.size=data.settings.size
    if((route==='exam'||route==='results')&&!data.session)go('home')
  },[route,requested,data.settings.size,!!data.session,go])
  useEffect(()=>{
    function warn(e:BeforeUnloadEvent){if(saving()||error){e.preventDefault();e.returnValue=true}}
    window.addEventListener('beforeunload',warn)
    return ()=>window.removeEventListener('beforeunload',warn)
  },[error])
  useEffect(()=>{if(notice){const id=setTimeout(()=>toast(''),3600);return ()=>clearTimeout(id)}},[notice])
  const update=useCallback((changes:Partial<StudyData>)=>{
    const next={...ref.current,...changes}
    ref.current=next
    setData(next)
    const root=document.getElementById('root')!
    root.setAttribute('aria-busy','true')
    if(changes.session||location.hash==='#exam')setWriting(true)
    return saveStudy(next).then(()=>{setError('');return true}).catch(e=>{
      setError('保存できませんでした。'+(e instanceof Error?e.message:'端末の空き容量をご確認ください。'))
      return false
    }).finally(()=>{
      if(!saving()){root.removeAttribute('aria-busy');setWriting(false)}
    })
  },[])
  const restore=useCallback(async(next:StudyData)=>{
    await saveStudy(next)
    ref.current=next;setData(next);setError('')
  },[])
  const start=useCallback((tasks:Task[],review=false,proceed=false)=>{
    const first=tasks[0]
    const old=ref.current.session
    const q=first&&(ref.current.custom.find(v=>v.id===first.qid)??byId.get(first.qid))
    if(!first||!q){toast('出題できる問題がありません。');return}
    if(!proceed&&old&&old.stage!=='finished'){
      if(tasks.length===1&&old.tasks.length===1&&old.current.qid===first.qid&&
        old.review===review&&JSON.stringify(first.indexes)===JSON.stringify(old.tasks[0].indexes)){
        go('exam');return
      }
      setWant({tasks,review});return
    }
    update({session:{tasks,position:0,current:makeAttempt(first,q),completed:[],stage:'answer',activePart:0,review}})
    go('exam')
  },[byId,go,update])
  const props:AppProps={data,update,restore,questions,byId,route,arg,go,start,notify:toast}
  const exam=(route==='exam'||route==='results')&&data.session
  const section=parents[route]??route
  const pdfMode=useMemo(()=>({
    continuous:data.settings.pdfContinuous??false,
    change:(pdfContinuous:boolean)=>update({settings:{...ref.current.settings,pdfContinuous}})
  }),[data.settings.pdfContinuous,update])
  return <PdfMode.Provider value={pdfMode}>
    <Suspense fallback={<div className="loader" role="status">読み込んでいます…</div>}>
      {route==='cbt-tutorial'?<CbtTutorial key={arg} arg={arg} go={go}/>:
      route==='cbt-run'&&data.cbt?<CbtExam key={data.cbt.id} {...props} run={data.cbt}/>:exam?<Exam {...props}
        latest={()=>ref.current} save={()=>update({})} saveState={error?'未保存':writing?'保存中':'保存済み'}/>:<Shell {...props}>
        {section==='cbt'?<Cbt key={route+arg} {...props}/>:section==='settings'?<Settings {...props}/>:section==='manage'?<Manage {...props}/>:section==='review'||section==='notes'?<Notes key={route+arg} {...props}/>:<Study {...props}/>}
      </Shell>}
    </Suspense>
    {notice&&<div className="app-toast" role="status">{notice}<button onClick={()=>toast('')} aria-label="通知を閉じる"><X size={16}/></button></div>}
    {error&&<div role="alert" className="write-error"><TriangleAlert size={16}/>{error}
      {data.cbt||exam?<><button onClick={()=>update({})}>再保存</button><Rescue data={data}/></>:<button onClick={()=>go('backup')}>バックアップ</button>}</div>}
    {want&&<div className="app-scrim" onKeyDown={e=>{if(e.key==='Escape')setWant(undefined)}}>
      <div className="app-dialog card" role="dialog" aria-modal="true" aria-label="別の演習を始めますか？">
        <h2>別の演習を始めますか？</h2>
        <p>中断中の演習の未確定の解答は破棄されます。採点済みの履歴は残ります。</p>
        <div className="flex gap-3 justify-end"><button autoFocus className="btn" onClick={()=>setWant(undefined)}>キャンセル</button>
          <button className="btn primary" onClick={()=>{setWant(undefined);start(want.tasks,want.review,true)}}>新しく始める</button></div>
      </div></div>}
  </PdfMode.Provider>
}

const root=createRoot(document.getElementById('root')!)
async function readBank(name:string):Promise<Question[]>{
  const response=await fetch('/'+name+'.json')
  if(!response.ok)throw new Error(name+' の問題データを取得できませんでした。')
  const records=await response.json()
  if(!Array.isArray(records)||!records.length)throw new Error('問題データを確認してください。')
  const [extra,texts]=await Promise.all([
    optionalFile<Question[]>(name+'-extra'),
    name==='morning'?optionalFile<Record<string,string>>('explanations'):undefined
  ])
  return mergeCatalog(records,extra,texts)
}
Promise.all([loadStudy(),readBank('written'),readBank('morning')])
  .then(([initial,a,b])=>{
    const bank=[...a,...b]
    let area='CBT演習'
    try{
      validateCbt(initial,new Map(bank.map(q=>[q.id,q])))
      area='通常演習'
      if(initial.session?.practice!==undefined)
        validatePractice(initial.session,new Map([...initial.deleted,...initial.custom,...bank].map(q=>[q.id,q])))
    }catch{
      root.render(<div className="loader"><h2>{area}の記録を開けませんでした</h2>
        <p>保存内容や参照先の過去問を確認してください。追加した過去問がある場合は、同じ問題を用意してから読み込み直してください。</p>
        <p>保存済みのデータは変更していません。確認用にそのまま書き出せます。</p>
        <div className="flex gap-4 justify-center items-center"><button className="btn" onClick={()=>location.reload()}>再読み込み</button>
        <Rescue data={initial}/></div></div>)
      return
    }
    root.render(<App initial={initial} bank={bank}/>)
  })
  .catch(e=>root.render(<div className="loader"><h2>学習データを開けませんでした</h2><p>{e.message}</p><button className="btn" onClick={()=>location.reload()}>再読み込み</button></div>))
