import type {Assessment, Attempt, Grade, Mode, Question, StudyData} from '../types.ts'
import {reviewed} from '../model.ts'
import type {Ink,Memo,PaperSide,Stroke} from './scratch.ts'

export const rules = {
  choice: {label:'科目A', questions:80, required:80, minutes:150},
  written: {label:'科目B', questions:11, required:5, minutes:150},
}
export const choices = ['ア','イ','ウ','エ']
export type Kind = 'mock'|'practice'|'tutorial'
export const kindName = {mock:'CBT本番模試',practice:'CBT練習',tutorial:'操作チュートリアル'}

export interface Answer {
  value:string
  flag:boolean
  firstMs?:number
  firstChoice?:string
  grade?:Grade
  assessment?:Assessment
}
export interface Sheet {
  qid:string
  answers:Answer[] // indices always match Question.parts, even when the sheet isn't selected
  visits:number
  spentMs:number
  revisitMs:number
}
interface Exam {
  id:string
  kind:Kind
  mode:Mode
  startedAt:number
  limitMs:number
  elapsedMs:number
  sheets:Sheet[]
  selected:number[] // zero-based positions, committed with 問題選択
}
export interface CbtRun extends Exam {
  position:number
  selectionConfirmed?:boolean
  memo?:Memo
  ink?:Record<number,Ink>
  kana?:boolean
  since:number|null // last accounted wall time, null only for an explicitly paused practice
}
export interface CbtResult extends Exam {
  finishedAt:number
  timeout:boolean
  graded:boolean
}

export function selectable(r:Pick<Exam,'mode'|'kind'>){
  return r.mode==='written'&&r.kind==='mock'
}
export const required=(r:Exam)=>selectable(r)?rules.written.required:r.sheets.length
export function validSelection(r:Exam,selected:number[]){
  return selected.length>0 && selected[0]===0 && selected.length<=required(r)
    && (selectable(r)||selected.length===r.sheets.length)
    && selected.every((n,i)=>Number.isInteger(n)&&n<r.sheets.length&&(!i||n>selected[i-1]))
}

export function completePaper(qs:Question[], mode:Mode){
  if(mode==='written'){
    // Until spring 2015, even the 11-question booklets required six answers.
    const first=qs[0]
    if(!first||first.field!=='情報セキュリティ'||!first.year||first.year>2026||
      (first.year<=2015&&first.id!=='2015h27a-pm-1'))return false
  }
  return qs.length===rules[mode].questions && qs.every((q,i)=>
    q.mode===mode && !q.custom && !q.sample && !!q.pdf && !q.needsCheck &&
    q.term===qs[0].term && q.number===i+1 && q.parts.length>0 &&
    (mode!=='choice'||(q.crop && q.parts.length===1 && choices.includes(q.parts[0].answer))))
}

export function createRun(qs:Question[], kind:Kind, minutes:number, now=Date.now()):CbtRun {
  const mode=qs[0]?.mode
  if(!mode || qs.some(q=>q.mode!==mode||!q.parts.length) || new Set(qs.map(q=>q.id)).size!==qs.length ||
    (kind!=='tutorial'&&qs.length>rules[mode].questions) ||
    !Number.isInteger(minutes)||minutes<1||minutes>360 ||
    (kind==='mock'&&(!completePaper(qs,mode)||minutes!==rules[mode].minutes)))
    throw Error('問題と制限時間を確認してください。')
  return {
    id:crypto.randomUUID(), kind, mode, startedAt:now, since:now, elapsedMs:0, limitMs:minutes*60000,
    position:0, selected:selectable({mode,kind})?[0]:qs.map((_,i)=>i),
    sheets:qs.map((q,i)=>({qid:q.id,answers:q.parts.map(()=>({value:'',flag:false})),
      spentMs:0,revisitMs:0,visits:i===0?1:0})),
  }
}

export const remaining=(s:CbtRun,now:number)=>
  Math.max(0,s.limitMs-s.elapsedMs-(s.since===null?0:Math.max(0,now-s.since)))

export function clock(ms:number){
  const n=Math.ceil(ms/1000)
  return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')
}

// Account for time at edits, navigation, pause and finish. An interval only paints
// the display. A suspended tab or closed window cannot extend a mock's deadline.
function account(s:CbtRun, now:number):CbtRun {
  if(s.since===null || now<=s.since)return s
  const delta=Math.min(now-s.since,s.limitMs-s.elapsedMs)
  const sheets=s.sheets.slice(), current=sheets[s.position]
  sheets[s.position]={...current,spentMs:current.spentMs+delta,
    revisitMs:current.revisitMs+(current.visits>1?delta:0)}
  return {...s,sheets,since:s.since+delta,elapsedMs:s.elapsedMs+delta}
}

export type Action =
  | {type:'memo';memo:Memo}
  | {type:'kana';on:boolean}
  | {type:'ink';side:PaperSide;strokes:Stroke[]}
  | {type:'select';positions:number[]}
  | {type:'answer';index:number;value:string}
  | {type:'flag';index?:number}
  | {type:'move';position:number}
  | {type:'pause'|'resume'}

export function change(s:CbtRun,action:Action,now:number):CbtRun {
  if(action.type==='resume' && s.since===null && s.kind==='practice')return {...s,since:now}
  if(s.since===null || !remaining(s,now))return s
  const next=account(s,now)
  if(action.type==='memo')return {...next,memo:action.memo}
  if(action.type==='kana')return {...next,kana:action.on}
  if(action.type==='ink'){
    if(s.mode!=='written')return s
    const sheet={...s.ink?.[s.position],[action.side]:action.strokes}
    return {...next,ink:{...s.ink,[s.position]:sheet}}
  }
  if(action.type==='pause' && s.kind==='practice')return {...next,since:null}
  if(action.type==='select'){
    if(!selectable(s)||!validSelection(s,action.positions))return s
    return {...next,selected:action.positions,selectionConfirmed:true}
  }
  const sheets=next.sheets.slice()
  if(action.type==='move'){
    const to=action.position
    if(!sheets[to]||to===s.position)return s
    sheets[to]={...sheets[to],visits:sheets[to].visits+1}
    return {...next,position:to,sheets}
  }
  const sheet=sheets[s.position]
  const answers=sheet.answers.slice()
  if(action.type==='flag'){
    const all=action.index===undefined
    const on=all?!answers.every(a=>a.flag):!answers[action.index!].flag
    answers.forEach((a,i)=>{if(all||i===action.index)answers[i]={...a,flag:on}})
  }else if(action.type==='answer'){
    const {index,value}=action
    const answer=answers[index]
    if(!answer||(s.mode==='choice'&&value!==''&&!choices.includes(value)))return s
    const first=answer.firstMs===undefined && value.trim()
    answers[index]={...answer,value,...(first?{firstMs:next.elapsedMs}:{}),
      ...(first&&s.mode==='choice'?{firstChoice:value}:{})}
  }else return s
  sheets[s.position]={...sheet,answers}
  return {...next,sheets}
}

export function finish(s:CbtRun,bank:Map<string,Question>,now:number):CbtResult{
  const {id,mode,kind,startedAt,elapsedMs,limitMs,sheets,selected,since}=account(s,now)
  const marked=sheets.map((sheet,i)=>{
    if(!selected.includes(i))return sheet
    if(mode==='written')return {...sheet,answers:sheet.answers.map(a=>a.value.trim()?a:{...a,grade:'no' as const})}
    const q=bank.get(sheet.qid)!
    return {...sheet,answers:sheet.answers.map((a,j):Answer=>({...a,grade:a.value===q.parts[j].answer?'ok':'no'}))}
  })
  return {id,kind,mode,startedAt,elapsedMs,limitMs,selected,sheets:marked,
    finishedAt:since??now,timeout:elapsedMs===limitMs,graded:mode==='choice'}
}

export const attemptId=(r:Exam,i:number)=>'cbt-'+r.id+'-'+i

export type Mark={index:number;grade:Grade;assessment?:Assessment}
export function markSheet(r:CbtResult,position:number,marks:Mark[]):CbtResult {
  if(r.graded||r.mode!=='written'||!r.selected.includes(position))return r
  const sheets=r.sheets.slice(), sheet=sheets[position]
  sheets[position]={...sheet,answers:sheet.answers.map((a,index)=>{
    const mark=marks.find(m=>m.index===index)
    if(!mark||!a.value.trim())return a
    return {...a,grade:mark.grade,...(mark.assessment?{assessment:mark.assessment}:{})}
  })}
  return {...r,sheets}
}

export function applyAssessment(r:CbtResult,position:number,items:(Assessment & {index:number})[]):CbtResult {
  if(r.graded||r.mode!=='written'||!r.selected.includes(position)||!Array.isArray(items))return r
  const sheet=r.sheets[position]
  const marks:Mark[]=[]
  for(const [index,a] of sheet.answers.entries()){
    if(!a.value.trim())continue
    const entry=items.find(x=>x?.index===index)
    if(!entry||!['ok','part','no'].includes(entry.grade)||
      ![entry.reason,entry.correction,entry.tip].every(v=>typeof v==='string'&&v.trim()&&v.length<=4000))
      throw Error('AIの回答が不完全でした。採点と学習記録は変更していません。')
    const {grade,reason,correction,tip}=entry
    marks.push({index,grade:a.grade??grade,assessment:{grade,reason,correction,tip}})
  }
  return marks.length?markSheet(r,position,marks):r
}

export function unmarked(r:CbtResult){
  return r.selected.reduce((n,i)=>n+r.sheets[i].answers.filter(a=>!a.grade).length,0)
}

export function confirmGrades(r:CbtResult){
  if(unmarked(r))throw Error('未採点の解答が残っています。')
  return {...r,graded:true}
}

// The ordinary draft belongs to the normal practice flow and is never replaced.
export function saveResult(data:StudyData,r:CbtResult):Partial<StudyData>{
  const history=data.cbtHistory??[]
  const old=history.find(x=>x.id===r.id)
  if(r.kind==='tutorial'||old?.graded||(!old&&data.cbt?.id!==r.id)||(r.graded&&unmarked(r)))return {}
  const patch:Partial<StudyData>={cbtHistory:old?history.map(x=>x===old?r:x):[r,...history]}
  if(!old)patch.cbt=undefined
  if(!r.graded)return patch
  const attempts:Attempt[]=r.selected.map(i=>{
    const sheet=r.sheets[i]
    return {id:attemptId(r,i),qid:sheet.qid,time:r.finishedAt,seconds:Math.floor(sheet.spentMs/1000),
      items:sheet.answers.map(({value,grade,assessment},index)=>({
        index,value,grade,...(assessment?{assessment}:{}),annotations:[],memo:'',next:'',tags:[]
      }))}
  })
  patch.attempts=[...attempts,...data.attempts].sort((a,b)=>b.time-a.time)
  // When marking an older exam, respect any later practice and review decisions.
  const newer=new Set(data.attempts.filter(a=>a.time>r.finishedAt).flatMap(a=>a.items.map(t=>a.qid+':'+t.index)))
  patch.review=attempts.reduce((review,a)=>reviewed(review,{...a,items:a.items.filter(t=>!newer.has(a.qid+':'+t.index))}),data.review)
  return patch
}
