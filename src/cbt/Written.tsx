import {useLayoutEffect,useState} from 'react'
import type {Question} from '../types'
import {control,toggle,type Control} from './fields'
import {required,selectable,type Action,type CbtRun} from './model'
import Editor from './Editor'
import Floating from './Floating'
import './written.css'

type Props={run:CbtRun;send:(action:Action)=>void}
export function Picker({run,byId,commit,example}:{
  run:CbtRun;byId:Map<string,Question>;commit:(positions:number[])=>void;example:number[]
}){
  const tutorial=run.kind==='tutorial'
  const [draft,select]=useState(tutorial?example:run.selected)
  const max=tutorial?2:required(run)
  const fields=tutorial?['情報セキュリティ','経営戦略','プログラミング']:run.sheets.map(s=>byId.get(s.qid)!.field)
  const excess=draft.length>max
  return <Floating name="問題選択" kind="picker" transparent footer={<>
    {excess&&<p className="cb-warning" role="alert">選択問題を {max} 問以内にしてください。</p>}
    <button className="cb-btn" disabled={excess} onClick={()=>commit(draft)}>選択</button>
  </>}>
    <p>解答する問題を選び、「選択」を押してください。試験時間内は何度でも変更できます。</p>
    <p className="cb-warning">「選択」を押すまでは変更が反映されません。</p>
    <strong>選択中：{draft.length} / {max} 問</strong>
    {fields.map((field,i)=><label key={i}>
      <input type="checkbox" checked={draft.includes(i)} disabled={i===0} aria-label={'問題'+(i+1)}
        onChange={e=>select(e.target.checked?[...draft,i].sort((a,b)=>a-b):draft.filter(n=>n!==i))}/>
      問題{i+1}　{field} {i===0&&<small>（必須）</small>}
    </label>)}
  </Floating>
}

function Input({field,label,value,change}:{
  field:Control;label:string;value:string;change:(v:string)=>void
}){
  switch(field.type){
    case 'buttons':return <div className="cb-options">{field.options.map(v=>
      <button key={v} aria-pressed={v===value} onClick={()=>change(v===value?'':v)}>{v}</button>)}</div>
    case 'multi':return <div className="cb-multi">{field.options.map(v=>
      <label key={v}><input type="checkbox" checked={value.split('，').includes(v)}
        onChange={()=>change(toggle(field.options,value,v))}/>{v}</label>)}</div>
    case 'dropdown':return <select aria-label={label} value={value} onChange={e=>change(e.target.value)}>
      <option value=""/>{field.options.map(v=><option key={v}>{v}</option>)}</select>
    default:return <Editor field={field} label={label} value={value} change={change}/>
  }
}

export function Written({run,q,send,target}:Props&{q:Question;target?:{index:number}}){
  const sheet=run.sheets[run.position]
  const guide=run.kind==='tutorial'&&q.parts.length===1&&!!q.parts[0].prompt
  useLayoutEffect(()=>{
    if(target)document.getElementById('cb-part-'+target.index)?.focus()
  },[target])
  return <div className="cb-written">
    {selectable(run)&&<p className={run.selected.includes(run.position)?'cb-selected':'cb-alert'}>
      {run.selected.includes(run.position)?'問題'+(run.position+1)+'　選択済み':
        'この問題は未選択です。画面右上の「問題選択」から選んでください。'}
    </p>}
    {guide?<div role="group" aria-label={q.parts[0].label} className="cb-part" id="cb-part-0" tabIndex={-1}>
      <label className="cb-flag">
        <input type="checkbox" aria-label={q.parts[0].label+'を後で見直す'} checked={sheet.answers[0].flag}
          onChange={()=>send({type:'flag',index:0})}/>{q.parts[0].label}
      </label>
      <p className="cb-guide-note">{q.parts[0].prompt}</p>
    </div>:q.parts.map(({label},i)=>{
      const a=sheet.answers[i]
      const field=control(q,i,a.value)
      return <div key={i} role="group" aria-label={label} className="cb-part" id={'cb-part-'+i} tabIndex={-1}>
        <label className="cb-flag">
          <input type="checkbox" aria-label={label+'を後で見直す'} checked={a.flag}
            onChange={()=>send({type:'flag',index:i})}/>{label}
        </label>
        {field.type==='line'&&<small>
          {field.accept==='integer'?'半角数字':field.accept==='alphanumeric'?'半角英数字':''}
          {field.limit?' '+field.limit+'字以内':''}
        </small>}
        <div className="cb-answer">
          <Input field={field} label={label+'の解答'} value={a.value}
            change={value=>send({type:'answer',index:i,value})}/>
        </div>
      </div>
    })}
  </div>
}
