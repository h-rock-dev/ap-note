import {createContext,useContext,useState,type PointerEvent} from 'react'
import {Eraser,MousePointer2} from 'lucide-react'
import {colors,type Stroke,type Point,type Color} from './scratch'
import './marker.css'

type Tool='off'|Color|'erase'
type Layer={strokes:Stroke[];tool:Tool;size:number;save:(strokes:Stroke[])=>void}
export const InkContext=createContext<Layer|undefined>(undefined)

export function MarkerTools({tool,pick,size,change,clear}:{
  tool:Tool;pick:(t:Tool)=>void;size:number;change:(size:number)=>void;clear:()=>void
}){
  return <div className="cb-pens" role="group" aria-label="マーカー">
    {(['off','red','blue','yellow','erase'] as const).map((id,i)=>
      <button key={id} aria-pressed={tool===id} aria-label={['通常のポインター','赤','青','黄','消しゴム'][i]} onClick={()=>pick(id)}>
        {id==='off'?<MousePointer2 fill="white"/>:id==='erase'?<Eraser/>:<i style={{background:colors[id]}}/>}
      </button>)}
    <label>サイズ<input type="range" min=".5" max="3" step=".5" value={size}
      onChange={e=>change(e.target.valueAsNumber)}/></label>
    <span>{size.toFixed(1)}x</span>
    <button onClick={clear}>クリア</button>
  </div>
}

function coordinate(p:number){
  return Math.max(0,Math.min(10000,Math.round(10000*p)))
}
function point(e:PointerEvent<SVGSVGElement>):Point{
  const b=e.currentTarget.getBoundingClientRect()
  return [coordinate((e.clientX-b.left)/b.width),coordinate((e.clientY-b.top)/b.height)]
}
function Line({stroke,ratio}:{stroke:Stroke;ratio:number}){
  const pts=stroke.points
  const coordinates=pts.map(([x,y])=>x+','+Math.round(y/ratio)).join(' ')
  return <polyline points={pts.length===1?coordinates+' '+coordinates:coordinates} fill="none"
    stroke={colors[stroke.color]} strokeWidth={stroke.size*185} strokeLinecap="round" strokeLinejoin="round"/>
}

export function Marker({page,ratio}:{page:number;ratio:number}){
  const layer=useContext(InkContext)
  const [current,draw]=useState<Stroke>()
  if(!layer)return null
  const {strokes,save,size,tool}=layer
  function erase(e:PointerEvent<SVGSVGElement>){
    const node=document.elementFromPoint(e.clientX,e.clientY)?.closest('g')
    if(!node||!e.currentTarget.contains(node))return
    const index=Number(node.dataset.stroke)
    if(strokes[index])save(strokes.filter((_,i)=>index!==i))
  }
  return <svg className={'cb-ink '+tool} viewBox={'0 0 10000 '+Math.round(10000/ratio)}
    preserveAspectRatio="none" aria-label={'マーカー用紙 '+page}
    onPointerDown={e=>{
      if(!e.isPrimary||e.button!==0||tool==='off')return
      e.currentTarget.setPointerCapture(e.pointerId)
      if(tool==='erase')erase(e)
      else draw({page,color:tool,size,points:[point(e)]})
    }}
    onPointerMove={e=>{
      if(!e.currentTarget.hasPointerCapture(e.pointerId))return
      if(tool==='erase'){erase(e);return}
      const p=point(e)
      draw(s=>{
        if(!s)return
        const [x,y]=s.points.at(-1)!
        if(Math.abs(x-p[0])+Math.abs(y-p[1])<12)return s
        return {...s,points:[...s.points,p]}
      })
    }}
    onPointerUp={e=>{
      if(!current||!e.currentTarget.hasPointerCapture(e.pointerId))return
      save([...strokes,{...current,points:[...current.points,point(e)]}])
      draw(undefined)
    }}
    onPointerCancel={()=>draw(undefined)}>
    {strokes.map((s,i)=>s.page===page&&<g key={i} data-stroke={i}><Line stroke={s} ratio={ratio}/></g>)}
    {current&&<Line stroke={current} ratio={ratio}/>}
  </svg>
}
