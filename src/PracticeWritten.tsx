import {useContext,useEffect,useLayoutEffect,useRef,useState} from 'react'
import {Check,ChevronDown,ChevronUp,ClipboardPaste,Copy,Flag,Scissors,Search,Settings,SquarePen,X} from 'lucide-react'
import {control,toggle,type Control,type TextField} from './cbt/fields'
import {charCount} from './keywords'
import {practiceText} from './practice-input'
import {EditorContext} from './cbt/Editor'
import type {PracticeState,Question,ResponseItem,Session} from './types'
import {PracticeMenu} from './PracticePanels'
import './practice-written.css'

type Props={
  q:Question;session:Session
  changeItem:(item:ResponseItem,patch:Partial<ResponseItem>)=>void
  patchPractice:(patch:Partial<PracticeState>)=>void
  select:(pos:number)=>void;notify:(message:string)=>void
  status:boolean;closeStatus:()=>void
}
const filled=(r:ResponseItem)=>!!r.value.trim()

function TextAnswer({field,value,label,id,strict,change,focus,clip,notify}:{
  field:TextField;value:string;label:string;id:string;strict:boolean
  change:(value:string)=>void;focus:()=>void;clip:{current:string};notify:(message:string)=>void
}){
  const box=useRef<HTMLTextAreaElement>(null)
  const ime=useRef(false)
  const pending=useRef<number|undefined>(undefined)
  const [composition,setComposition]=useState<string>()
  const [revision,refresh]=useState(0)
  const [search,setSearch]=useState(false)
  const [query,setQuery]=useState('')
  const [match,setMatch]=useState(0)
  const hits:number[]=[]
  if(search&&query)for(let n=value.indexOf(query);n!==-1;n=value.indexOf(query,n+query.length))hits.push(n)
  const shown=composition??value
  useLayoutEffect(()=>{
    if(pending.current!==undefined&&box.current){
      box.current.setSelectionRange(pending.current,pending.current)
      pending.current=undefined
    }
  },[value,revision])
  useLayoutEffect(()=>{
    if(!search||!query||!box.current)return
    const first=value.indexOf(query)
    if(first>=0)box.current.setSelectionRange(first,first+query.length)
  },[search,query])
  function commit(next:string,caret:number){
    const result=practiceText(value,next,field,strict,caret)
    if(result.invalid)notify(result.invalid==='line'?'1行で入力してください。':
      field.accept==='integer'?'数字を入力してください。':'英数字を入力してください。')
    if(result.clipped)notify('字数上限を超えた分は入力されませんでした。')
    if(result.value!==next){
      pending.current=Math.max(0,caret-(next.length-result.value.length))
      refresh(n=>n+1)
    }
    if(result.value!==value)change(result.value)
  }
  function replace(insert:string){
    const el=box.current
    if(!el)return
    const start=el.selectionStart,end=el.selectionEnd
    const next=value.slice(0,start)+insert+value.slice(end)
    el.focus()
    commit(next,start+insert.length)
    pending.current??=start+insert.length
    refresh(n=>n+1)
  }
  function copy(cut:boolean){
    const el=box.current
    if(!el||el.selectionStart===el.selectionEnd)return
    clip.current=value.slice(el.selectionStart,el.selectionEnd)
    refresh(n=>n+1)
    if(cut)replace('')
  }
  function step(delta:number){
    if(!hits.length)return
    const pos=(match+delta+hits.length)%hits.length
    setMatch(pos)
    box.current?.focus()
    box.current?.setSelectionRange(hits[pos],hits[pos]+query.length)
  }
  const count=charCount(shown),over=!!field.limit&&count>field.limit
  return <div className={'pw-text'+(over?' over':'')+(field.type==='line'?' line':'')}>
    {field.type==='paragraph'&&<div className="pw-toolbar" onMouseDown={e=>e.preventDefault()}>
      <button type="button" aria-expanded={search} onClick={()=>setSearch(!search)}><Search size={14}/>検索</button>
      <button type="button" onClick={()=>copy(true)}><Scissors size={14}/>カット</button>
      <button type="button" onClick={()=>copy(false)}><Copy size={14}/>コピー</button>
      <button type="button" onClick={()=>{if(clip.current)replace(clip.current)}}><ClipboardPaste size={14}/>ペースト</button>
    </div>}
    {search&&<div className="pw-search">
      <input aria-label="解答内の検索語" value={query} onChange={e=>{setQuery(e.target.value);setMatch(0)}}/>
      <span>{hits.length?Math.min(match+1,hits.length):0} / {hits.length}</span>
      <button type="button" aria-label="前の一致" onClick={()=>step(-1)}><ChevronUp size={15}/></button>
      <button type="button" aria-label="次の一致" onClick={()=>step(1)}><ChevronDown size={15}/></button>
      <button type="button" aria-label="検索を閉じる" onClick={()=>setSearch(false)}><X size={15}/></button>
    </div>}
    <textarea id={id} ref={box} aria-label={label} aria-invalid={over||undefined} rows={field.type==='line'?1:5}
      inputMode={field.accept==='integer'?'numeric':'text'} placeholder="解答を入力" value={shown}
      onFocus={focus}
      onCompositionStart={()=>{ime.current=true;setComposition(value)}}
      onCompositionEnd={e=>{ime.current=false;setComposition(undefined);commit(e.currentTarget.value,e.currentTarget.selectionStart)}}
      onChange={e=>{
        if(ime.current||(e.nativeEvent as InputEvent).isComposing){setComposition(e.target.value);return}
        commit(e.target.value,e.target.selectionStart)
      }}
      onKeyDown={e=>{if(field.type==='line'&&e.key==='Enter'&&!ime.current&&!e.nativeEvent.isComposing&&e.keyCode!==229)e.preventDefault()}}/>
    <div className={'pw-count'+(over?' over':'')+(field.limit?'':' unlimited')}>
      {over&&<strong>{count-(field.limit??0)}字超過</strong>}
      <span>{count}{field.limit?' / '+field.limit:''} 字</span>
    </div>
  </div>
}

function PartAnswer({q,item,pos,strict,flag,focus,mark,change,clip,notify}:{
  q:Question;item:ResponseItem;pos:number;strict:boolean;flag:boolean
  focus:()=>void;mark:()=>void;change:(patch:Partial<ResponseItem>)=>void
  clip:{current:string};notify:(message:string)=>void
}){
  // Preserve the input type chosen for older free text even after it is edited.
  const [field]=useState<Control>(()=>{
    const part=q.parts[item.index]
    if(q.custom||q.sample||/[\r\n]/.test(item.value))return {type:'paragraph',limit:part.limit}
    const mapped=control(q,item.index,item.value)
    if('accept' in mapped&&mapped.accept&&item.value&&
      (mapped.accept==='integer'?!/^\d+$/.test(item.value):!/^[0-9a-zA-Z]+$/.test(item.value)))
      return {type:'paragraph',limit:part.limit}
    return mapped
  })
  const [memo,showMemo]=useState(false)
  const label=q.parts[item.index].label
  return <section className="pw-part" id={'pw-part-'+pos}>
    <div className="pw-part-head">
      <h3>{label}</h3>
      {'accept' in field&&field.accept&&<span className="pw-limit">{field.accept==='integer'?'数字':'英数字'}</span>}
      <span className="pw-fill"/>
      <button className={'ex-icon'+(item.memo?' has-memo':'')} title={item.memo?'下書きメモ（記入済み）':'下書きメモ'}
        aria-expanded={memo} aria-label={label+'の下書きメモ'+(item.memo?'（記入済み）':'')} onClick={()=>showMemo(!memo)}>
        <SquarePen size={19}/>
      </button>
      <label className="pw-flag" title="後で見直す">
        <input type="checkbox" checked={flag} aria-label={label+'を後で見直す'} onChange={mark}/>
        <Flag size={19} fill={flag?'currentColor':'none'}/>
      </label>
    </div>
    {q.parts[item.index].prompt&&<p className="ex-prompt">{q.parts[item.index].prompt}</p>}
    {'options' in field?<div className="pw-options" onFocus={focus}>
      {field.type==='buttons'?field.options.map(v=><button type="button" key={v} aria-pressed={item.value===v}
        onClick={()=>change({value:item.value===v?'':v})}>{v}</button>):
        field.type==='multi'?field.options.map(v=><label key={v}><input type="checkbox" checked={item.value.split('，').includes(v)}
          onChange={()=>change({value:toggle(field.options,item.value,v)})}/>{v}</label>):
        <select aria-label={label+'の解答'} value={item.value} onChange={e=>change({value:e.target.value})}>
          <option value=""/> {field.options.map(v=><option key={v} value={v}>{v}</option>)}
        </select>}
    </div>:<TextAnswer field={field} value={item.value} label={label+'の解答'} id={'response-'+pos} strict={strict}
      change={value=>change({value})} focus={focus} clip={clip} notify={notify}/>}
    {memo&&<textarea className="pw-draft" aria-label={label+' の下書きメモ'} rows={2} autoFocus
      value={item.memo} onChange={e=>change({memo:e.target.value})} placeholder="考え方や迷った点を記入"/>}
  </section>
}

export default function PracticeWritten({q,session,changeItem,patchPractice,select,notify,status,closeStatus}:Props){
  const items=session.current.items
  const flags=session.practice?.flags??[]
  const strict=!!session.practice?.strict
  const {clip}=useContext(EditorContext)
  const count=items.filter(filled).length
  const root=useRef<HTMLDivElement>(null)
  const target=useRef<number|undefined>(undefined)
  function focusPart(pos:number,focus:boolean){
    const part=root.current?.querySelector<HTMLElement>('#pw-part-'+pos)
    const scroller=root.current?.querySelector<HTMLElement>('.pw-items')
    if(!part||!scroller)return
    const bounds=part.getBoundingClientRect(),viewport=scroller.getBoundingClientRect()
    if(bounds.top<viewport.top||bounds.bottom>viewport.bottom)
      scroller.scrollTop+=bounds.top-viewport.top-10
    if(focus)part.querySelector<HTMLElement>('.pw-text textarea, select, .pw-options button, .pw-options input')?.focus({preventScroll:true})
  }
  useEffect(()=>{focusPart(session.activePart,false)},[])
  useEffect(()=>{
    if(status||target.current===undefined)return
    const pos=target.current
    target.current=undefined
    focusPart(pos,true)
  },[status,session.activePart])
  function go(pos:number){
    target.current=pos
    select(pos)
    closeStatus()
    // Closing an already selected part does not change activePart.
  }
  function toggleStrict(on:boolean){
    const over=items.findIndex(i=>{const limit=q.parts[i.index].limit;return !!limit&&charCount(i.value)>limit})
    if(on&&over>=0){
      notify('字数を超えている解答を短くしてから、上限を適用してください。')
      select(over)
      focusPart(over,true)
      return
    }
    patchPractice({strict:on})
  }
  return <div className="pw-root" ref={root}>
    <div className="ex-sheet-head pw-head">
      <h2>解答欄</h2><span>{count} / {items.length} 入力済み</span>
      <PracticeMenu label="解答欄の設定" icon={<Settings size={21}/>}>
        <label>字数制限
          <select aria-label="字数制限" value={strict?'strict':'warn'} onChange={e=>toggleStrict(e.target.value==='strict')}>
            <option value="warn">警告のみ</option><option value="strict">上限を適用</option>
          </select>
        </label>
      </PracticeMenu>
      <progress value={count} max={items.length} aria-label="入力済みの欄数"/>
    </div>
    <div className="ex-items pw-items" hidden={status}>
      {session.review&&<div className="ex-band">前回の解答と注釈は、提出後に表示します。</div>}
      {items.map((item,pos)=><PartAnswer key={item.index} q={q} item={item} pos={pos} strict={strict}
        flag={flags.includes(item.index)}
        focus={()=>{if(session.activePart!==pos)select(pos)}}
        mark={()=>patchPractice({flags:flags.includes(item.index)?flags.filter(i=>i!==item.index):[...flags,item.index]})}
        change={patch=>changeItem(item,patch)} clip={clip} notify={notify}/>)}
    </div>
    {status&&<section className="pw-status" aria-label="解答状況一覧" onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();closeStatus()}}}>
      <div className="pw-status-head"><h2>解答状況</h2><button type="button" className="btn" onClick={closeStatus}>閉じる</button></div>
      <div className="pw-tiles">
        {items.map((item,pos)=><button type="button" key={item.index} autoFocus={pos===session.activePart}
          className={'pw-tile'+(filled(item)?' answered':'')+(flags.includes(item.index)?' flagged':'')}
          aria-current={session.activePart===pos?'step':undefined}
          aria-label={q.parts[item.index].label+' '+(filled(item)?'解答済み':'未解答')+
            (flags.includes(item.index)?' 後で見直す':'')+(session.activePart===pos?' 解答中':'')}
          onClick={()=>go(pos)}>{q.parts[item.index].label}
          <small>{filled(item)?'解答済み':'未解答'}{flags.includes(item.index)?'・後で見直す':''}{session.activePart===pos?'・解答中':''}</small>
          {flags.includes(item.index)&&<Check size={14}/>}</button>)}
      </div>
      <div className="pw-legend"><span>未解答</span><span className="answered">解答済み</span>
        <span className="flagged">後で見直す</span><span className="current">解答中</span></div>
    </section>}
  </div>
}
