import {useReducer,useState} from 'react'
import {keys,press,zero} from './arithmetic'
import Floating from './Floating'

export default function Calculator({visible}:{visible:boolean}){
  const [size,resize]=useState('小')
  const [value,key]=useReducer(press,zero)
  if(!visible)return null
  return <Floating name="電卓" kind={'calc size-'+size} initial="right" bar={<span>電卓</span>}>
    <div className="cb-sizes">{['小','中','大'].map(s=>
      <button key={s} aria-pressed={size===s} onClick={()=>resize(s)}>{s}</button>)}</div>
    <output aria-label="計算結果">{value.display}</output>
    <div className="cb-keys">{keys.map(k=>
      <button key={k} onClick={()=>key(k)}>{k}</button>)}</div>
  </Floating>
}
