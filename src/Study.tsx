import {useEffect,useMemo,useState} from 'react'
import {optionalFile,type UpdateStatus} from './catalog'
import {ArrowRight,BookOpen,Clock,FileText,Target,RotateCcw,ChevronRight,Layers,CircleCheck,Database,Grid2x2,ChartNoAxesColumn,PanelLeft,HardDrive,Calendar,Settings,List,MessageSquare,ExternalLink} from 'lucide-react'
import {type AppProps, type Question, type Mode, type Attempt, type Task, topics, grades, short, modeLabel} from './types'
import {timeText,dateKey,summary,recentReviews,defaults,type PracticeFilter as Filter,type Target as Pool,selectTasks,getTasks,taskCount,categories} from './model'
import './study.css'
import {completePaper} from './cbt/model'

const fieldIcons=[Layers,CircleCheck,Database,Grid2x2,ChartNoAxesColumn,PanelLeft,HardDrive,FileText,Calendar,Settings,List]
const labelDate=(d:Date)=>d.toLocaleDateString('ja-JP',{year:'numeric',month:'long',day:'numeric',weekday:'short'})
function daily(as:Attempt[],days:number){
  const today=new Date()
  return Array.from({length:days},(_,j)=>{
    const d=new Date(today)
    d.setDate(d.getDate()+j+1-days)
    return {day:d,...summary(as.filter(a=>dateKey(new Date(a.time))===dateKey(d)))}
  })
}
function Chart({records,days=7,rate=false}:{records:Attempt[];days?:number;rate?:boolean}){
  const series=daily(records,days)
  const max=rate?100:Math.max(15,Math.ceil(Math.max(...series.map(s=>s.seconds/60))/15)*15)
  return <div className={'time-chart'+(rate?' rate-chart':'')}>
    {!rate&&[0,1,2,3].map(i=><div className="rule" key={i} style={{bottom:(i/3)*100+'%'}}><span>{max/3*i}</span></div>)}
    {series.map(({day,seconds,rate:score},j)=>{
      const v=rate?score:seconds/60
      const title=labelDate(day)+'　'+(rate?score===null?'—':score+'%':timeText(seconds))
      return <div key={j} className="bar-slot" title={title} aria-label={title} role="img">
        <div style={{height:(v||0)/max*100+'%',minHeight:v?3:0}}>{rate&&days<=7&&<span>{score===null?'—':score+'%'}</span>}</div>
        <small>{days===7?'日月火水木金土'[day.getDay()]:j%5===0||j===days-1?day.getDate():''}</small>
      </div>
    })}
  </div>
}
function Home({app}:{app:AppProps}){
  const {data,go,byId}=app
  const {attempts,session}=data
  const now=new Date(),sum=summary(attempts)
  const drafts=session&&session.stage!=='finished'?session:undefined
  const resume=drafts?byId.get(drafts.current.qid):undefined
  const reviews=recentReviews(data,byId)
  const week=new Date(now)
  week.setDate(week.getDate()-(week.getDay()+6)%7);week.setHours(0,0,0,0)
  const seconds=summary(attempts.filter(a=>a.time>=+week)).seconds
  const explanations=<button className="btn" onClick={()=>go('manage','morning')}><BookOpen size={17}/>午前の解説</button>
  if(!attempts.length&&!drafts)return <>
    <div className="page-title"><h1>ホーム</h1>{explanations}</div>
    <div className="card welcome"><BookOpen size={64} strokeWidth={1.7} color="var(--blue)"/>
      <h2>最初の演習を始めましょう</h2>
      <p>分野を選んで解答すると、学習記録と復習待ちの問題がここに表示されます。</p>
      <div className="actions"><button className="btn primary" onClick={()=>go('fields')}>分野から選ぶ <ArrowRight size={17}/></button><button className="btn" onClick={()=>go('years')}>年度から選ぶ</button></div>
      <div className="welcome-foot">旧版や別の環境で使っていた方<button className="text-link" onClick={()=>go('restore')}>バックアップから復元する <ArrowRight size={16}/></button></div>
    </div>
  </>
  const count=drafts?.current.items.filter(i=>i.value.trim()).length||0,max=drafts?.current.items.length||1
  const statCards=[
    [Clock,'今週の学習',timeText(seconds),'stats'],[FileText,'演習した問題',sum.count+' 問','years'],
    [Target,'正答率',sum.rate===null?'—':sum.rate+' %','stats'],[RotateCcw,'復習待ち',data.review.length+' 問','review']
  ] as const
  const backupDue=data.settings.remind&&attempts.length>0&&Date.now()-(data.lastBackup||attempts[attempts.length-1].time)>=7*864e5
  return <>
    <div className="page-title"><div className="flex items-baseline gap-6"><h1>ホーム</h1><small>{labelDate(now)}</small></div>
      <div className="flex flex-wrap gap-3">{explanations}<button className="btn primary" onClick={()=>go('fields')}>演習を始める <ArrowRight size={16}/></button></div></div>
    {backupDue&&<div className="hint amber">学習データを定期的に保存しましょう。<button className="text-link" onClick={()=>go('backup')}>バックアップを作成</button></div>}
    <div className="resume">
      <section><div className="flex items-center gap-3"><BookOpen size={20} color="#74c3fb"/>{resume?'前回の続き':'最近の演習'}</div>
        <h2>{resume?.title||byId.get(attempts[0]?.qid)?.title||'演習結果'}</h2>
        <span>{resume?modeLabel(resume)+'　/　'+(resume.field)+'　/　'+(resume.term?short(resume):'自作問題'):attempts.length?labelDate(new Date(attempts[0].time))+'　/　'+(byId.get(attempts[0].qid)?.field||''):''}</span>
      </section>
      <div className="resume-end">
        {drafts&&<div><div className="flex justify-between"><span>{drafts.stage==='check'?'答え合わせ中':'入力済み'}</span><b>{count} / {max} 問</b></div><Progress n={count/max*100}/></div>}
        <button className="btn" onClick={()=>drafts?go('exam'):data.session?go('results'):go('stats')}>{drafts?'続きから解く':'結果を見る'}<ArrowRight size={16}/></button>
      </div>
    </div>
    <div className="metric-grid">{statCards.map(([I,s,v,r])=><button className="card metric" key={s} onClick={()=>go(r)}>
      <span><I size={18} color="var(--blue)"/>{s}<ChevronRight size={16}/></span><b>{v}</b>
    </button>)}</div>
    <div className="home-grid"><section className="card"><div className="card-head"><h2>復習待ちの問題</h2><button className="text-link" onClick={()=>go('review')}>すべて見る →</button></div>
      {!reviews.length?<div className="empty-list"><CircleCheck size={30} color="var(--green)"/>復習待ちの問題はありません</div>:
      <table><thead><tr><th>問題</th><th>分野</th><th>前回の結果</th><th></th></tr></thead>
      <tbody>{reviews.slice(0,4).map(({q,item,a})=><tr key={q.id+':'+item.index} onClick={()=>go('detail',a.id+'#'+item.index)}><td><button>{short(q)} {q.mode==='written'?q.parts[item.index]?.label:''}</button></td><td>{q.field}</td><td><span className={'badge '+(item.grade??'')}>{item.grade?grades[item.grade]:'未採点'}</span></td><td><ChevronRight size={16}/></td></tr>)}</tbody></table>}</section>
      <section className="card"><div className="card-head"><h2>学習時間 <small>分</small></h2><button className="text-link" onClick={()=>go('stats')}>学習記録 →</button></div>
        <p>直近の 7 日間</p><Chart records={attempts}/></section></div>
  </>
}
function Progress({n}:{n:number}){return <div className="progress-line"><span style={{width:n+'%'}}/></div>}
function PairTabs({mode,set}:{mode:Mode;set:(m:Mode)=>void}){
  return <div className="tabs">{(['written','choice'] as const).map((m,i)=><button key={m} className={m===mode?'active':''} onClick={()=>set(m)}>{i?'四択':'記述式'}</button>)}</div>
}
function Fields({app,mode,set,setup}:{app:AppProps;mode:Mode;set:(m:Mode)=>void;setup:(f:Partial<Filter>)=>void}){
  const [order,setOrder]=useState('標準順')
  const [category,setCategory]=useState('')
  const {byId,data,questions}=app
  const fields=Array.from(new Set([...(mode==='written'?topics:Object.values(categories).flat()),...questions.filter(q=>q.mode===mode).map(q=>q.field)]))
  const available=fields.map((field,i)=>{
    const match=(q?:Question)=>q?.mode===mode&&q.field===field
    const as=data.attempts.filter(a=>match(byId.get(a.qid)))
    const stats=summary(as)
    return {field,i,stats,when:as[0]?.time||0,total:questions.filter(match).length,
      todo:data.review.filter(k=>match(byId.get(k.slice(0,k.lastIndexOf(':'))))).length}
  }).filter(f=>f.total&&(!category||mode==='written'||categories[category as keyof typeof categories]?.includes(f.field)))
  if(order==='最近の演習順')available.sort((a,b)=>b.when-a.when)
  if(order==='正答率が低い順')available.sort((a,b)=>(a.stats.rate??101)-(b.stats.rate??101))
  if(order==='復習待ちが多い順')available.sort((a,b)=>b.todo-a.todo)
  return <>
    <div className="page-title"><h1>分野別演習</h1><button className="btn" onClick={()=>setup({mode,order:'ランダム'})}>ランダム演習 <ArrowRight size={16}/></button></div>
    <div className="study-tools"><PairTabs mode={mode} set={set}/><small>全 {available.length} 分野</small>
      <div className="grow"/>
      {mode==='choice'&&<select value={category} onChange={e=>setCategory(e.target.value)} aria-label="大分類"><option value="">すべての分類</option>{Object.keys(categories).map(s=><option key={s}>{s}</option>)}</select>}
      <select aria-label="分野の表示順" value={order} onChange={e=>setOrder(e.target.value)}>{['標準順','最近の演習順','正答率が低い順','復習待ちが多い順'].map(s=><option key={s}>{s}</option>)}</select>
    </div>
    <div className="study-grid">{available.map(({field,i,stats,todo,total})=>{
      const Icon=fieldIcons[i%fieldIcons.length]
      return <button className="card field-card" key={field} onClick={()=>setup({field,mode})}>
        <strong><Icon color="var(--blue)" size={19}/>{field}<ChevronRight size={16}/></strong>
        <span className="flex justify-between">正答率　{stats.rate===null?'—':stats.rate+'%'}<small>{total} 問　 /　{todo} 問 復習待ち</small></span>
        <Progress n={stats.rate??0}/>
      </button>
    })}
    <button className="field-card any-field" onClick={()=>setup({mode})}>分野を指定せずに演習　→<small>全分野から出題</small></button></div>
  </>
}
function Years({app,mode,set,setup}:{app:AppProps;mode:Mode;set:(m:Mode)=>void;setup:(f:Partial<Filter>)=>void}){
  const [status,setStatus]=useState<UpdateStatus>()
  useEffect(()=>{void optionalFile<UpdateStatus>('ipa/update-status').then(setStatus)},[])
  const [field,filter]=useState(''),[order,sort]=useState('新しい年度順'),[page,turn]=useState(0)
  const qs=app.questions.filter(q=>q.mode===mode&&q.term)
  const terms=Array.from(new Set(qs.filter(q=>!field||q.field===field).map(q=>q.term!)))
  if(order==='古い年度順')terms.reverse()
  const pages=Math.ceil(terms.length/8)
  const years=qs.map(q=>q.year||0).filter(Boolean)
  const read=new Set(app.data.attempts.map(a=>a.qid))
  return <>
    <div className="page-title"><h1>年度別演習</h1></div>
    {typeof status?.message==='string'&&<div className={'hint '+(['needs-review','check-failed'].includes(status.status)?'amber':'')}>
      <MessageSquare size={17}/><div>{status.message} <small>確認日　{new Date(status.checkedAt).toLocaleDateString('ja-JP')}</small></div>
    </div>}
    <div className="study-tools"><PairTabs mode={mode} set={m=>{set(m);turn(0);filter('')}}/><div className="grow"/>
      <select aria-label="分野で絞り込み" value={field} onChange={e=>{filter(e.target.value);turn(0)}}><option value="">すべての分野</option>{Array.from(new Set(qs.map(q=>q.field))).map(f=><option key={f}>{f}</option>)}</select>
      <select aria-label="年度順" value={order} onChange={e=>{sort(e.target.value);turn(0)}}><option>新しい年度順</option><option>古い年度順</option></select></div>
    <div className="card year-list"><div className="scroll-table"><table><thead><tr><th>実施期</th><th>{mode==='written'?'演習した大問':'演習した問題'}</th><th>正答率</th><th>進捗</th><th>復習待ち</th><th>CBT演習</th><th/></tr></thead>
      <tbody>{terms.slice(page*8,page*8+8).map(t=>{
        const ids=new Set(qs.filter(q=>q.term===t&&(!field||field===q.field)).map(q=>q.id))
        const completed=Array.from(ids).filter(id=>read.has(id)).length
        const {rate}=summary(app.data.attempts.filter(a=>ids.has(a.qid)))
        const mock=completePaper(qs.filter(q=>q.term===t),mode)
        return <tr key={t} onClick={()=>setup({mode,term:t,field})}><td><button>{t}</button></td><td>{completed} / {ids.size} 問</td><td>{rate===null?'—':rate+' %'}</td><td><Progress n={completed/ids.size*100}/></td><td>{app.data.review.filter(k=>ids.has(k.slice(0,k.lastIndexOf(':')))).length} 問</td>
          <td>{mock?<button className="text-link" aria-label={t+' CBT本番模試'} onClick={e=>{e.stopPropagation();app.go('cbt',mode+'/'+t)}}>本番模試</button>:'—'}</td>
          <td><ChevronRight size={16}/></td></tr>
      })}</tbody></table></div>
      <div className="study-pages"><small>{Math.min(...years)} 〜 {Math.max(...years)} 年度　 /　{page*8+1} 〜 {Math.min(terms.length,(page+1)*8)} 件を表示</small>
        <div className="flex gap-2">{Array.from({length:pages},(_,i)=><button key={i} className={'btn '+(i===page?'subtle':'')} onClick={()=>turn(i)}>{i+1}</button>)}</div></div>
    </div>
    <div className="source-foot">出典　<a href="https://www.ipa.go.jp/shiken/mondai-kaiotu/index.html" target="_blank" rel="noreferrer">IPA 応用情報技術者試験 過去問題 <ExternalLink size={13}/></a>　問題冊子は原本を表示します。解答例と字数制限は演習用に整理し、午前の細分野は問題内容から推定しました。</div>
  </>
}

function Setup({app,filter,change}:{app:AppProps;filter:Filter;change:(next:Partial<Filter>,historyMode?:'replace')=>void}){
  const {mode,field,term,count,order,target}=filter
  const written=mode==='written'
  const unit=written?'大問':'問'
  const pool=useMemo(()=>app.questions.filter(q=>q.mode===mode),[app.questions,mode])
  const fields=useMemo(()=>Array.from(new Set(pool.map(q=>q.field))),[pool])
  const terms=useMemo(()=>Array.from(new Set(pool.filter(q=>!field||q.field===field).map(q=>q.term??(q.custom?'自作問題':'サンプル')))),[pool,field])
  // Keep the question list stable while the user adjusts the count.
  const tasks=useMemo(()=>getTasks(pool,app.data,{mode,field,term,target}),[pool,app.data,mode,field,term,target])
  const questionOptions=useMemo(()=>tasks.map(({qid})=>{
    const q=app.byId.get(qid)!
    return <option key={qid} value={qid}>{q.term?short(q)+'　':''}{q.mode==='written'||q.custom?q.title:q.field}</option>
  }),[tasks,app.byId])
  const [pick,setPick]=useState('')
  const choose=pick&&tasks.find(t=>t.qid===pick)
  const [draft,setDraft]=useState<string>()
  const max=choose?1:tasks.length
  const requested=draft?Math.max(1,Math.trunc(Number(draft))):count
  const n=taskCount(requested,max)
  const all=max>1&&n===max&&(!!draft||count==='all')
  const countLabel=all?'全問（'+n+unit+'）':n+' '+unit
  function commitCount(value:number){
    setDraft(undefined)
    change({count:value===max?'all':value},'replace')
  }
  function finishCount(){
    if(draft)commitCount(n)
    else setDraft(undefined)
  }
  const review=['復習待ち','部分正解','過去に不正解'].includes(target)
  const options=<T extends string>(name:string,items:T[],selected:T,select:(v:T)=>void)=>
    <div className="filter-row" role="group" aria-label={name}><strong>{name}</strong><div className="choices">{items.map(v=>
      <button key={v} className={'btn '+(v===selected?'subtle':'')} aria-pressed={v===selected} onClick={()=>{setPick('');select(v)}}>{v}</button>)}</div></div>
  const prepare=(t:Task[])=>{if(t.length)app.start(t,review)}
  return <>
    <div className="page-title"><h1>演習条件の設定</h1></div>
    <div className="filter-columns">
      <section className="card">
        <h2>出題条件</h2>
        <div className="filter-body">
          {options('問題形式',['記述式','四択'],written?'記述式':'四択',v=>{if(written!==(v==='記述式'))change({mode:written?'choice':'written',field:'',term:'',count:count==='all'?'all':1})})}
          <label className="filter-row"><strong>分野</strong><select value={field} onChange={e=>{setPick('');change({field:e.target.value,term:''})}}><option value="">すべての分野</option>{fields.map(f=><option key={f}>{f}</option>)}</select></label>
          <label className="filter-row"><strong>実施期</strong><select value={term} onChange={e=>{setPick('');change({term:e.target.value})}}><option value="">すべての年度</option>{terms.map(t=><option key={t}>{t}</option>)}</select></label>
          {options<Pool>('出題対象',['すべて','未演習','復習待ち','お気に入り','部分正解','過去に不正解'],target,v=>change({target:v}))}
          {options('出題順',['新しい順','古い順','ランダム'],order,v=>change({order:v}))}
          <div className="filter-row" role="group" aria-label="問題数"><strong>問題数</strong>
            <div className="question-count">
              <div className="count-stepper">
                <button className="btn" aria-label="問題数を減らす" disabled={n<=1} onClick={()=>commitCount(n-1)}>−</button>
                <input type="number" aria-label="問題数" inputMode="numeric" min={max?1:0} max={max} step={1}
                  disabled={max<=1} value={draft??n} onChange={e=>setDraft(e.target.value)}
                  onBlur={finishCount} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/>
                <button className="btn" aria-label="問題数を増やす" disabled={n>=max} onClick={()=>commitCount(n+1)}>＋</button>
                <span>{unit}</span>
              </div>
              <div className="count-track">
                <input type="range" aria-label="問題数" min={max?1:0} max={max} step={1} value={n}
                  aria-valuetext={countLabel} disabled={max<=1}
                  onChange={e=>setDraft(e.target.value)} onPointerUp={finishCount} onKeyUp={finishCount} onBlur={finishCount}
                  onPointerCancel={()=>setDraft(undefined)}/>
                <div>{max>1?<><span>1{unit}</span><span>全問（{max}{unit}）</span></>:
                  <span>{choose?'指定した問題のみ':max?'該当する問題は1'+unit+'です':'該当する問題がありません'}</span>}</div>
              </div>
            </div>
          </div>
          {tasks.length>0&&<label className="filter-row"><strong>問題を指定</strong>
            <select value={pick} onChange={e=>setPick(e.target.value)}>
              <option value="">条件に従って選ぶ</option>
              {questionOptions}
            </select>
          </label>}
        </div>
      </section>
      <aside className="card"><h2>今回の演習</h2>
        <dl>{[['形式',written?'記述式':'四択'],['分野',field||'全分野'],['該当する問題',tasks.length+' '+unit],['問題数',countLabel],['目安時間',n*(written?30:2)+' 分']].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        {n===0&&<p className="no-matches">該当する問題がありません。条件を変更してください。</p>}
        <button className="btn primary" disabled={!n} onClick={()=>prepare(choose?[choose]:selectTasks(tasks,{...filter,count:n}))}>演習を開始 <ArrowRight size={17}/></button>
        <button className="text-link" onClick={()=>app.go('fields',mode)}>分野に戻る</button>
      </aside>
    </div>
    <div className="hint"><MessageSquare size={18}/>{written?'解答は入力中も自動保存されます。答え合わせでは、設問ごとに自己採点できます。':'選択すると正答を表示します。間違えた問題は復習一覧に自動で追加されます。'}</div>
  </>
}
function Statistics({app,setup}:{app:AppProps;setup:(f:Partial<Filter>)=>void}){
  const [days,period]=useState(7)
  const since=new Date();since.setDate(since.getDate()+1-days);since.setHours(0,0,0,0)
  const records=app.data.attempts.filter(a=>a.time>=since.getTime())
  const stats=summary(records)
  const rows=Array.from(new Set(records.map(a=>app.byId.get(a.qid)?.field).filter((s):s is string=>!!s)))
  return <>
    <div className="page-title"><h1>学習記録</h1><select aria-label="集計期間" value={days} onChange={e=>period(Number(e.target.value))}>{[7,14,30].map(n=><option key={n} value={n}>直近 {n} 日間</option>)}</select></div>
    <div className="statistics">
      <div className="card"><h2>学習時間 <small>分</small></h2><b>{timeText(stats.seconds)}</b><Chart records={records} days={days}/></div>
      <div className="card"><h2>正答率の推移 <small>直近 {days} 日間</small></h2><b>{stats.rate===null?'—':stats.rate+' %'}</b><Chart records={records} days={days} rate/></div>
    </div>
    <div className="card study-log"><div className="card-head"><h2>分野別の成績</h2><button className="text-link" onClick={()=>app.go('fields')}>分野別演習へ →</button></div>
      <div className="scroll-table"><table><thead><tr>{['分野','演習数','○ 正解','△ 部分正解','× 不正解','正答率',''].map(v=><th key={v}>{v}</th>)}</tr></thead>
        <tbody>{rows.map(f=>{
          const attempts=records.filter(a=>app.byId.get(a.qid)?.field===f)
          const s=summary(attempts)
          return <tr key={f} onClick={()=>setup({field:f,mode:app.byId.get(attempts[0].qid)?.mode})}><td><button>{f}</button></td><td>{s.count} 問</td><td>{s.ok}</td><td>{s.part}</td><td>{s.no}</td><td>{s.rate} %</td><td><ChevronRight size={16}/></td></tr>
        })}</tbody></table></div>
      {!rows.length&&<div className="empty-list">この期間の学習記録はありません。</div>}
      <p className="stats-note">演習数は採点した小問の合計です。正答率はそのうち正解した割合です。</p>
    </div>
  </>
}
export default function Study(app:AppProps){
  const {route,arg,go}=app
  const mode=arg==='choice'?'choice':'written'
  const setup=(f:Partial<Filter>,historyMode?:'replace')=>go('setup',JSON.stringify({...defaults,...f}),historyMode)
  const set=(m:Mode)=>go(route,m)
  if(route==='fields')return <Fields app={app} mode={mode} set={set} setup={setup}/>
  if(route==='years')return <Years app={app} mode={mode} set={set} setup={setup}/>
  if(route==='stats')return <Statistics app={app} setup={setup}/>
  if(route==='setup'){
    let f:Filter=defaults
    try{
      const a=JSON.parse(arg)
      if(['written','choice'].includes(a?.mode)&&typeof a.field==='string'&&typeof a.term==='string'&&(a.count==='all'||Number.isSafeInteger(a.count)&&a.count>0)&&typeof a.order==='string'&&typeof a.target==='string')f=a
    }catch{}
    return <Setup app={app} filter={f} change={(next,historyMode)=>setup({...f,...next},historyMode)}/>
  }
  return <Home app={app}/>
}
