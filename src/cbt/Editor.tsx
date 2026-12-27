import {createContext,useContext,useLayoutEffect,useMemo,useRef,useState,type RefObject} from 'react'
import {ChevronDown,ChevronUp,ClipboardPaste,Copy,Scissors,Search,X} from 'lucide-react'
import {charCount,truncate} from '../keywords'
import {normalize,type TextField} from './fields'
import {colors,kanaKey,matches,paint,type Color,type Range} from './scratch'
import './editor.css'

export const EditorContext=createContext<{kana:boolean;clip:RefObject<string>}>({kana:false,clip:{current:''}})
export type InputProps={
  field:TextField;value:string;label:string;change:(value:string)=>void
  marks?:Range[];mark?:(marks:Range[])=>void
  onEmptyPaste?:()=>void
}

function Decorated({value,marks,hits,length,active}:{
  value:string;marks:Range[];hits:number[];length:number;active:number
}){
  const edges=new Set([0,value.length])
  for(const {start,end} of marks){edges.add(start);edges.add(end)}
  for(const start of hits){edges.add(start);edges.add(start+length)}
  const ordered=[...edges].sort((a,b)=>a-b)
  let m=0,h=0
  return <>{ordered.slice(1).map((end,i)=>{
    const start=ordered[i]
    while(m<marks.length&&marks[m].end<=start)m++
    while(h<hits.length&&hits[h]+length<=start)h++
    const color=marks[m]?.start<=start?marks[m].color:undefined
    const text=value.slice(start,end)
    if(hits[h]<=start)return <mark key={start} className={h===active?'found':''}>{text}</mark>
    return color?<span key={start} style={{background:colors[color]+'66'}}>{text}</span>:text
  })}{'\n'}</>
}

const empty:Range[]=[]
export default function Editor({field,value,label,change,marks=empty,mark,onEmptyPaste}:InputProps){
  const {kana,clip}=useContext(EditorContext)
  const ime=useRef(false)
  const [draft,compose]=useState<string>()
  const shown=draft??value
  const ref=useRef<HTMLTextAreaElement>(null)
  const mirror=useRef<HTMLDivElement>(null)
  const [search,open]=useState(false)
  const [query,find]=useState('')
  const [match,move]=useState(0)
  const hits=useMemo(()=>matches(shown,search?query:''),[shown,search,query])
  const active=Math.min(match,hits.length-1)
  function sync(){
    if(!mirror.current||!ref.current)return
    mirror.current.style.width=ref.current.clientWidth+'px'
    mirror.current.scrollTop=ref.current.scrollTop
    mirror.current.parentElement!.style.backgroundPositionY=-ref.current.scrollTop+'px'
  }
  useLayoutEffect(()=>{
    if(!ref.current)return
    const observer=new ResizeObserver(sync)
    observer.observe(ref.current)
    sync()
    return ()=>observer.disconnect()
  },[])
  useLayoutEffect(()=>{
    const hit=mirror.current?.querySelector<HTMLElement>('.found')
    const box=ref.current
    if(!hit||!box)return
    box.scrollTop=Math.max(0,hit.offsetTop-box.clientHeight/2)
    sync()
  },[active,query,search])
  function input(text:string){
    if(ime.current){compose(text);return}
    const next=normalize(text,field)
    if(next!==value)change(next)
  }
  function replace(box:HTMLInputElement|HTMLTextAreaElement,insert:string){
    const start=box.selectionStart??0,end=box.selectionEnd??start
    const before=value.slice(0,start),after=value.slice(end)
    if(field.limit)insert=truncate(insert,Math.max(0,field.limit-charCount(before+after)))
    const prefix=(before+insert).normalize('NFC')
    input(prefix+after)
    box.focus()
    queueMicrotask(()=>box.setSelectionRange(prefix.length,prefix.length))
  }
  function copy(cut:boolean){
    const box=ref.current!
    if(box.selectionStart===box.selectionEnd)return
    clip.current=value.slice(box.selectionStart,box.selectionEnd)
    if(cut)replace(box,'')
  }
  function highlight(color?:Color){
    const box=ref.current!
    mark?.(paint(marks,box.selectionStart,box.selectionEnd,color))
    box.focus()
  }
  function step(delta:number){
    if(hits.length)move((active+delta+hits.length)%hits.length)
  }
  const events={
    onKeyDown:(e:React.KeyboardEvent<HTMLInputElement|HTMLTextAreaElement>)=>{
      if(!kana||field.accept||ime.current||e.nativeEvent.isComposing||e.nativeEvent.keyCode===229||e.altKey||e.ctrlKey||e.metaKey)return
      const ch=kanaKey(e.code,e.shiftKey)
      if(!ch)return
      e.preventDefault()
      replace(e.currentTarget,ch)
    },
    onCompositionStart:()=>{ime.current=true},
    onCompositionEnd:(e:React.CompositionEvent<HTMLInputElement|HTMLTextAreaElement>)=>{
      ime.current=false
      compose(undefined)
      input(e.currentTarget.value)
    },
    onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>input(e.currentTarget.value)
  }
  if(field.type==='line')return <input {...events} type="text" spellCheck={false} autoComplete="off"
    aria-label={label} value={shown} inputMode={field.accept==='integer'?'numeric':'text'}/>
  return <div className="cb-editor">
    <div className="cb-editbar" onMouseDown={e=>e.preventDefault()}>
      <button onClick={()=>open(!search)} aria-expanded={search}><Search/>検索</button>
      {mark&&<div className="cb-swatches">{(['red','blue','yellow',undefined] as const).map((color,i)=>
        <button key={i} aria-label={['赤','青','黄','白（解除）'][i]+'のマーカー'}
          style={{backgroundColor:color?colors[color]:'white'}} onClick={()=>highlight(color)}/>)}</div>}
      <button onClick={()=>copy(true)}><Scissors/>カット</button>
      <button onClick={()=>copy(false)}><Copy/>コピー</button>
      <button onClick={()=>!clip.current&&onEmptyPaste?onEmptyPaste():replace(ref.current!,clip.current)}><ClipboardPaste/>ペースト</button>
    </div>
    {search&&<div className="cb-find">
      <label><Search size={14}/><input autoFocus value={query} aria-label="検索語" onChange={e=>{find(e.target.value);move(0)}}
        onKeyDown={e=>{
          if(e.nativeEvent.isComposing)return
          if(e.key==='Enter')step(e.shiftKey?-1:1)
          if(e.key==='Escape')open(false)
        }}/><span role="status">{active+1} / {hits.length}</span></label>
      <button aria-label="前の一致" onClick={()=>step(-1)}><ChevronUp/></button>
      <button aria-label="次の一致" onClick={()=>step(1)}><ChevronDown/></button>
      <button aria-label="検索を閉じる" onClick={()=>open(false)}><X/></button>
    </div>}
    <div className="cb-lines">
      <div ref={mirror} className="cb-mirror" aria-hidden="true">
        <Decorated marks={marks} value={shown} hits={hits} active={active} length={query.length}/>
      </div>
      <textarea {...events} ref={ref} aria-label={label} spellCheck={false} value={shown} onScroll={sync}/>
    </div>
    <div className="cb-count">{charCount(shown).toLocaleString('ja-JP')} / {field.limit?.toLocaleString('ja-JP')} 文字</div>
  </div>
}
