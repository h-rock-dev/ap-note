import { memo, useState, useEffect, useRef, useContext, useLayoutEffect, useCallback } from 'react'
import {PageCanvas,useBooklet} from './Booklet'
import { ChevronLeft, ChevronRight, Minus, Plus, Maximize, ExternalLink, RotateCcw } from 'lucide-react'
import type { Question } from './types'
import { PdfMode, PdfModeButtons } from './PdfMode'
import './pdf.css'

type Props={q:Question;zoom:number}
// Index by the midpoint of the reading area. Use the first and last sheet
// at the two scroll limits, even when several short pages fit on screen.
function visibleIndex(pane:HTMLDivElement){
  const sheets=pane.children
  if(sheets.length<2||pane.scrollTop<=0)return 0
  if(pane.scrollTop+pane.clientHeight>=pane.scrollHeight-1)return sheets.length-1
  const y=pane.scrollTop+pane.clientHeight/2
  let lo=0,hi=sheets.length-1
  while(lo<hi){
    const mid=Math.ceil((lo+hi)/2)
    if((sheets[mid] as HTMLElement).offsetTop<=y)lo=mid
    else hi=mid-1
  }
  return lo
}

function sheetTop(node:HTMLDivElement,sheet:HTMLElement){
  return sheet.offsetTop-(node.firstElementChild as HTMLElement).offsetTop
}

// Answer keystrokes and timer ticks do not change the booklet.
const Viewer=memo(function Viewer({q,zoom}:Props){
  const src=q.pdf!
  const {doc,failed,reload}=useBooklet(src)
  const [width,setWidth]=useState(0)
  const [full,setFull]=useState(false)
  const [scale,magnify]=useState(zoom)
  const [page,turn]=useState(q.page||1)
  const pane=useRef<HTMLDivElement>(null)
  const {continuous}=useContext(PdfMode)
  const anchor=useRef({page:q.page||1,offset:0})
  const lastLayout=useRef({stacked:false,width:0,top:0})
  const [ratios,setRatios]=useState<Record<number,number>>({})
  const [nearby,setNearby]=useState<Set<number>>(()=>new Set())
  const measure=useCallback((n:number,ratio:number)=>{
    setRatios(prev=>prev[n]===ratio?prev:{...prev,[n]:ratio})
  },[])
  const crop=q.mode==='choice' && !q.custom && q.crop
  const compact=crop&&!full
  useEffect(()=>{
    const node=pane.current
    if(!node)return
    const ob=new ResizeObserver(([e])=>setWidth(Math.round(e.contentRect.width)))
    ob.observe(node)
    return ()=>ob.disconnect()
  },[])
  const first=q.page||1
  const last=doc?Math.min(doc.numPages,q.endPage||(q.page?first:doc.numPages)):first
  const multiple=!compact&&last>first
  const stacked=multiple&&continuous
  const available=Math.max(180,width-(compact?4:width>610?64:28))
  const paperWidth=scale===0?available:Math.round((compact?available:715)*scale/100)
  const pages=compact||stacked?Array.from({length:Math.max(1,last-first+1)},(_,i)=>first+i):[page]
  // Keep lightweight placeholders for distant pages instead of rendering
  // the entire booklet at the chosen zoom level.
  const hasWidth=width>0
  useEffect(()=>{
    const node=pane.current
    if(!node||!stacked||!hasWidth)return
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
    for(const sheet of node.children)observer.observe(sheet)
    return ()=>observer.disconnect()
  },[stacked,hasWidth,first,last])

  function trackPage(){
    const node=pane.current
    if(!node||!multiple)return
    const index=stacked?visibleIndex(node):0
    const sheet=node.children[index] as HTMLElement
    if(!sheet?.dataset.page)return
    const n=Number(sheet.dataset.page)
    // The top of the viewport can still show the preceding page when its
    // midpoint has crossed onto the next one. Preserve that negative offset.
    anchor.current={page:n,offset:(node.scrollTop-sheetTop(node,sheet))/sheet.offsetHeight}
    lastLayout.current.top=node.scrollTop
    if(page!==n)turn(n)
  }
  // Keep the same point on the paper when the view mode, zoom or pane width
  // changes. A scroll-driven page-number change must not trigger a jump.
  useLayoutEffect(()=>{
    const node=pane.current
    if(!node||!multiple)return
    // PDF measurements may arrive after the user scrolled and before the
    // browser dispatched scroll. Do not restore the previous page over it.
    const previous=lastLayout.current
    if(previous.stacked===stacked&&previous.width===paperWidth&&node.scrollTop!==previous.top)return
    const {page:n,offset}=anchor.current
    const sheet=node.children[stacked?n-first:0] as HTMLElement
    if(!sheet?.dataset.page)return
    const target=sheetTop(node,sheet)+offset*sheet.offsetHeight
    if(Math.abs(node.scrollTop-target)>1)node.scrollTop=target
    lastLayout.current={stacked,width:paperWidth,top:node.scrollTop}
  },[stacked,first,multiple,paperWidth,ratios,hasWidth])
  function changePage(n:number){
    const target=Math.max(first,Math.min(last,n))
    const node=pane.current
    if(!node)return
    anchor.current={page:target,offset:0}
    turn(target)
    const sheet=node.children[stacked?target-first:0] as HTMLElement
    if(sheet)node.scrollTo(0,sheetTop(node,sheet))
  }
  const current=scale||Math.round(available/(compact?available:715)*100)
  function zoomBy(step:number){magnify(Math.max(50,Math.min(250,current+step)))}
  function openSource(){
    if(!q.custom){window.open(src+'#page='+page,'_blank','noopener,noreferrer');return}
    const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(src.split(',')[1]),x=>x.charCodeAt(0))],{type:'application/pdf'}))
    window.open(url,'_blank','noopener,noreferrer')
    setTimeout(()=>URL.revokeObjectURL(url),60000)
  }
  return <div className={'booklet'+(crop?' mc-book':'')+(multiple?' pdf-multi':'')}>
    <div className="pdf-tools">
      <strong>問題冊子</strong><span className="badge">PDF</span>
      <div className="pdf-spacer"/>
      {crop&&<button className="pdf-full" onClick={()=>{setFull(!full);magnify(0)}}>{full?'問題のみ':'ページ全体'}</button>}
      {multiple&&<PdfModeButtons toolbar/>}
      {!compact&&<div className="pdf-nav">
        <button title="前のページ" disabled={page<=first} onClick={()=>changePage(page-1)}><ChevronLeft/></button>
        <span className="pdf-position" title={'原本 '+page+' ページ'}>{page-first+1} / {last-first+1}</span>
        <button title="次のページ" disabled={page>=last} onClick={()=>changePage(page+1)}><ChevronRight/></button>
      </div>}
      <i/>
      <div className="pdf-actions">
        <button title="縮小" disabled={current<=50} onClick={()=>zoomBy(-15)}><Minus/></button>
        <button className="pdf-size" title="100%に戻す" onClick={()=>magnify(100)}>{current}%</button>
        <button title="拡大" disabled={current>=250} onClick={()=>zoomBy(15)}><Plus/></button>
        <button title="幅に合わせる" onClick={()=>magnify(0)}><Maximize/></button>
        <button title="原本PDFを開く" onClick={openSource}><ExternalLink/></button>
      </div>
    </div>
    <div className={'pdf-pages'+(stacked?' pdf-stacked':'')} ref={pane} onScroll={trackPage}>
      {failed?<div className="pdf-msg" role="alert">問題冊子を読み込めませんでした。<button className="btn" onClick={reload}><RotateCcw size={15}/>再読み込み</button><button className="btn" onClick={openSource}>原本を開く</button></div>:
      !doc?<div className="pdf-msg" role="status">問題冊子を読み込んでいます…</div>:
      width>0&&pages.map(n=><div className="sheet" key={n} data-page={n}
        style={{width:paperWidth,aspectRatio:multiple?(ratios[n]??1/Math.SQRT2):undefined}}>
        {(!stacked||n===page||nearby.has(n))&&<PageCanvas doc={doc} page={n} width={paperWidth} measure={measure}
          box={compact?[crop[0],n===first?crop[1]:0,crop[2],n===last?crop[3]:1]:[0,0,1,1]}/>}
      </div>)}
    </div>
  </div>
})
export default function Pdf(props:Props){
  return props.q.pdf?<Viewer {...props} key={props.q.id+'-'+props.q.page}/>:null
}
