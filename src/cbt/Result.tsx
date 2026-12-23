import {useState} from 'react'
import {grades,short,type AppProps} from '../types'
import {attemptId,clock,kindName,type CbtResult} from './model'
import {breakdown,displayScore,title} from './analysis'
import {ChoiceHelp} from '../Tutor'
import Pdf from '../Pdf'
import Marking from './Marking'
import Report from './Report'

type Props={app:AppProps;result:CbtResult}
export default function Result({app,result:r}:Props){
  const [detail,show]=useState(!r.graded)
  const [pos,pick]=useState(r.selected.find(i=>r.sheets[i].answers.some(a=>!a.grade))??0)
  const report=breakdown(r,app.byId)
  const written=r.mode==='written'
  return <div className="cb-lobby">
    <div className="page-title"><h1>CBT演習結果</h1>
      <button className="btn" onClick={()=>app.go('cbt','history')}>結果・履歴へ</button></div>
    <div className="resume">
      <section>
        <span>{title(r,app.byId)}　{kindName[r.kind]}</span>
        <h2>{displayScore(r)}{r.kind==='mock'&&r.graded&&<span>　目標 60 点</span>}</h2>
        <span>{r.timeout?'時間切れで終了':'試験終了'}　使用時間 {clock(r.elapsedMs)} / {clock(r.limitMs)}</span>
      </section>
      {r.graded&&<div className="cb-report-head">
        {!!report.retry.length&&<button className="btn" onClick={()=>app.start(report.retry,true)}>間違えた問題を解き直す</button>}
        <button className="btn subtle" onClick={()=>app.go('review')}>復習一覧へ</button>
      </div>}
    </div>
    {r.graded&&<div className="tabs" aria-label="結果の表示">
      <button className={detail?'':'active'} aria-pressed={!detail} onClick={()=>show(false)}>結果分析</button>
      <button className={detail?'active':''} aria-pressed={detail} onClick={()=>show(true)}>{written?'解答・採点結果':'解答・解説'}</button>
    </div>}
    {!detail?<Report r={r} report={report} open={i=>{pick(i);show(true);window.scrollTo(0,0)}}/>:
      written?<Marking app={app} result={r} pos={pos} pick={pick} done={()=>show(false)}/>:
      <Choice app={app} result={r} pos={pos} pick={pick}/>}
  </div>
}

function Choice({app,result:r,pos,pick}:Props&{pos:number;pick:(n:number)=>void}){
  const s=r.sheets[pos],q=app.byId.get(s.qid)!,part=q.parts[0],a=s.answers[0]
  return <section className="card cb-report">
    <div className="cb-report-head">
      <button className="btn" disabled={!pos} onClick={()=>pick(pos-1)}>前の問題</button>
      <select aria-label="確認する問題" value={pos} onChange={e=>pick(Number(e.target.value))}>
        {r.sheets.map((sheet,i)=><option key={sheet.qid} value={i}>問{i+1}　{grades[sheet.answers[0].grade!]}</option>)}
      </select>
      <button className="btn" disabled={pos+1===r.sheets.length} onClick={()=>pick(pos+1)}>次の問題</button>
      <button className="text-link" onClick={()=>app.go('detail',attemptId(r,pos)+'#0')}>ノートを開く</button>
    </div>
    <h2>{short(q)}　{q.field}</h2>
    <div className="cb-report-head">
      <span className={'badge '+a.grade}>{grades[a.grade!]}</span>
      <strong>解答　{a.value||'未解答'}</strong><strong>正答　{part.answer}</strong>
      {a.firstChoice&&a.firstChoice!==a.value&&<span>最初の選択　{a.firstChoice}</span>}
      <span>{clock(s.spentMs)}　{a.flag&&'後で見直す'}</span>
    </div>
    <div className="cb-answer-paper"><Pdf q={q} zoom={app.data.settings.zoom}/></div>
    {part.explanation&&<p>{part.explanation}</p>}
    <ChoiceHelp key={q.id} q={q} data={app.data} update={app.update}/>
  </section>
}
