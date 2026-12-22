import {createContext, useContext} from 'react'

export const PdfMode=createContext({continuous:false, change:(_continuous:boolean)=>{}})

export function PdfModeButtons({toolbar=false}:{toolbar?:boolean}){
  const {continuous,change}=useContext(PdfMode)
  return <div className={toolbar?'pdf-mode':undefined} role="group" aria-label="PDFの表示方法">
    {!toolbar&&<strong>PDF の表示方法</strong>}
    {['ページ切り替え','連続スクロール'].map((label,index)=>{
      const active=continuous===(index===1)
      return <button type="button" key={label} aria-pressed={active}
        className={toolbar?undefined:active?'btn subtle':'btn'}
        onClick={()=>{if(!active)change(index===1)}}>{label}</button>
    })}
  </div>
}
