import {useEffect, useRef, useState} from 'react'
import {ArrowUpRight, BookOpen, X} from 'lucide-react'
import {type AppProps, type Question} from './types'
import {explanationLinks} from './explanationLinks'
import './tutor.css'

type Context=Pick<AppProps,'data'|'update'> & {q:Question}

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

export function ChoiceHelp({q}:Context){
  const [open,show]=useState(false)
  if(q.custom||!q.crop)return null
  const links=explanationLinks(q.id)
  if(!links.length)return null
  return <div className="ap-tutor">
    {links.length>0&&<div className="ap-references">
      <button className="btn primary" onClick={()=>show(true)}><BookOpen size={17}/>詳しい解説を読む</button>
      <small>外部サイト「ぱすてく」をここで開きます。</small>
      <a href={links[0].url} target="_blank" rel="noopener noreferrer">
        {links[0].label}<ArrowUpRight size={16}/>
      </a>
      {open&&<ExplanationReader q={q} url={links[1].url} close={()=>show(false)}/>}
    </div>}
  </div>
}
