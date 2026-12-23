import {useLayoutEffect,useRef,useState,type ReactNode} from 'react'
import {X} from 'lucide-react'
import './floating.css'

type Props={
  name:string;kind:string;children:ReactNode;close?:()=>void
  transparent?:boolean;resizable?:boolean;initial?:'right'|'left'|'center'
  bar?:ReactNode;footer?:ReactNode;resizeKey?:object
}

export default function Floating({name,kind,children,close,transparent,resizable,initial='center',bar,footer,resizeKey}:Props){
  const ref=useRef<HTMLElement>(null)
  const [dim,dimmer]=useState(false)
  const drag=useRef<{x:number;y:number}|null>(null)
  function place(x:number,y:number){
    const el=ref.current!
    el.style.left=Math.max(0,Math.min(x,innerWidth-el.offsetWidth))+'px'
    el.style.top=Math.max(0,Math.min(y,innerHeight-el.offsetHeight))+'px'
  }
  function raise(){
    const node=ref.current!
    const stack=Array.from(node.parentElement!.querySelectorAll<HTMLElement>('.cb-window')).filter(el=>el!==node)
    stack.sort((a,b)=>Number(a.style.zIndex)-Number(b.style.zIndex)).forEach((el,i)=>{el.style.zIndex=String(i+1)})
    node.style.zIndex=String(stack.length+1)
  }
  useLayoutEffect(()=>{
    const el=ref.current!
    if(resizeKey){el.style.width='';el.style.height=''}
    place(initial==='center'?(innerWidth-el.offsetWidth)/2:initial==='left'?16:innerWidth-el.offsetWidth-16,
      initial==='center'?(innerHeight-el.offsetHeight)/2:16)
    raise()
    const clamp=()=>place(el.offsetLeft,el.offsetTop)
    const ob=new ResizeObserver(clamp)
    ob.observe(el)
    window.addEventListener('resize',clamp)
    return ()=>{ob.disconnect();window.removeEventListener('resize',clamp)}
  },[initial,resizeKey])
  return <section className={'cb-window cb-'+kind+(resizable?' cb-stretch':'')} ref={ref}
    role="dialog" aria-label={name} onFocusCapture={raise} onPointerDownCapture={raise}
    style={{opacity:dim?.58:1}}>
    <div className="cb-handle" title="ドラッグして移動" tabIndex={0} aria-label={name+'の移動'}
      onPointerDown={e=>{
        if(e.button!==0||e.target!==e.currentTarget)return
        const el=ref.current!
        drag.current={x:e.clientX-el.offsetLeft,y:e.clientY-el.offsetTop}
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={e=>{
        if(!drag.current||!e.currentTarget.hasPointerCapture(e.pointerId))return
        place(e.clientX-drag.current.x,e.clientY-drag.current.y)
      }}
      onLostPointerCapture={()=>{drag.current=null}}
      onKeyDown={e=>{
        if(e.target!==e.currentTarget||!e.key.startsWith('Arrow'))return
        e.preventDefault()
        const el=ref.current!
        place(el.offsetLeft+(e.key==='ArrowLeft'?-12:e.key==='ArrowRight'?12:0),
          el.offsetTop+(e.key==='ArrowUp'?-12:e.key==='ArrowDown'?12:0))
      }}>
      {transparent&&<label><input type="checkbox" checked={dim} onChange={()=>dimmer(!dim)}/> 半透明</label>}
      {bar}
      {close&&<button className="cb-x" aria-label={name+'を閉じる'} onClick={close}><X size={17}/></button>}
    </div>
    <div className="cb-content">{children}</div>
    {footer&&<div className="cb-window-footer">{footer}</div>}
  </section>
}
