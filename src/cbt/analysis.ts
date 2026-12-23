import type {Question} from '../types.ts'
import {required,rules,type CbtResult,type Sheet} from './model.ts'

export function points(sheet:Sheet){
  const weights={ok:1,part:.5,no:0}
  return sheet.answers.reduce((n,a)=>n+(a.grade?weights[a.grade]:0),0)/sheet.answers.length
}

export function score(r:CbtResult){
  if(!r.graded)return null
  const total=r.selected.reduce((n,i)=>n+points(r.sheets[i]),0)
  return Number((total*100/required(r)).toFixed(2))
}

export function displayScore(r:CbtResult){
  const total=score(r)
  return total===null?'自己採点待ち':total+' 点'+(r.mode==='written'?'（目安）':'')
}

export function title(r:CbtResult,bank:Map<string,Question>){
  const terms=new Set(r.sheets.map(s=>bank.get(s.qid)?.term))
  return rules[r.mode].label+'　'+(terms.size===1?[...terms][0]:'複数の実施期')
}
