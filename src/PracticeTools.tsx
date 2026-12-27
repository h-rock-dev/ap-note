import {useContext,useRef,useState,type ReactNode} from 'react'
import type {PracticeState,Question,Session} from './types'
import {memoLimit,rewrite,type PaperSide} from './cbt/scratch'
import Editor from './cbt/Editor'
import Floating from './cbt/Floating'
import PracticePaper from './PracticePaper'
import {PdfMode} from './PdfMode'

type PaperProps={
  q:Question
  zoom:number
  state?:PracticeState
  patch:(patch:Partial<PracticeState>)=>void
}
export function Paper({q,zoom,state,patch,side='main'}:PaperProps&{side?:PaperSide}){
  const mode=useContext(PdfMode)
  return <PracticePaper q={q} zoom={zoom} continuous={mode.continuous} setContinuous={mode.change}
    side={side} view={state?.views?.[side]} ink={state?.ink?.[side]??[]}
    onView={view=>patch({views:{[side]:view}})} onInk={strokes=>patch({ink:{[side]:strokes}})}/>
}

export function ExtraPaper({close,...props}:PaperProps&{close:()=>void}){
  const [size,resize]=useState({large:false})
  return <Floating name="問題（別画面）" kind={'paper-window'+(size.large?' large':'')} close={close} resizable
    resizeKey={size} bar={<><strong>問題（別画面）</strong>
      <div className="cb-changes"><button aria-pressed={size.large} onClick={()=>resize({large:true})}>大</button>
      <button aria-pressed={!size.large} onClick={()=>resize({large:false})}>標準</button></div></>}>
    <Paper {...props} side="extra"/>
  </Floating>
}

export function Split({children,...props}:PaperProps&{children:ReactNode}){
  const initial=props.q.mode==='choice'?68:65
  const ratio=props.state?.ratio??initial
  const [drag,setDrag]=useState<number>()
  function bounded(v:number){return Math.max(30,Math.min(80,Math.round(v)))}
  return <div className="pr-split">
    <section aria-label="問題文" className="pr-paper" style={{width:(drag??ratio)+'%'}}>
      <Paper {...props}/>
    </section>
    <div className="pr-divider" role="separator" tabIndex={0} aria-label="問題冊子の幅"
      aria-orientation="vertical" aria-valuemin={30} aria-valuemax={80} aria-valuenow={drag??ratio}
      onDoubleClick={()=>props.patch({ratio:initial})}
      onKeyDown={e=>{
        if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return
        e.preventDefault()
        props.patch({ratio:bounded(ratio+(e.key==='ArrowLeft'?-2:2))})
      }}
      onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={e=>{
        if(!e.currentTarget.hasPointerCapture(e.pointerId))return
        const b=e.currentTarget.parentElement!.getBoundingClientRect()
        setDrag(bounded((e.clientX-b.left)*100/b.width))
      }}
      onLostPointerCapture={()=>{if(drag!==undefined)props.patch({ratio:drag});setDrag(undefined)}}/>
    <section aria-label="解答欄" className="pr-side">{children}</section>
  </div>
}

export function Scratch({q,session:s,patch,append,close,notify}:{
  q:Question;session:Session;patch:PaperProps['patch'];append:(pos:number,text:string)=>void;close:()=>void
  notify:(message:string)=>void
}){
  const memo=s.practice?.memo??{text:'',marks:[]}
  const [target,setTarget]=useState(s.activePart)
  const ref=useRef<HTMLDivElement>(null)
  function copy(){
    const box=ref.current?.querySelector('textarea')
    const text=box&&box.selectionEnd>box.selectionStart?memo.text.slice(box.selectionStart,box.selectionEnd):memo.text
    if(text.trim())append(target,text)
  }
  return <Floating name="メモ" kind="memo" resizable transparent close={close}
    bar={<strong>一時メモ</strong>} footer={<>
      <small>次の問題に進むと消えます。残す部分を選択できます。</small>
      {s.current.items.length>1&&<select aria-label="追記先の設問" value={target} onChange={e=>setTarget(Number(e.target.value))}>
        {s.current.items.map((r,pos)=><option key={r.index} value={pos}>{q.parts[r.index].label}</option>)}
      </select>}
      <button className="pr-button" disabled={!memo.text.trim()} onMouseDown={e=>e.preventDefault()} onClick={copy}>
        {s.stage==='answer'?'下書きメモに追記':'メモに追記'}
      </button>
    </>}>
    <div className="pr-scratch" ref={ref}>
      <Editor label="メモ本文" field={{type:'paragraph',limit:memoLimit}} value={memo.text} marks={memo.marks}
        onEmptyPaste={()=>notify('「コピー」または「カット」で文章を選んでから貼り付けてください。')}
        mark={marks=>patch({memo:{...memo,marks}})} change={text=>patch({memo:rewrite(memo,text)})}/>
    </div>
  </Floating>
}
