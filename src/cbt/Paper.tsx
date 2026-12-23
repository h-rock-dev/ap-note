import {memo,useCallback,useLayoutEffect,useRef,useState} from 'react'
import {PageCanvas,useBooklet} from '../Booklet'
import type {Question} from '../types'
import type {Action,CbtRun} from './model'
import type {Color,PaperSide,Stroke} from './scratch'
import {tutorialPage} from './tutorial'
import {InkContext,Marker,MarkerTools} from './Marker'
import Floating from './Floating'

const TutorialPages=memo(function TutorialPages({q,zoom}:Area){
  const pane=useRef<HTMLDivElement>(null)
  const [width,resize]=useState(0)
  const page=tutorialPage(q.id)
  const paperWidth=Math.max(240,Math.round(width*zoom/100))
  const ratio=1/Math.SQRT2
  useLayoutEffect(()=>{
    const node=pane.current!
    const ob=new ResizeObserver(()=>resize(node.clientWidth))
    ob.observe(node)
    return ()=>ob.disconnect()
  },[])
  useLayoutEffect(()=>{
    const node=pane.current!
    node.scrollTop=0
    node.scrollLeft=0
  },[q.id])
  if(!page)return null
  return <div className="cb-pages" ref={pane}>
    <div className="cb-page cb-tutorial-sheet" style={{width:paperWidth,minHeight:Math.round(paperWidth/ratio),fontSize:Math.max(11,paperWidth*0.022)+'px'}}>
      <article className="cb-tutorial-doc">
        {!page.sample&&<><h2>{page.heading}</h2>
        <p className="cb-tutorial-lead">{page.lead}</p></>}
        {page.sections.map(s=><section key={s.title}>
          <h3>{s.title}</h3>
          <ul>{s.body.map(line=><li key={line}>{line}</li>)}</ul>
        </section>)}
        {page.diagram&&<figure className="cb-tutorial-diagram">
          <figcaption>{page.diagram.title}</figcaption>
          <table><tbody>{page.diagram.rows.map((row,i)=><tr key={i}>
            {row.map((cell,j)=>i===0?<th key={j}>{cell}</th>:<td key={j}>{cell}</td>)}
          </tr>)}</tbody></table>
        </figure>}
        {page.sample&&<div className="cb-tutorial-sample">
          {page.sample.intro.map(line=><p key={line}>{line}</p>)}
          {page.sample.items.map(item=><div key={item.label} className="cb-tutorial-item">
            <strong>{item.label}</strong>
            <p>{item.text}</p>
            {item.options&&<div className="cb-tutorial-opts">{item.options.map(o=><span key={o}>{o}</span>)}</div>}
          </div>)}
        </div>}
      </article>
      {q.mode==='written'&&<Marker page={1} ratio={ratio}/>}
    </div>
  </div>
})

type Area={q:Question;zoom:number}
const Pages=memo(function Pages({q,zoom}:Area){
  const {doc,failed,reload}=useBooklet(q.pdf!)
  const pane=useRef<HTMLDivElement>(null)
  const [width,resize]=useState(0)
  const [visible,setVisible]=useState<number[]>([])
  const [ratios,setRatios]=useState<Record<number,number>>({})
  const measure=useCallback((n:number,ratio:number)=>{
    setRatios(prev=>prev[n]===ratio?prev:{...prev,[n]:ratio})
  },[])
  const first=q.page??1, last=q.endPage??first
  const pages=Array.from({length:last-first+1},(_,i)=>first+i)
  const crop=q.crop
  const paperWidth=Math.round(width*zoom/100)
  const positions=useRef(new Map<string,number>())
  useLayoutEffect(()=>{
    const node=pane.current!
    const ob=new ResizeObserver(()=>resize(node.clientWidth))
    ob.observe(node)
    return ()=>ob.disconnect()
  },[])
  useLayoutEffect(()=>{
    const node=pane.current!
    node.scrollTop=(positions.current.get(q.id)??0)*paperWidth
  },[q.id,paperWidth,doc])
  useLayoutEffect(()=>{
    if(!doc)return
    const node=pane.current!
    node.scrollLeft=0
    const seen=new Set<number>()
    const obs=new IntersectionObserver(entries=>{
      for(const entry of entries){
        const page=Number((entry.target as HTMLElement).dataset.page)
        if(entry.isIntersecting)seen.add(page)
        else seen.delete(page)
      }
      setVisible([...seen])
    },{root:node,rootMargin:'400px 0px'})
    for(const el of node.children)obs.observe(el)
    return ()=>obs.disconnect()
  },[q.id,doc])
  return <div className="cb-pages" ref={pane} onScroll={e=>{
    if(paperWidth)positions.current.set(q.id,e.currentTarget.scrollTop/paperWidth)
  }}>
    {failed?<div className="cb-loading" role="alert">問題冊子を読み込めません。<button className="cb-btn" onClick={reload}>再読み込み</button></div>:
    !doc?<div className="cb-loading" role="status">問題冊子を読み込んでいます…</div>:
    pages.map(n=>{
      const box:[number,number,number,number]=crop?[crop[0],n===first?crop[1]:0,crop[2],n===last?crop[3]:1]:[0,0,1,1]
      const ratio=(ratios[n]??1/Math.SQRT2)*(box[2]-box[0])/(box[3]-box[1])
      return <div key={q.id+'-'+n} className="cb-page" data-page={n} style={{width:paperWidth,aspectRatio:ratio}}>
        {(pages.length===1||visible.includes(n))&&<>
          <PageCanvas doc={doc} page={n} box={box} width={paperWidth} measure={measure}/>
          {q.mode==='written'&&<Marker page={n} ratio={ratio}/>}
        </>}
      </div>
    })}
  </div>
})

type PaperProps={q:Question;run:CbtRun;send:(action:Action)=>void;side?:PaperSide}
export default function Paper({q,run,send,side='main'}:PaperProps){
  const [zoom,scale]=useState(100)
  const [tool,pick]=useState<Color|'off'|'erase'>('off')
  const [size,change]=useState(1)
  const ink=q.mode==='written'?{strokes:run.ink?.[run.position]?.[side]??[],tool,size,
    save:(strokes:Stroke[])=>send({type:'ink',side,strokes})}:undefined
  return <div className={'cb-paper'+(ink?' has-pens':'')}>
    <div className="cb-tools">
      <label>拡大・縮小<input type="range" min={50} max={200} step={5} value={zoom}
        onChange={e=>scale(e.target.valueAsNumber)}/></label><span>{zoom} %</span>
      {ink&&<MarkerTools tool={tool} pick={pick} size={size} change={change} clear={()=>ink.save([])}/>}
    </div>
    <InkContext.Provider value={ink}>{q.pdf?<Pages key={q.pdf} q={q} zoom={zoom}/>:<TutorialPages q={q} zoom={zoom}/>}</InkContext.Provider>
  </div>
}

export function ExtraPaper({close,...props}:PaperProps&{close:()=>void}){
  const [size,resize]=useState({large:false})
  return <Floating name="問題（別画面）" kind={'paper-window'+(size.large?' large':'')} close={close} resizable
    resizeKey={size} bar={<><strong>問題（別画面）</strong>
      <div className="cb-changes"><button onClick={()=>resize({large:true})}>大</button>
      <button onClick={()=>resize({large:false})}>標準</button></div></>}
    footer={<button className="cb-btn cb-green" onClick={close}>閉じる</button>}>
    <Paper {...props} side="extra"/>
  </Floating>
}
