import {useEffect,useId,useRef,useState,type ReactNode} from 'react'
import {grades,type Attempt,type Part} from './types'

export function PracticeMenu({label,icon,children}:{label:string;icon:ReactNode;children:ReactNode}){
  const [open,setOpen]=useState(false)
  const root=useRef<HTMLDivElement>(null)
  const trigger=useRef<HTMLButtonElement>(null)
  const id=useId()
  useEffect(()=>{
    if(!open)return
    function outside(e:Event){
      if(!root.current?.contains(e.target as Node))setOpen(false)
    }
    document.addEventListener('pointerdown',outside)
    document.addEventListener('focusin',outside)
    return ()=>{
      document.removeEventListener('pointerdown',outside)
      document.removeEventListener('focusin',outside)
    }
  },[open])
  return <div className="pr-pop" ref={root} onKeyDown={e=>{
    if(open&&e.key==='Escape'){e.stopPropagation();setOpen(false);trigger.current?.focus()}
  }}>
    <button ref={trigger} className="ex-icon" aria-label={label} title={label} aria-expanded={open}
      aria-controls={id} onClick={()=>setOpen(!open)}>{icon}</button>
    <div className="pr-pop-body" id={id} hidden={!open}>{children}</div>
  </div>
}

type TabsProps={labels:string[];active:number;select:(i:number)=>void;children:ReactNode[]}

// Keep drafts and any in-flight explanation request mounted across tab changes.
export function PracticeTabs({labels,active,select,children}:TabsProps){
  const id=useId()
  return <>
    <div className="pr-tabs" role="tablist" aria-label="答え合わせ">
      {labels.map((label,i)=><button key={label} role="tab" id={id+'-tab'+i} aria-controls={id+'-panel'+i}
        aria-selected={i===active} tabIndex={i===active?0:-1} onClick={()=>select(i)}
        onKeyDown={e=>{
          const n=labels.length
          const next=({ArrowRight:(i+1)%n,ArrowLeft:(i+n-1)%n,Home:0,End:n-1} as Record<string,number>)[e.key]
          if(next===undefined)return
          e.preventDefault()
          select(next)
          document.getElementById(id+'-tab'+next)?.focus()
        }}>{label}</button>)}
    </div>
    {children.map((child,i)=><div key={labels[i]} role="tabpanel" id={id+'-panel'+i}
      aria-labelledby={id+'-tab'+i} hidden={i!==active} tabIndex={0}>{child}</div>)}
  </>
}

export function AnswerHistory({attempts,current,index,part}:{attempts:Attempt[];current:Attempt;index:number;part:Part}){
  const rows=attempts.flatMap(a=>{
    if(a.id===current.id||a.qid!==current.qid)return []
    const item=a.items.find(r=>r.index===index)
    return item?[{a,item}]:[]
  })
  if(!rows.length)return <section><p>この設問の過去の解答はありません。</p></section>
  return <>{rows.map(({a,item},i)=><section key={a.id} className="ex-prev">
    <div className="ex-row">
      <h3>{i===0?'前回の解答':(i+1)+'回前の解答'}</h3>
      <small>{new Date(a.time).toLocaleDateString('ja-JP')}</small>
      {item.grade&&<span className={'badge '+item.grade}>{grades[item.grade]}</span>}
    </div>
    <p>{item.value||'未解答'}</p>
    {item.annotations.map((n,j)=><div key={j}><blockquote>「{(n.side==='answer'?item.value:part.answer).slice(n.start,n.end)}」</blockquote><p>{n.text}</p></div>)}
    {item.memo&&<p>メモ　{item.memo}</p>}{item.next&&<p>次回　{item.next}</p>}
    {item.tags.length>0&&<p>{item.tags.join(' ・ ')}</p>}
  </section>)}</>
}
