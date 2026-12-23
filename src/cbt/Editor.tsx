import {useRef,useState} from 'react'
import {charCount} from '../keywords'
import {normalize,type TextField} from './fields'

export type InputProps={field:TextField;value:string;label:string;change:(value:string)=>void}

export default function Editor({field,value,label,change}:InputProps){
  const ime=useRef(false)
  const [draft,compose]=useState<string>()
  const shown=draft??value
  function input(text:string){
    if(ime.current){compose(text);return}
    const next=normalize(text,field)
    if(next!==value)change(next)
  }
  const events={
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
    <textarea {...events} aria-label={label} spellCheck={false} value={shown}/>
    <div className="cb-count">{charCount(shown)} / {field.limit} 文字</div>
  </div>
}
