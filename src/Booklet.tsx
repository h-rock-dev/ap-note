import {useState,useEffect,useRef} from 'react'
import type {PDFDocumentProxy,RenderTask} from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

type Box=[number,number,number,number]
export function PageCanvas({doc,page,box,width,measure}:{doc:PDFDocumentProxy;page:number;box:Box;width:number;measure:(page:number,ratio:number)=>void}){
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
      measure(page,view.width/view.height)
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
  },[doc,page,l,t,r,b,width,measure])
  return <>
    {!ready&&!err&&<p role="status">ページを表示しています…</p>}
    {err&&<p role="alert">ページを表示できません。原本を開いてください。</p>}
    <div ref={ref}/>
  </>
}

// Callers key the component by PDF URL. Reuse the document across questions
// from the same booklet, and cancel work when switching papers.
export function useBooklet(src:string){
  const [doc,setDoc]=useState<PDFDocumentProxy>()
  const [failed,fail]=useState(false)
  const [load,retry]=useState(0)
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
  return {doc,failed,reload:()=>{retry(load+1);fail(false)}}
}
