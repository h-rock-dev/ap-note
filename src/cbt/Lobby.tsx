import {useState} from 'react'
import {ArrowRight,ChevronRight,Clock,Play} from 'lucide-react'
import type {AppProps,Mode} from '../types'
import {defaults,getTasks,selectTasks,type Filter} from '../model'
import {change,clock,completePaper,createRun,kindName,remaining,rules} from './model'
import {displayScore,title} from './analysis'
import Result from './Result'
import {Trends} from './Report'
import Modal from './Modal'
import InputMethod from './InputMethod'
import {tutorialMinutes} from './tutorial'
import './lobby.css'

function History({app}:{app:AppProps}){
  const rows=app.data.cbtHistory??[]
  if(!rows.length)return <div className="card empty-list">CBT演習を終えると、ここに結果が表示されます。</div>
  return <><Trends app={app}/><section className="card study-log">
    <div className="scroll-table"><table>
      <thead><tr><th>実施日時</th><th>演習</th><th>科目・実施期</th><th>使用時間</th><th>得点</th><th/></tr></thead>
      <tbody>{rows.map(r=><tr key={r.id} onClick={()=>app.go('cbt-result',r.id)}>
        <td><button>{new Date(r.finishedAt).toLocaleString('ja-JP',{dateStyle:'short',timeStyle:'short'})}</button></td>
        <td>{kindName[r.kind]}</td><td>{title(r,app.byId)}</td><td>{clock(r.elapsedMs)}</td>
        <td>{displayScore(r)}</td><td><ChevronRight size={16}/></td>
      </tr>)}</tbody>
    </table></div>
  </section></>
}

type Tab='mock'|'practice'|'history'
const tabs={mock:'CBT本番模試',practice:'CBT練習',history:'結果・履歴'}
const practiceDefaults=(mode:Mode):Filter=>({...defaults,mode,count:mode==='choice'?10:1})
export default function Lobby(app:AppProps){
  const {data,questions,byId,go,update,route,arg}=app
  const [source,period]=arg.split('/')
  const [tab,choose]=useState<Tab>(arg==='history'?'history':'mock')
  const [filter,setFilter]=useState(()=>practiceDefaults(source==='written'?'written':'choice'))
  const {mode}=filter
  const written=mode==='written'
  const [picked,pick]=useState(period??'')
  const [minutes,setMinutes]=useState(written?'30':'19')
  const [confirm,setConfirm]=useState(false)
  const [kana,setKana]=useState(false)
  if(route==='cbt-result'){
    const r=data.cbtHistory?.find(x=>x.id===arg)
    if(r)return <Result app={app} result={r}/>
  }
  const pool=questions.filter(q=>q.mode===mode&&q.term&&q.pdf&&!q.custom&&!q.sample&&q.parts.length)
  const terms=[...new Set(pool.map(q=>q.term!))]
  const full=terms.filter(t=>completePaper(pool.filter(q=>q.term===t),mode))
  const term=full.includes(picked)?picked:full[0]
  const practice=tab==='practice'
  const candidates=getTasks(pool,data,filter)
  const amount=practice?Math.min(candidates.length,filter.count):rules[mode].questions
  const length=practice?Number(minutes):rules[mode].minutes
  const invalid=practice?(!amount||!Number.isInteger(filter.count)||!Number.isInteger(length)||length<1||length>360):!term
  const draft=data.cbt
  function subject(value:Mode){
    if(value===mode)return
    pick(term)
    setFilter(practiceDefaults(value))
    setMinutes(value==='written'?'30':'19')
  }
  function start(){
    if(draft||invalid)return
    const qs=practice?selectTasks(candidates,filter).map(x=>byId.get(x.qid)!):pool.filter(q=>q.term===term)
    update({cbt:{...createRun(qs,practice?'practice':'mock',length),kana}})
    go('cbt-run')
  }
  return <div className="cb-lobby">
    <div className="page-title"><h1>CBT演習</h1></div>
    {draft&&<div className="resume">
      <section><div><Clock size={18}/> 中断中のCBT練習</div>
        <h2>{rules[draft.mode].label}　残り {clock(remaining(draft,Date.now()))}</h2>
        <span>問{draft.position+1} / 全{draft.sheets.length}問</span></section>
      <button className="btn" onClick={()=>{update({cbt:change(draft,{type:'resume'},Date.now())});go('cbt-run')}}>続きから解く <ArrowRight size={16}/></button>
    </div>}
    <div className="tabs" aria-label="CBTのメニュー">
      {(Object.keys(tabs) as Tab[]).map(k=><button key={k} className={tab===k?'active':''} aria-pressed={tab===k}
        onClick={()=>choose(k)}>{tabs[k]}</button>)}
    </div>
    {tab==='history'?<History app={app}/>:<>
      <div className="filter-columns">
        <section className="card">
          <h2>出題条件</h2>
          <div className="filter-body">
            <div className="filter-row" role="group" aria-label="科目"><strong>科目</strong>
              <div className="choices">{(['choice','written'] as const).map(m=>
                <button key={m} className={'btn '+(m===mode?'subtle':'')} aria-pressed={m===mode}
                  onClick={()=>subject(m)}>{m==='choice'?'科目A（四択）':'科目B（記述式）'}</button>)}</div></div>
            {practice?<Practice value={filter} setFilter={setFilter} minutes={minutes} setMinutes={setMinutes}
              fields={[...new Set(pool.map(q=>q.field))]} terms={terms} available={candidates.length}/>:
              <label className="filter-row"><strong>実施期</strong><select value={term} onChange={e=>pick(e.target.value)}>
                {full.map(t=><option key={t}>{t}</option>)}</select></label>}
          </div>
          <div className="cb-facts">
            <h3>開始前の確認</h3>
            {written&&<p>{practice?'条件に合う設問を含む大問を出題します。全設問が採点対象です。':
              '問1（情報セキュリティ）は必須です。問2～11から4問を選び、「選択」で確定してください。'}</p>}
            <p>{practice?'「一時停止」で休憩や中断ができます。':'一時停止はできません。アプリを閉じている間も時間は進みます。'}</p>
            <p>残り時間が0になると自動で終了します。{written?'終了後に解答例を見て自己採点します。':'正答と解説は終了後に確認できます。'}</p>
          </div>
        </section>
        <aside className="card">
          <h2>今回の演習</h2>
          <dl>
            <div><dt>方式</dt><dd>{tabs[tab]}</dd></div>
            <div><dt>問題数</dt><dd>{amount} 問{written&&!practice&&'中 5 問に解答'}</dd></div>
            <div><dt>制限時間</dt><dd>{length||'—'} 分</dd></div>
          </dl>
          {invalid&&<p className="no-matches" role="alert">{practice?'出題条件と制限時間を確認してください。':'出題できる実施期がありません。'}</p>}
          {draft&&<p className="no-matches">中断中の練習を終了すると新しい演習を始められます。</p>}
          <button className="btn primary" disabled={invalid||!!draft} onClick={()=>setConfirm(true)}>
            <Play size={16}/>{practice?'練習を開始':'本番模試を開始'}
          </button>
          <div className="cb-tour-link">
            <h3>試験画面を試す</h3>
            <p>{rules[mode].label}の操作を{tutorialMinutes(mode)}分間練習できます。学習記録には残りません。</p>
            <button className="btn" onClick={()=>go('cbt-tutorial',mode+'/'+(term??''))}>操作チュートリアル</button>
          </div>
        </aside>
      </div>
      <p className="source-foot">出典　IPA 応用情報技術者試験 過去問題。令和8年度の公開資料に基づく非公式の演習です。</p>
    </>}
    {confirm&&<Modal title="開始の確認" className="app-dialog card" close={()=>setConfirm(false)}>
        <h2>{rules[mode].label}　{practice?'CBT練習':term}</h2>
        <p>{amount}問{written&&!practice&&'中5問に解答'}、制限時間は{length}分です。{!practice&&'開始後は一時停止できません。'}</p>
        <InputMethod kana={kana} select={setKana}/>
        <div className="flex justify-end gap-3"><button className="btn" onClick={()=>setConfirm(false)}>戻る</button>
          <button className="btn primary" onClick={start}>開始する</button></div>
    </Modal>}
  </div>
}

function Practice({value:f,setFilter,minutes,setMinutes,fields,terms,available}:{
  value:Filter;setFilter:(f:Filter)=>void;minutes:string;setMinutes:(n:string)=>void;fields:string[];terms:string[];available:number
}){
  const max=rules[f.mode].questions
  return <>
    <label className="filter-row"><strong>実施期</strong><select value={f.term} onChange={e=>setFilter({...f,term:e.target.value})}>
      <option value="">すべての年度</option>{terms.map(t=><option key={t}>{t}</option>)}</select></label>
    <label className="filter-row"><strong>分野</strong><select value={f.field} onChange={e=>setFilter({...f,field:e.target.value})}>
      <option value="">すべての分野</option>{fields.map(t=><option key={t}>{t}</option>)}</select></label>
    <label className="filter-row"><strong>出題対象</strong><select value={f.target} onChange={e=>setFilter({...f,target:e.target.value as Filter['target']})}>
      {['すべて','未演習','復習待ち',...(f.mode==='written'?['部分正解']:[]),'過去に不正解','お気に入り'].map(t=><option key={t}>{t}</option>)}</select></label>
    <label className="filter-row"><strong>出題順</strong><select value={f.order} onChange={e=>setFilter({...f,order:e.target.value as Filter['order']})}>
      {['新しい順','古い順','ランダム'].map(t=><option key={t}>{t}</option>)}</select></label>
    <label className="filter-row"><strong>問題数</strong><span><input type="number" min={1} max={max} value={f.count||''}
      onChange={e=>setFilter({...f,count:Math.min(max,Math.max(0,Number(e.target.value)))})}/> 問　<small>該当 {available} 問</small></span></label>
    <label className="filter-row"><strong>制限時間</strong><span><input type="number" min={1} max={360} value={minutes}
      onChange={e=>setMinutes(e.target.value)}/> 分　<small>1〜360分</small></span></label>
  </>
}
