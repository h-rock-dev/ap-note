import {useState} from 'react'
import {grades,short,type AppProps,type Grade} from '../types'
import {attemptId,confirmGrades,markSheet,required,saveResult,unmarked,type CbtResult,type Mark} from './model'
import Modal from './Modal'
import './marking.css'

export default function Marking({app,result:r}:{app:AppProps;result:CbtResult}){
  const [pos,pick]=useState(r.selected.find(i=>r.sheets[i].answers.some(a=>!a.grade))??0)
  const [confirm,setConfirm]=useState(false)
  const sheet=r.sheets[pos],selected=r.selected.includes(pos),q=app.byId.get(sheet.qid)!
  const pending=unmarked(r)
  function grade(marks:Mark[]){
    app.update(saveResult(app.data,markSheet(r,pos,marks)))
  }
  function submit(){
    app.update(saveResult(app.data,confirmGrades(r)))
    setConfirm(false)
    window.scrollTo(0,0)
  }
  return <div className="card cb-mark">
    <div className="cb-mark-head">
      <div><h2>{r.graded?'解答と採点結果':'自己採点'}</h2>
        <p>採点対象 {r.selected.length} / {required(r)} 問　{!r.graded&&'未採点 '+pending+' 欄'}</p></div>
      {!r.graded&&<button className="btn primary" disabled={!!pending} onClick={()=>setConfirm(true)}>採点を確定</button>}
    </div>
    <div className="cb-mark-body">
      <p>各大問を同じ配点とし、解答欄ごとに均等に割ります。部分正解は半分、未解答と選択不足分は0点です。公式の配点とは異なる場合があります。</p>
      <div className="choices">
        {r.sheets.map((s,i)=>{
          const count=s.answers.filter(a=>!a.grade).length
          return <button key={s.qid} aria-pressed={i===pos} className={'btn '+(i===pos?'subtle':'')}
            onClick={()=>pick(i)}>問{i+1}<small>{!r.selected.includes(i)?'対象外':count?'残り'+count+'欄':'採点済み'}</small></button>
        })}
      </div>
      <h3>{short(q)}　{q.field}　{q.title}</h3>
      {!selected&&<p>この問題は「問題選択」で確定していないので、採点・復習の対象外です。</p>}
      {sheet.answers.map((a,i)=><section key={sheet.qid+i} aria-label={q.parts[i].label}>
        <h4>{q.parts[i].label}{a.flag&&<small>後で見直す</small>}</h4>
        <div className="cb-compare">
          <div><small>あなたの解答</small><p>{a.value.trim()?a.value:'未解答'}</p></div>
          <div><small>解答例</small><p>{q.parts[i].answer}</p></div>
        </div>
        {selected&&<div className="cb-grades">
          {!r.graded&&a.value.trim()?(Object.keys(grades) as Grade[]).map(g=>
            <button key={g} className={'btn '+(a.grade===g?'subtle':'')} aria-pressed={a.grade===g}
              onClick={()=>grade([{index:i,grade:g}])}>{grades[g]}</button>):
            a.grade&&<span className={'badge '+a.grade}>{grades[a.grade]}</span>}
          {r.graded&&<button className="text-link" onClick={()=>app.go('detail',attemptId(r,pos)+'#'+i)}>ノートを開く</button>}
        </div>}
      </section>)}
      {!r.graded&&<div className="cb-grades">
        {pending>0?<button className="btn subtle" onClick={()=>{
          const n=r.selected.find(i=>r.sheets[i].answers.some(a=>!a.grade))!
          pick(n)
          document.querySelector('.cb-mark')?.scrollIntoView()
        }}>未採点の大問へ（残り{pending}欄）</button>:
        <button className="btn primary" onClick={()=>setConfirm(true)}>採点を確定して結果を見る</button>}
      </div>}
    </div>
    {confirm&&<Modal className="app-dialog card" title="採点の確定" close={()=>setConfirm(false)}>
      <h2>採点を確定しますか？</h2>
      <p>{r.selected.length}問の結果を学習記録と復習に反映します。確定後は判定を変更できません。</p>
      <div className="flex justify-end gap-3"><button className="btn" onClick={()=>setConfirm(false)}>戻る</button>
        <button className="btn primary" onClick={submit}>確定する</button></div>
    </Modal>}
  </div>
}
