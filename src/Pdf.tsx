import { useState, useEffect, useRef } from 'react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import { ChevronLeft, ChevronRight, Minus, Plus, Maximize, ExternalLink, RotateCcw } from 'lucide-react'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { Question } from './types'
import './pdf.css'

type Props={q:Question;zoom:number}
type Box=[number,number,number,number]
function Sheet({doc,page,box,width}:{doc:PDFDocumentProxy;page:number;box:Box;width:number}){
  const ref=useRef<HTMLDivElement>(null)
  const [err,error]=useState(false)
  const [ready,setReady]=useState(false)
  const [l,t,r,b]=box
  useEffect(()=>{
    const div=ref.current
    if(!div||width<1)return
    let live=true,render:RenderTask|undefined
    const canvas=document.createElement('canvas')
    async function draw(){
      const sheet=await doc.getPage(page)
      if(!live)return
      const view=sheet.getViewport({scale:1})
      // Limit the render target to avoid browser canvas limits on large scans.
      const scale=Math.min(width*Math.min(2.5,Math.max(1.7,devicePixelRatio))/(view.width*(r-l)), 6000/Math.max(view.width,view.height))
      const v=sheet.getViewport({scale})
      canvas.width=Math.ceil(v.width*(r-l));canvas.height=Math.ceil(v.height*(b-t))
      canvas.setAttribute('aria-label','問題冊子 '+page+' ページ')
      render=sheet.render({canvas,viewport:v,transform:[1,0,0,1,-l*v.width,-t*v.height]})
      await render.promise
      if(!live)return
      div?.replaceChildren(canvas)
      setReady(true)
      error(false)
    }
    const id=setTimeout(()=>draw().catch(()=>{if(live)error(true)}),40)
    return ()=>{live=false;clearTimeout(id);render?.cancel()}
  },[doc,page,l,t,r,b,width])
  return <div className="sheet" style={{width}}>
    {!ready&&!err&&<p role="status">ページを表示しています…</p>}
    {err&&<p role="alert">ページを表示できません。原本を開いてください。</p>}
    <div ref={ref}/>
  </div>
}

function Viewer({q,zoom}:Props){
  const src=q.pdf!
  const [doc,setDoc]=useState<PDFDocumentProxy>()
  const [failed,fail]=useState(false)
  const [load,retry]=useState(0)
  const [width,setWidth]=useState(0)
  const [full,setFull]=useState(false)
  const [scale,magnify]=useState(zoom)
  const [page,turn]=useState(q.page||1)
  const pane=useRef<HTMLDivElement>(null)
  const crop=q.mode==='choice' && !q.custom && q.crop
  const compact=crop&&!full
  useEffect(()=>{
    const node=pane.current
    if(!node)return
    const ob=new ResizeObserver(([e])=>setWidth(Math.round(e.contentRect.width)))
    ob.observe(node)
    return ()=>ob.disconnect()
  },[])
  useEffect(()=>{
    let live=true,release:(()=>void)|undefined
    const controller=new AbortController()
    async function begin(){
      const pdf=await import('pdfjs-dist')
      if(!live)return
      pdf.GlobalWorkerOptions.workerSrc=worker
      // Own the fetch so switching to grading can cancel it without tearing
      // down a PDF.js worker that still has outstanding range requests.
      const response=await fetch(src,{signal:controller.signal})
      if(!response.ok)throw new Error('PDFを読み込めません。')
      const data=await response.arrayBuffer()
      if(!live)return
      const task=pdf.getDocument({
        data,
        cMapUrl:'/pdfjs/cmaps/',cMapPacked:true,standardFontDataUrl:'/pdfjs/standard_fonts/',
        wasmUrl:'/pdfjs/wasm/',iccUrl:'/pdfjs/iccs/',useWorkerFetch:true,
      })
      try{
        const d=await task.promise
        if(live){
          release=()=>{void task.destroy().catch(()=>{})}
          setDoc(d)
        }
      }finally{
        if(!release)await task.destroy().catch(()=>{})
      }
    }
    begin().catch(()=>{if(live)fail(true)})
    return ()=>{live=false;controller.abort();release?.()}
  },[src,load])
  const first=q.page||1
  const last=doc?Math.min(doc.numPages,q.endPage||(q.page?first:doc.numPages)):first
  const available=Math.max(180,width-(compact?4:width>610?64:28))
  const paperWidth=scale===0?available:Math.round((compact?available:715)*scale/100)
  const changePage=(n:number)=>{turn(Math.max(first,Math.min(last,n)));pane.current?.scrollTo(0,0)}
  const pages=compact?Array.from({length:Math.max(1,last-first+1)},(_,i)=>first+i):[page]
  const current=scale||Math.round(available/(compact?available:715)*100)
  function zoomBy(step:number){magnify(Math.max(50,Math.min(250,current+step)))}
  function openSource(){
    if(!q.custom){window.open(src+'#page='+page,'_blank','noopener,noreferrer');return}
    const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(src.split(',')[1]),x=>x.charCodeAt(0))],{type:'application/pdf'}))
    window.open(url,'_blank','noopener,noreferrer')
    setTimeout(()=>URL.revokeObjectURL(url),60000)
  }
  return <div className={'booklet'+(crop?' mc-book':'')}>
    <div className="pdf-tools">
      <strong>問題冊子</strong><span className="badge">PDF</span>
      <div style={{flex:1}}/>
      {crop&&<button className="pdf-full" onClick={()=>{setFull(!full);magnify(0)}}>{full?'問題のみ':'ページ全体'}</button>}
      {!compact&&<><button title="前のページ" disabled={page<=first} onClick={()=>changePage(page-1)}><ChevronLeft/></button>
      <span title={'原本 '+page+' ページ'}>{page-first+1} / {last-first+1}</span>
      <button title="次のページ" disabled={page>=last} onClick={()=>changePage(page+1)}><ChevronRight/></button></>}
      <i/>
      <button title="縮小" disabled={current<=50} onClick={()=>zoomBy(-15)}><Minus/></button>
      <button className="pdf-size" title="100%に戻す" onClick={()=>magnify(100)}>{current}%</button>
      <button title="拡大" disabled={current>=250} onClick={()=>zoomBy(15)}><Plus/></button>
      <button title="幅に合わせる" onClick={()=>magnify(0)}><Maximize/></button>
      <button title="原本PDFを開く" onClick={openSource}><ExternalLink/></button>
    </div>
    <div className="pdf-pages" ref={pane}>
      {failed?<div className="pdf-msg" role="alert">問題冊子を読み込めませんでした。<button className="btn" onClick={()=>{retry(load+1);fail(false)}}><RotateCcw size={15}/>再読み込み</button><button className="btn" onClick={openSource}>原本を開く</button></div>:
      !doc?<div className="pdf-msg" role="status">問題冊子を読み込んでいます…</div>:
      width>0&&pages.map(n=><Sheet key={n} doc={doc} page={n} width={paperWidth} box={compact?[crop[0],n===first?crop[1]:0,crop[2],n===last?crop[3]:1]:[0,0,1,1]}/>)}
    </div>
  </div>
}
export default function Pdf(props:Props){
  return props.q.pdf?<Viewer {...props} key={props.q.id+'-'+props.q.page}/>:null
}
