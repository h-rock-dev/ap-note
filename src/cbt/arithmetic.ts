export const keys=['±','AC','BS','÷','7','8','9','×','4','5','6','−','1','2','3','+','0','00','.','=']
type Operator='÷'|'×'|'−'|'+'
interface Calc {
  display:string
  left?:number
  operator?:Operator
  replace?:boolean
  repeat?:{operator:Operator;value:number}
}
export const zero:Calc={display:'0'}

function compute(a:number,op:Operator,b:number){
  switch(op){
    case '+':return a+b
    case '−':return a-b
    case '×':return a*b
    case '÷':return a/b
  }
}
function format(n:number){
  if(!Number.isFinite(n))return 'E'
  const value=Number(n.toPrecision(12))
  return String(value).length<=14?String(value):value.toExponential(7)
}

export function press(state:Calc,key:string):Calc{
  if(key==='AC')return zero
  if(!keys.includes(key))return state
  if(state.display==='E'){
    if(!/^[\d.]+$/.test(key))return state
    state=zero
  }
  const {display,replace,left,operator,repeat}=state
  const n=Number(display)
  if(key==='±'){
    if(replace&&operator)return {...state,display:'-0',replace:false}
    return {...state,display:display.startsWith('-')?display.slice(1):'-'+display}
  }
  if(key==='BS'){
    if(replace)return state
    const prev=display.slice(0,-1)
    return {...state,display:!prev||prev==='-'?'0':prev}
  }
  if(/^[\d.]+$/.test(key)){
    const prefix=replace?'0':display
    if(key==='.'&&prefix.includes('.'))return state
    const next=(prefix+key).replace(/^(-?)0+(?=\d)/,'$1')
    if(next.replace(/[-.]/g,'').length>12)return state
    return {left,operator,display:next}
  }
  if(key==='='){
    const op=operator??repeat?.operator
    if(!op)return {...state,replace:true}
    const value=operator?n:repeat!.value
    return {display:format(compute(left??n,op,value)),replace:true,repeat:{operator:op,value}}
  }
  const result=operator&&!replace?format(compute(left!,operator,n)):display
  if(result==='E')return {display:'E'}
  return {display:result,left:Number(result),operator:key as Operator,replace:true}
}
