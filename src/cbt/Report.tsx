import {useRef,useState} from 'react'
import {ChevronRight} from 'lucide-react'
import type {AppProps} from '../types'
import {clock,required,rules,selectable,type CbtResult} from './model'
import {recentMocks,score,title,type Breakdown} from './analysis'
import './report.css'

export function Trends({app}:{app:AppProps}){
  return <div className="cb-trends">{(['choice','written'] as const).map(mode=>{
    const list=recentMocks(app.data.cbtHistory??[],mode)
    if(!list.length)return null
    return <section key={mode} className="card cb-report">
      <h2>{rules[mode].label}　{mode==='written'?'参考得点':'得点'}の推移</h2>
      <p>採点済みの本番模試（直近10回まで）。棒を選ぶとその回の結果を開きます。</p>
      <div className="cb-trend-line">
        <span>60点</span>
        {list.map(r=>{
          const date=new Date(r.finishedAt),points=score(r)!
          const label=date.toLocaleString('ja-JP')+' '+title(r,app.byId)+' '+points+'点'
          return <button key={r.id} title={label} aria-label={label} onClick={()=>app.go('cbt-result',r.id)}>
            <b style={{height:points+'%'}}><span>{points}</span></b>
            <small>{date.getMonth()+1}/{date.getDate()}</small>
          </button>
        })}
      </div>
    </section>
  })}</div>
}

function Pace({r,report}:{r:CbtResult;report:Breakdown}){
  const {times,answers}=report
  const [cursor,set]=useState(r.elapsedMs)
  const done=times.filter(t=>t<=cursor).length
  const x=(ms:number)=>ms/r.limitMs*100
  const y=(count:number)=>100-count/answers.length*100
  const line=times.map((t,i)=>' H'+x(t)+' V'+y(i+1)).join('')
  return <section className="card cb-report">
    <h2>解答のペース</h2>
    <p>最初に入力した{r.mode==='choice'?'問題':'採点対象の欄'}の累計です。解答を消しても数に含めます。</p>
    <div className="cb-plot">
      <strong>開始から {clock(cursor)}　{done} / {answers.length} {r.mode==='choice'?'問':'欄'}</strong>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {[0,25,50,75,100].map(v=><path key={v} d={'M0 '+v+'H100'}/>)}
        <path strokeDasharray="4 4" d="M0 100L100 0"/>
        <path className="cb-pace-line" d={'M0 100'+line+' H'+x(r.elapsedMs)}/>
        <path className="cb-cursor" d={'M'+x(cursor)+' 0V100'}/>
      </svg>
      <input type="range" aria-label="解答ペースの経過時間" min={0} max={Math.max(1,r.elapsedMs)}
        disabled={!r.elapsedMs} step={1} value={cursor} aria-valuetext={clock(cursor)+'　'+done+' / '+answers.length}
        onChange={e=>set(Number(e.target.value))} style={{width:'calc('+x(r.elapsedMs)+'% + 16px)'}}
        onKeyDown={e=>{
          if(!['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(e.key))return
          e.preventDefault()
          set(Math.min(r.elapsedMs,Math.max(0,cursor+(['ArrowLeft','ArrowDown'].includes(e.key)?-1:1)*60000)))
        }}/>
      <div><span>0:00</span><span>制限時間 {clock(r.limitMs)}</span></div>
    </div>
    <p>青線は実績、点線は均等に進めた場合です。つまみを動かすと終了までの経過を確認できます。</p>
  </section>
}

const filters={all:'すべて',wrong:'不正解・部分正解',blank:'未解答',flags:'後で見直す',changed:'解答を変更',again:'再訪した問題',out:'採点対象外'}
const effects={gained:'不正解 → 正解',lost:'正解 → 不正解',changed:'不正解 → 不正解'}
type Filter=keyof typeof filters

export default function Report({r,report,open}:{r:CbtResult;report:Breakdown;open:(pos:number)=>void}){
  const {answers,rows,correct,blank,flagged,revisit,gained,lost,excluded}=report
  const written=r.mode==='written',unit=written?'欄':'問'
  const [broad,setBroad]=useState(!written)
  const [field,choose]=useState('')
  const [filter,set]=useState<Filter>('all')
  const [sort,order]=useState('番号順')
  const table=useRef<HTMLElement>(null)
  const groups=report.groups(broad)
  const subset=groups.find(g=>g.field===field)?.items??rows
  const visible=subset.filter(row=>{
    if(filter==='out')return !row.selected
    if(filter==='all')return true
    if(!row.selected)return false
    switch(filter){
      case 'again':return row.s.visits>1
      case 'flags':return row.flags>0
      case 'wrong':return row.s.answers.some(t=>t.grade!=='ok')
      case 'blank':return row.blank>0
      case 'changed':return !!row.effect
    }
  })
  if(sort!=='番号順')visible.sort((a,b)=>sort==='時間が長い順'?b.s.spentMs-a.s.spentMs:b.s.revisitMs-a.s.revisitMs)
  const max=Math.max(1,...rows.map(x=>x.s.spentMs))
  return <>
    <div className="metric-grid">{[
      ['正解',correct+' / '+answers.length+' '+unit],['未解答',blank+' '+unit],['後で見直す',flagged+' '+unit],['再訪時の合計',clock(revisit)]
    ].map(([name,value])=><div key={name} className="card metric"><span>{name}</span><b>{value}</b></div>)}</div>
    <div className="cb-charts">
      <Pace r={r} report={report}/>
      <section className="card cb-report">
        <div className="cb-report-head"><h2>分野別の得点率</h2>
          {!written&&<button className="text-link" onClick={()=>{setBroad(!broad);choose('')}}>{broad?'分野を細かく見る':'3系統で見る'}</button>}
        </div>
        <p>分野を選ぶと、下の一覧を絞り込めます。{written&&'部分正解は半分で計算します。'}</p>
        <div className="cb-group-list">
          {groups.map(g=><button key={g.field} aria-pressed={field===g.field} onClick={()=>{
            choose(field===g.field?'':g.field)
            set('all')
            table.current?.scrollIntoView({block:'start'})
          }}><strong>{g.field}</strong><span>{g.items.length} 問　{clock(g.time)}</span>
            <div className="progress-line"><span style={{width:g.rate+'%'}}/></div><b>{g.rate}%</b></button>)}
        </div>
      </section>
    </div>
    <section ref={table} className="card study-log cb-rows">
      <div className="cb-report">
        <h2>問題別の時間と結果</h2>
        {!written&&<p>最初と最後の選択を比べると、不正解から正解に変わったのは {gained} 問、正解から不正解に変わったのは {lost} 問です。</p>}
        {selectable(r)&&<p>選択 {r.selected.length} / {required(r)} 問。採点対象外の大問に使った時間は {clock(excluded)} です。上の解答数や得点率は採点対象の集計です。</p>}
        <p>再訪は、別の問題から戻ってきたときの合計時間です。行を選ぶと解答を確認できます。</p>
        <div className="cb-report-head">
          {field&&<button className="btn subtle" onClick={()=>choose('')}>{field}　×</button>}
          <select aria-label="結果を絞り込む" value={filter} onChange={e=>set(e.target.value as Filter)}>
            {(Object.keys(filters) as Filter[]).filter(k=>(k!=='changed'||!written)&&(k!=='out'||selectable(r)&&!field))
              .map(k=><option key={k} value={k}>{filters[k]}</option>)}
          </select>
          <select aria-label="結果の並び順" value={sort} onChange={e=>order(e.target.value)}>
            {['番号順','時間が長い順','再訪時間が長い順'].map(v=><option key={v}>{v}</option>)}
          </select>
          <span>{visible.length} 問</span>
        </div>
      </div>
      {visible.length?<div className="scroll-table"><table>
        <thead><tr><th>問題</th><th>分野</th><th>所要時間</th><th>うち再訪</th>
          <th>{written?'未解答':'解答 / 正答'}</th><th>結果</th><th>見直し</th><th/></tr></thead>
        <tbody>{visible.map(({s,q,pos,selected,blank,flags,effect,rate})=><tr key={s.qid} onClick={()=>open(pos)}>
          <td><button className="text-link" aria-label={'問'+(pos+1)+'の解答を確認'}>問{pos+1}</button></td>
          <td>{q.field}</td><td>{clock(s.spentMs)}<div className="progress-line"><span style={{width:s.spentMs/max*100+'%'}}/></div></td>
          <td>{s.visits>1?clock(s.revisitMs):'—'}</td>
          <td>{written?blank+' / '+s.answers.length+' 欄':(s.answers[0].value||'未解答')+' / '+q.parts[0].answer}</td>
          <td>{selected?<span className={'badge '+(rate===100?'ok':rate?'part':'no')}>{written?rate+'%':rate?'正解':'不正解'}</span>:'対象外'}</td>
          <td>{[effect?effects[effect]:'',flags?'後で見直す'+(written?' '+flags+'欄':''):''].filter(Boolean).join('　')||'—'}</td>
          <td><ChevronRight size={16}/></td>
        </tr>)}</tbody>
      </table></div>:<div className="empty-list">条件に合う問題はありません。</div>}
    </section>
  </>
}
