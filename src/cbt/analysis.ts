import type {Mode,Question} from '../types.ts'
import {categories} from '../model.ts'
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

export function recentMocks(history:CbtResult[],mode:Mode){
  return history.filter(r=>r.mode===mode&&r.kind==='mock'&&r.graded)
    .sort((a,b)=>a.finishedAt-b.finishedAt).slice(-10)
}

function category(q:Question){
  return Object.entries(categories).find(([,fields])=>fields.includes(q.field))?.[0]??'その他'
}

export function breakdown(r:CbtResult,bank:Map<string,Question>){
  const rows=r.sheets.map((s,pos)=>{
    const q=bank.get(s.qid)!
    const a=s.answers[0],changed=a.firstChoice!==undefined&&a.value!==a.firstChoice
    const effect=changed?(a.grade==='ok'?'gained':a.firstChoice===q.parts[0].answer?'lost':'changed'):''
    return {s,pos,q,effect,selected:r.selected.includes(pos),rate:Math.round(points(s)*100),
      flags:s.answers.filter(t=>t.flag).length,blank:s.answers.filter(t=>!t.value.trim()).length} as const
  })
  const active=rows.filter(x=>x.selected), answers=active.flatMap(x=>x.s.answers)
  const times=answers.flatMap(a=>a.firstMs===undefined?[]:[a.firstMs]).sort((a,b)=>a-b)
  const retry=active.flatMap(({s})=>{
    const indexes=s.answers.flatMap((a,i)=>a.grade==='ok'?[]:[i])
    return indexes.length&&r.graded?[{qid:s.qid,indexes}]:[]
  })
  // Time on unselected questions still comes out of the subject's clock.
  const revisit=rows.reduce((sum,row)=>sum+row.s.revisitMs,0)
  const excluded=rows.reduce((sum,row)=>sum+(row.selected?0:row.s.spentMs),0)
  function groups(broad=false){
    const grouped=new Map<string,typeof rows>()
    for(const row of active){
      const field=broad?category(row.q):row.q.field
      if(!grouped.has(field))grouped.set(field,[])
      grouped.get(field)!.push(row)
    }
    return Array.from(grouped,([field,items])=>({
      field,items,rate:Math.round(items.reduce((n,x)=>n+points(x.s),0)*100/items.length),
      time:items.reduce((n,x)=>n+x.s.spentMs,0)
    }))
  }
  return {rows,answers,times,retry,revisit,excluded,groups,
    gained:active.filter(x=>x.effect==='gained').length,
    lost:active.filter(x=>x.effect==='lost').length,
    correct:answers.filter(a=>a.grade==='ok').length,
    blank:answers.filter(a=>!a.value.trim()).length,
    flagged:answers.filter(a=>a.flag).length}
}
export type Breakdown=ReturnType<typeof breakdown>
