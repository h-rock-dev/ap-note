import type {Question, StudyData} from '../types.ts'
import {validInk,validMemo} from './scratch.ts'
import {attemptId,choices,completePaper,rules,selectable,validSelection,type CbtRun,type CbtResult} from './model.ts'

function check(ok:unknown):asserts ok {
  if(!ok)throw Error('CBT演習の保存内容または参照先の過去問を確認してください。')
}
const integer=(v:number,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=0&&v<=max
const date=(v:number)=>integer(v,8640000000000000)

export function validateCbt(data:StudyData,bank:Map<string,Question>){
  if(data.cbt===undefined&&data.cbtHistory===undefined)return
  const ids=new Set<string>()
  const recorded=new Map(data.attempts.map(a=>[a.id,a]))
  function exam(r:CbtRun|CbtResult,active:boolean){
    check(r&&typeof r.id==='string'&&/^[a-zA-Z0-9-]{1,80}$/.test(r.id)&&!ids.has(r.id))
    ids.add(r.id)
    check((r.mode==='choice'||r.mode==='written')&&(r.kind==='mock'||r.kind==='practice'))
    check(date(r.startedAt)&&integer(r.limitMs,360*60000)&&r.limitMs>=60000&&integer(r.elapsedMs,r.limitMs))
    check(Array.isArray(r.sheets)&&r.sheets.length>0&&r.sheets.length<=rules[r.mode].questions)
    check(Array.isArray(r.selected)&&validSelection(r,r.selected))
    const questions:Question[]=[]
    let elapsed=0
    for(const [i,s] of r.sheets.entries()){
      const q=bank.get(s?.qid)
      check(q && !q.custom && !q.sample && q.pdf && q.mode===r.mode && !questions.includes(q))
      questions.push(q)
      check(integer(s.visits)&&integer(s.spentMs,r.elapsedMs)&&integer(s.revisitMs,s.spentMs))
      elapsed+=s.spentMs
      check(Array.isArray(s.answers)&&s.answers.length===q.parts.length)
      const attempt=recorded.get(attemptId(r,i))
      const graded=!active&&'graded' in r&&r.graded&&r.selected.includes(i)
      if(graded)check(attempt&&attempt.qid===s.qid&&attempt.items.length===s.answers.length)
      else check(!attempt)
      for(const [j,a] of s.answers.entries()){
        check(a&&typeof a.value==='string'&&typeof a.flag==='boolean')
        check(a.firstMs===undefined? !a.value.trim():integer(a.firstMs,r.elapsedMs))
        if(r.mode==='choice'){
          check((!a.value||choices.includes(a.value)) && (a.firstMs===undefined?a.firstChoice===undefined:choices.includes(a.firstChoice!)))
          if(graded)check(a.grade===(a.value===q.parts[j].answer?'ok':'no'))
        }
        if(active||!r.selected.includes(i))check(a.grade===undefined&&a.assessment===undefined)
        if(a.grade!==undefined)check(['ok','part','no'].includes(a.grade))
        if(r.mode==='written'){
          check(a.firstChoice===undefined)
          if(!active&&r.selected.includes(i)&&!a.value.trim())check(a.grade==='no')
        }
        if(a.assessment!==undefined){
          const v=a.assessment
          check(r.mode==='written'&&v&&a.value.trim()&&a.grade&&['ok','part','no'].includes(v.grade))
          check([v.reason,v.correction,v.tip].every(x=>typeof x==='string'&&x.length<=4000))
        }
        if(graded)check(a.grade&&attempt?.items[j]?.index===j&&attempt.items[j].grade===a.grade&&attempt.items[j].value===a.value)
      }
    }
    check(elapsed===r.elapsedMs)
    if(r.kind==='mock')check(completePaper(questions,r.mode)&&r.limitMs===rules[r.mode].minutes*60000)
  }
  if(data.cbt!==undefined){
    const s=data.cbt
    exam(s,true)
    if(s.memo!==undefined)check(validMemo(s.memo))
    if(s.kana!==undefined)check(typeof s.kana==='boolean')
    if(s.ink!==undefined){
      check(s.mode==='written'&&s.ink&&typeof s.ink==='object'&&!Array.isArray(s.ink))
      for(const [k,ink] of Object.entries(s.ink)){
        check(String(Number(k))===k&&integer(Number(k),s.sheets.length-1))
        const q=bank.get(s.sheets[Number(k)].qid)!
        check(validInk(ink,q.page??1,q.endPage??q.page??1))
      }
    }
    check(s.selectionConfirmed===undefined?s.selected.length===1||!selectable(s):selectable(s)&&s.selectionConfirmed===true)
    check(integer(s.position,s.sheets.length-1)&&s.sheets[s.position].visits>0)
    check(s.since===null?s.kind==='practice':date(s.since))
  }
  if(data.cbtHistory!==undefined){
    check(Array.isArray(data.cbtHistory))
    for(const r of data.cbtHistory){
      exam(r,false)
      check(!('memo' in r||'ink' in r||'kana' in r))
      check(date(r.finishedAt)&&r.timeout===(r.elapsedMs===r.limitMs)&&typeof r.graded==='boolean')
      check(r.mode!=='choice'||r.graded)
    }
  }
}
