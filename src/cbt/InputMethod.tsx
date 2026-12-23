import {useRef,useState} from 'react'
import Editor,{EditorContext} from './Editor'
import './input-method.css'

export default function InputMethod({kana,select}:{kana:boolean;select:(kana:boolean)=>void}){
  const [text,write]=useState('')
  const clip=useRef('')
  return <fieldset className="cb-method">
    <legend>試験中に使用する文字入力方式を選んでください。</legend>
    <div>{['ローマ字入力','かな入力'].map((label,i)=>
      <label key={label}><input type="radio" name="method" checked={kana===!!i} onChange={()=>select(!!i)}/>{label}</label>)}</div>
    <EditorContext.Provider value={{kana,clip}}>
      <Editor label="入力テスト" field={{type:'line'}} value={text} change={write}/>
    </EditorContext.Provider>
    <small>上の欄で入力を試せます。試験中は「メモ」で変更できます。<br/>
      {kana?'英数入力でJISかな配列を試せます。例として T キーで「か」を入力できます。':'日本語に変換するには、端末の日本語入力をオンにしてください。'}</small>
  </fieldset>
}
