import {useEffect, useRef, useState} from 'react'
import {ArrowUpRight, BookOpen, MessageCircle, Sparkles, X} from 'lucide-react'
import {grades, type AppProps, type Assessment, type Explanation, type Question, type Session} from './types'
import {explanationLinks} from './explanationLinks'
import {useTutor} from './useTutor'
import './tutor.css'

type Context=Pick<AppProps,'data'|'update'> & {q:Question}
type Result={items:(Assessment & {index:number})[]}

function Action({task,label,details,preview}:{task:ReturnType<typeof useTutor>;label:string;details:string;preview?:string}){
  const [expanded,show]=useState(false)
  if(preview&&!expanded&&!task.busy&&!task.error)return <button className="btn pr-ai" onClick={()=>show(true)}>
    {preview==='AIに質問する'?<MessageCircle size={18}/>:<Sparkles size={18}/>}{preview}
  </button>
  return <div className="ap-tutor-action">
    <p>{details} ChatGPT の利用枠を使います。</p>
    {task.busy?<div className="ap-tutor-progress" role="status">
      <span>AIが確認中です…</span><button className="text-link" onClick={task.cancel}>中止</button>
    </div>:<button className="btn subtle" onClick={task.request}><Sparkles size={16}/>{label}</button>}
    {task.error&&<p role="alert">{task.error}</p>}
  </div>
}

export function AssessmentText({value}:{value:Assessment}){
  return <div className="ap-tutor-text">
    <div className="ap-tutor-title"><h3>採点・添削の提案</h3><span className={'badge '+value.grade}>{grades[value.grade]}</span></div>
    <p>{value.reason}</p>
    <strong>修正例</strong><p className="ap-example">{value.correction}</p>
    <strong>次回のポイント</strong><p>{value.tip}</p>
  </div>
}

export function useAssessment({q,session:s,update,data}:Context & {session:Session}){
  const rows=s.current.items
  const item=rows[s.activePart]
  const enabled=data.settings.aiEnabled!==false
  const task=useTutor<Result>(enabled,{qid:q.id,items:rows.map(({index,value})=>({index,value}))},result=>{
    const items=rows.map(row=>{
      const entry=result.items.find(x=>x.index===row.index)
      if(!entry)throw Error()
      const {grade,reason,correction,tip}=entry
      return {...row,grade:row.grade??grade,assessment:{grade,reason,correction,tip}}
    })
    update({session:{...s,current:{...s.current,items}}})
  })
  if(q.custom||!q.pdf)return null
  const assessment=item.assessment
  if(!enabled&&!assessment)return null
  return <section className="ap-tutor">
    {assessment?<><AssessmentText value={assessment}/>
      {item.grade!==assessment.grade&&<button className="btn subtle" onClick={()=>{
        const items=rows.map(r=>r===item?{...r,grade:assessment.grade}:r)
        update({session:{...s,current:{...s.current,items}}})
      }}>提案の判定を使う</button>}
      <p>参考判定です。下のボタンで変更できます。</p>
    </>:<>
      {rows.some(r=>r.value.trim())?
        <Action task={task} preview="AIに添削してもらう" label="この大問をAIで採点" details="この大問の問題画像・解答例と今回の答案をOpenAIに送ります。未採点の欄に判定を入れます。"/>:
        <p>解答がすべて空欄のため、AIには送信しません。</p>}
    </>}
  </section>
}

function ExplanationReader({q,url,close}:{q:Question;url:string;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{dialog.current?.showModal()},[])
  return <dialog className="ap-reader" ref={dialog} onClose={close} aria-label="詳しい解説">
    <div className="ap-reader-tools">
      <div><strong>{q.term}　問{q.number}</strong><small>ぱすてくの解説</small></div>
      <a href={url} target="_blank" rel="noreferrer">別タブで開く <ArrowUpRight size={15}/></a>
      <button aria-label="解説を閉じる" autoFocus onClick={()=>dialog.current?.close()}><X size={20}/></button>
    </div>
    <iframe title="ぱすてくの問題別解説" src={url} referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin"/>
  </dialog>
}

export function ChoiceHelp({q,data,update,practice=false}:Context & {practice?:boolean}){
  const [open,show]=useState(false)
  const cached=data.explanations?.[q.id]
  const enabled=data.settings.aiEnabled!==false
  const task=useTutor<Explanation>(enabled,{qid:q.id},result=>{
    update({explanations:{...data.explanations,[q.id]:result}})
  })
  if(q.custom||!q.crop)return null
  const links=explanationLinks(q.id)
  if(!links.length&&!cached&&!enabled)return null
  return <div className="ap-tutor">
    {links.length>0&&<div className="ap-references">
      <button className="btn primary" title="外部サイト「ぱすてく」をここで開きます" onClick={()=>show(true)}><BookOpen size={17}/>詳しい解説を読む</button>
      {!practice&&<><small>外部サイト「ぱすてく」をここで開きます。</small>
      <a href={links[0].url} target="_blank" rel="noopener noreferrer">
        {links[0].label}<ArrowUpRight size={16}/>
      </a></>}
      {open&&<ExplanationReader q={q} url={links[1].url} close={()=>show(false)}/>}
    </div>}
    {cached?<div className="ap-tutor-text">
      <h3>AI解説 <small>保存済み</small></h3>
      <p>{cached.reason}</p><strong>選択肢の比較</strong><p>{cached.options}</p>
      <strong>類題のポイント</strong><p className="ap-example">{cached.tip}</p>
      <small>AIによる参考解説です。公式資料もご確認ください。</small>
    </div>:enabled&&(practice||!q.parts[0].explanation)&&<Action task={task} preview={practice?'AIに質問する':undefined} label="AI解説を作成して保存" details="この問題の画像と正答をOpenAIに送ります。"/>}
  </div>
}
