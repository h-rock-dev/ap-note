import {useState} from 'react'
import {Sparkles} from 'lucide-react'
import {grades,short,type AppProps,type Assessment,type Grade,type Question} from '../types'
import {applyAssessment,attemptId,confirmGrades,markSheet,required,saveResult,unmarked,type CbtResult,type Mark} from './model'
import {AssessmentText} from '../Tutor'
import {useTutor} from '../useTutor'
import Modal from './Modal'
import './marking.css'

type AiResponse={items:(Assessment & {index:number})[]}

function SheetAi({app,result:r,pos,q}:{app:AppProps;result:CbtResult;pos:number;q:Question}){
  const sheet=r.sheets[pos]
  const filled=sheet.answers.flatMap((a,index)=>a.value.trim()?[{index,value:a.value}]:[])
  const enabled=app.data.settings.aiEnabled!==false&&!r.graded&&r.selected.includes(pos)&&!q.custom&&!!q.pdf&&filled.length>0
  const task=useTutor<AiResponse>(enabled,{qid:q.id,items:filled},res=>{
    app.update(saveResult(app.data,applyAssessment(r,pos,res.items)))
  })
  if(app.data.settings.aiEnabled===false||r.graded||!r.selected.includes(pos)||q.custom||!q.pdf)return null
  if(filled.length>0&&filled.every(({index})=>sheet.answers[index].assessment))return null
  return <div className="cb-ai ap-tutor">
    <h4>AI採点・添削</h4>
    {filled.length?<div className="ap-tutor-action">
      <p>この大問の問題画像・解答例と記入済みの答案（{filled.length}欄）をOpenAIに送ります。未採点の欄に判定を入れ、手動で付けた判定は維持します。ChatGPT の利用枠を使います。</p>
      {task.busy?<div className="ap-tutor-progress" role="status">
        <span>AIが確認中です…</span><button className="text-link" onClick={task.cancel}>中止</button>
      </div>:<button className="btn subtle" onClick={task.request}><Sparkles size={16}/>この大問をAIで採点</button>}
      {task.error&&<p role="alert">{task.error}</p>}
    </div>:<p>解答がすべて空欄のため、AIには送信しません。</p>}
  </div>
}

export default function Marking({app,result:r,pos,pick,done}:{
  app:AppProps;result:CbtResult;pos:number;pick:(pos:number)=>void;done:()=>void
}){
  const [confirm,setConfirm]=useState(false)
  const sheet=r.sheets[pos],selected=r.selected.includes(pos),q=app.byId.get(sheet.qid)!
  const pending=unmarked(r)
  function grade(marks:Mark[]){
    app.update(saveResult(app.data,markSheet(r,pos,marks)))
  }
  function submit(){
    app.update(saveResult(app.data,confirmGrades(r)))
    setConfirm(false)
    done()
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
      <SheetAi key={r.id+'-'+pos} app={app} result={r} pos={pos} q={q}/>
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
        {a.assessment&&<div className="cb-assessment ap-tutor">
          <AssessmentText value={a.assessment}/>
          {!r.graded&&selected&&a.grade!==a.assessment.grade&&<button className="btn subtle"
            onClick={()=>grade([{index:i,grade:a.assessment!.grade}])}>提案の判定を使う</button>}
          {!r.graded&&<p>参考判定です。上のボタンで変更できます。</p>}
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
