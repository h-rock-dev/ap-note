import type {CbtRun,CbtResult} from './cbt/model.ts'
import type {Memo,Ink,PaperSide} from './cbt/scratch.ts'

export type Mode = 'written' | 'choice'
export type Grade = 'ok'|'part'|'no'
export interface Assessment { grade:Grade; reason:string; correction:string; tip:string }
export interface Explanation { reason:string; options:string; tip:string }
export interface Part {
  label: string
  prompt?: string
  answer: string // choice = ア,イ,ウ,エ
  limit?: number
  keywords?: string[] // aliases separated by |
  choices?: string[] // for choice questions
  explanation?: string
}
export interface Question {
  id: string
  mode: Mode
  title: string
  field: string
  term?: string // '令和7年 秋期'
  year?: number // 2025
  number?: number
  text?: string
  pdf?: string // /ipa/xxx.pdf or data URL for user files
  image?: string // data URL
  page?: number // 1-based
  endPage?: number
  crop?: [number,number,number,number] // x0,y0,x1,y1 normalized 0..1
  answerPdf?: string
  answerPage?: number
  commentPdf?: string
  source?: string // official source page
  parts: Part[]
  custom?: boolean
  sample?: boolean
  needsCheck?: boolean
}
export const topics=['ネットワーク','情報セキュリティ','データベース','プログラミング','経営戦略','システムアーキテクチャ','組込みシステム開発','情報システム開発','プロジェクトマネジメント','サービスマネジメント','システム監査']

export type Route = 'home'|'fields'|'years'|'setup'|'stats'|'review'|'notes'|'detail'|'history'|'manage'|'edit'|'settings'|'ai'|'backup'|'restore'|'exam'|'results'|'cbt'|'cbt-run'|'cbt-result'|'cbt-tutorial'
export interface Annotation { side:'answer'|'model'; start:number; end:number; text:string }
export interface ResponseItem {
  index:number // index within question.parts
  value:string
  grade?:Grade
  assessment?:Assessment
  annotations:Annotation[]
  memo:string
  next:string
  tags:string[]
}
export interface Attempt {
  id:string
  qid:string
  time:number // epoch ms, last submission
  seconds:number
  items:ResponseItem[]
}
export interface Task {qid:string; indexes?:number[]}
export interface PracticeState {
  strict?:boolean
  flags?:number[] // original indexes in Question.parts
  memo?:Memo
  ink?:Ink
  views?:Partial<Record<PaperSide,{page:number;offset:number;zoom:number}>>
  ratio?:number
}
export interface Session {
  tasks:Task[]
  position:number
  stage:'answer'|'check'|'finished'
  current:Attempt
  completed:string[] // attempt IDs
  review:boolean
  activePart:number // position in current.items
  practice?:PracticeState
}
export interface StudyData {
  version:1
  attempts:Attempt[] // newest first
  custom:Question[]
  deleted:Question[] // keep deleted questions with history
  favorites:string[] // question IDs
  review:string[] // key(qid,index)
  keywords:Record<string,string[]>
  explanations?:Record<string,Explanation>
  settings:{
    size:'小'|'標準'|'大';zoom:number;pdfContinuous?:boolean
    aiEnabled?:boolean;aiModel?:string;aiEffort?:string
    timer:boolean;keywords:boolean;remind:boolean
  }
  lastBackup:number
  session?:Session
  cbt?:CbtRun
  cbtHistory?:CbtResult[]
}
export const key=(id:string,i:number)=>id+':'+i
export const grades={ok:'○ 正解',part:'△ 部分正解',no:'× 不正解'}
export const modeLabel=(q:Question)=>q.mode==='choice'?'四択':'記述式'
export const short=(q:Question)=>q.term?q.term+' 問'+q.number:q.title
export type AppProps={
  restore:(data:StudyData)=>Promise<void>
  data:StudyData
  update:(changes:Partial<StudyData>)=>void
  questions:Question[] // all active questions incl. custom
  byId:Map<string,Question> // incl deleted
  route:Route
  arg:string
  go:(route:Route,arg?:string,historyMode?:'replace')=>void
  start:(tasks:Task[],review?:boolean)=>void
  notify:(msg:string)=>void
}
