import {memo,useCallback,useLayoutEffect,useRef,useState} from 'react'
import {ChevronLeft,ChevronRight,ExternalLink,Maximize,Minus,Plus,RotateCcw} from 'lucide-react'
import {PageCanvas,useBooklet} from './Booklet'
import {Marker,MarkerTools,InkContext} from './cbt/Marker'
import type {Color,Stroke,PaperSide} from './cbt/scratch'
import type {Question} from './types'
import './pdf.css'
import './practice-paper.css'

export type PaperView={page:number;offset:number;zoom:number}
type Props={
  q:Question
  zoom:number
  continuous:boolean
  setContinuous:(on:boolean)=>void
  side:PaperSide
  view?:PaperView
  onView:(view:PaperView)=>void
  ink:Stroke[]
  onInk:(strokes:Stroke[])=>void
}
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n))
const normalWidth=715
const kana=['ア','イ','ウ','エ']

// Each side has its own page, zoom, pointer tool and scroll position.
export default function PracticePaper(props:Props){
  return <Paper key={props.q.id+'-'+props.side} {...props}/>
}

function Paper(props:Props){
  const {q,view,zoom,continuous,setContinuous,ink,onInk}=props
  const [scale,scaleTo]=useState(()=>q.pdf?(view?.zoom??zoom):(zoom||100))
  const [fit,setFit]=useState(100)
  const current=scale||fit
  const [tool,pick]=useState<Color|'off'|'erase'>('off')
  const [size,resize]=useState(1)
  const [full,setFull]=useState(false)
  const marker=q.mode==='written'&&!!q.pdf
  const layer=marker?{strokes:ink,save:onInk,tool,size}:undefined
  return <div className="booklet practice-paper">
    <div className="pdf-tools practice-tools">
      <strong>問題冊子</strong>
      <div className="pdf-spacer"/>
      {!!q.pdf&&q.mode==='choice'&&!!q.crop&&
        <button className="pdf-full" onClick={()=>setFull(!full)}>{full?'問題のみ':'ページ全体'}</button>}
      {!!q.pdf&&(q.custom||(q.endPage??1)>(q.page??1))&&<div className="pdf-mode" role="group" aria-label="PDFの表示方法">
        {['ページ切り替え','連続スクロール'].map((name,i)=><button key={name} aria-pressed={continuous===(i===1)}
          onClick={()=>setContinuous(i===1)}>{name}</button>)}
      </div>}
      <div className="practice-zoom" role="group" aria-label="問題文の拡大・縮小">
        <button title="縮小" disabled={current<=50} onClick={()=>scaleTo(clamp(current-15,50,250))}><Minus/></button>
        <input type="range" aria-label="拡大・縮小" min={50} max={250} step={5} value={current}
          onChange={e=>scaleTo(e.target.valueAsNumber)}/>
        <button className="pdf-size" title="100%に戻す" onClick={()=>scaleTo(100)}>{current}%</button>
        <button title="拡大" disabled={current>=250} onClick={()=>scaleTo(clamp(current+15,50,250))}><Plus/></button>
        {q.pdf&&<button title="幅に合わせる" aria-pressed={!scale} onClick={()=>scaleTo(0)}><Maximize/></button>}
      </div>
    </div>
    {marker&&<div className="practice-marker-tools"><MarkerTools tool={tool} pick={pick} size={size} change={resize}
      clear={()=>onInk([])}/></div>}
    {q.pdf?<PdfPages q={q} scale={scale} setFit={setFit} continuous={continuous} full={full} view={view} onView={props.onView}
      layer={layer} extra={!!q.text||!!q.image?<TextQuestion q={q} scale={scale||100}/>:undefined}/>:
      <TextPages q={q} scale={scale}/>}
    {/* Keep the original PDF available for custom and official questions. */}
    {q.pdf&&<div className="practice-source">{q.custom?
      <a href={q.pdf} download="問題冊子.pdf"><ExternalLink/> 添付PDFを保存</a>:
      <button onClick={()=>window.open(q.pdf+'#page='+(q.page||1),'_blank','noopener,noreferrer')}><ExternalLink/> 原本PDFを開く</button>}
    </div>}
  </div>
}

function TextQuestion({q,scale}:{q:Question;scale:number}){
  return <article className="practice-text" style={{fontSize:scale/100*18}}>
    <h2>{q.title}</h2>
    {q.text&&<p>{q.text}</p>}
    {q.image&&<img src={q.image} alt="問題の添付画像"/>}
    {(!q.text&&!q.image||q.mode==='choice')&&q.parts.map((part,i)=><div key={i}>
      {(!q.text&&!q.image||part.prompt&&part.prompt!==q.text)&&<p><b>{part.label}</b>　{part.prompt}</p>}
      {part.choices&&<ul>{part.choices.map((choice,j)=><li key={j}>{kana[j]}　{choice}</li>)}</ul>}
    </div>)}
  </article>
}

function TextPages({q,scale}:{q:Question;scale:number}){
  return <div className="practice-text-pages"><TextQuestion q={q} scale={scale}/></div>
}

type Layer=Parameters<typeof InkContext.Provider>[0]['value']
type PdfProps={q:Question;scale:number;setFit:(percent:number)=>void;continuous:boolean;full:boolean;view?:PaperView;onView:(v:PaperView)=>void;layer:Layer;extra?:React.ReactNode}
const PdfPages=memo(function PdfPages({q,scale,setFit,continuous,full,view,onView,layer,extra}:PdfProps){
  const {doc,failed,reload}=useBooklet(q.pdf!)
  const pane=useRef<HTMLDivElement>(null)
  const anchor=useRef<PaperView>({page:view?.page??q.page??1,offset:view?.offset??0,zoom:scale})
  const notify=useRef(onView);notify.current=onView
  const lastSent=useRef('')
  const [page,turn]=useState(anchor.current.page)
  const [width,setWidth]=useState(0)
  const [ratios,setRatios]=useState<Record<number,number>>({})
  const [nearby,setNearby]=useState<Set<number>>(()=>new Set())
  const lastLayout=useRef<{mode:boolean;width:number;scale:number;full:boolean;top:number}|undefined>(undefined)
  const first=q.page||1
  const last=doc?Math.max(first,Math.min(doc.numPages,q.endPage||(q.page?first:doc.numPages))):first
  const crop=q.mode==='choice'&&!q.custom&&!full?q.crop:undefined
  const stacked=continuous&&!crop&&last>first
  const multiple=!crop&&last>first
  const current=clamp(page,first,last)
  const pages=stacked?Array.from({length:last-first+1},(_,i)=>first+i):[current]
  // As in the original viewer, 0 tracks the pane, 100% uses a fixed
  // reference width, and a cropped choice is relative to the pane.
  const available=Math.max(1,width-12)
  const reference=crop?available:normalWidth
  const paperWidth=scale?Math.round(reference*scale/100):available
  useLayoutEffect(()=>{if(width)setFit(Math.round(available/reference*100))},[available,reference,width,setFit])
  const measure=useCallback((n:number,ratio:number)=>{
    setRatios(prev=>prev[n]===ratio?prev:{...prev,[n]:ratio})
  },[])
  const emit=()=>{
    const v=anchor.current
    const key=JSON.stringify(v)
    if(key!==lastSent.current){lastSent.current=key;notify.current(v)}
  }
  useLayoutEffect(()=>{
    const node=pane.current
    if(!node)return
    const ob=new ResizeObserver(()=>setWidth(node.clientWidth))
    ob.observe(node);setWidth(node.clientWidth)
    return ()=>ob.disconnect()
  },[])
  useLayoutEffect(()=>{
    const node=pane.current
    if(!node||!stacked||!doc)return
    const observer=new IntersectionObserver(entries=>{
      setNearby(prev=>{
        const next=new Set(prev)
        for(const entry of entries){
          const n=Number((entry.target as HTMLElement).dataset.page)
          if(entry.isIntersecting)next.add(n)
          else next.delete(n)
        }
        return next
      })
    },{root:node,rootMargin:'450px 0px'})
    for(const el of node.children)observer.observe(el)
    return ()=>observer.disconnect()
  },[stacked,doc,first,last,width])
  useLayoutEffect(()=>{
    const node=pane.current
    if(!node||!doc||!width)return
    const a=anchor.current
    const n=clamp(a.page,first,last)
    if(a.page!==n){a.page=n;a.offset=0;turn(n)}
    const previous=lastLayout.current
    // A PDF measurement can arrive between a scroll and the scroll event.
    if(previous&&previous.mode===stacked&&previous.width===paperWidth&&previous.scale===scale&&previous.full===full&&
      node.scrollTop!==previous.top)return
    const sheet=node.querySelector<HTMLElement>('.sheet[data-page="'+n+'"]')
    if(!sheet)return
    node.scrollTop=sheet.offsetTop+a.offset*sheet.offsetHeight
    lastLayout.current={mode:stacked,width:paperWidth,scale,full,top:node.scrollTop}
  },[doc,width,stacked,paperWidth,scale,full,ratios,first,last,current])
  useLayoutEffect(()=>{
    if(anchor.current.zoom!==scale){anchor.current={...anchor.current,zoom:scale};emit()}
  },[scale])
  function scroll(){
    const node=pane.current
    // Repositioning the sheet while restoring or resizing it is not a
    // learner edit. In particular, opening a draft must not write it back.
    if(!node||!doc||node.scrollTop===lastLayout.current?.top)return
    const sheets=Array.from(node.querySelectorAll<HTMLElement>('.sheet'))
    if(!sheets.length)return
    const sheet=stacked?(sheets.find(s=>s.offsetTop+s.offsetHeight>node.scrollTop+1)??sheets.at(-1)!):sheets[0]
    const n=Number(sheet.dataset.page)
    const offset=clamp((node.scrollTop-sheet.offsetTop)/Math.max(1,sheet.offsetHeight),0,1)
    anchor.current={page:n,offset,zoom:scale}
    if(lastLayout.current)lastLayout.current.top=node.scrollTop
    turn(n);emit()
  }
  function changePage(n:number){
    const target=clamp(n,first,last)
    anchor.current={page:target,offset:0,zoom:scale}
    lastLayout.current=undefined
    turn(target)
    const node=pane.current
    const sheet=node?.querySelector<HTMLElement>('.sheet[data-page="'+target+'"]')
    if(node&&sheet){node.scrollTop=stacked?sheet.offsetTop:0}
    emit()
  }
  return <>
    {multiple&&<div className="practice-page-nav pdf-nav">
      <button title="前のページ" disabled={current<=first} onClick={()=>changePage(current-1)}><ChevronLeft/></button>
      <span className="pdf-position" title={'原本 '+current+' ページ'}>{current-first+1} / {last-first+1}</span>
      <button title="次のページ" disabled={current>=last} onClick={()=>changePage(current+1)}><ChevronRight/></button>
    </div>}
    {extra}
    <div ref={pane} className={'pdf-pages'+(stacked?' pdf-stacked':'')} onScroll={scroll}>
      {failed?<div className="pdf-msg" role="alert">問題冊子を読み込めませんでした。
        <button className="btn" onClick={reload}><RotateCcw/>再読み込み</button></div>:
      !doc?<div className="pdf-msg" role="status">問題冊子を読み込んでいます…</div>:
      width>0&&pages.map(n=>{
        const box:[number,number,number,number]=crop?
          [crop[0],n===first?crop[1]:0,crop[2],n===last?crop[3]:1]:[0,0,1,1]
        const ratio=(ratios[n]??1/Math.SQRT2)*(box[2]-box[0])/(box[3]-box[1])
        return <div className="sheet" data-page={n} key={n} style={{width:paperWidth,aspectRatio:ratio}}>
          {(!stacked||n===current||nearby.has(n))&&<>
            <PageCanvas doc={doc} page={n} box={box} width={paperWidth} measure={measure}/>
            <InkContext.Provider value={layer}>{layer&&<Marker page={n} ratio={ratio}/>}</InkContext.Provider>
          </>}
        </div>
      })}
    </div>
  </>
})
