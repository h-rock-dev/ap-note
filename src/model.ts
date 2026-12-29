import { key, type StudyData, type Question, type Task, type Attempt, type ResponseItem, type Mode } from './types.ts'

export function emptyStudy():StudyData {
  return {version:1, attempts:[], custom:[],deleted:[], favorites:[], review:[],keywords:{},
    settings:{size:'標準',zoom:0,timer:true,keywords:true,remind:true}, lastBackup:0}
}
export function makeAttempt(task:Task,q:Question):Attempt {
  return {id:crypto.randomUUID?.()??crypto.getRandomValues(new Uint32Array(4)).join('-'),qid:q.id,time:Date.now(),seconds:0,items:(task.indexes??q.parts.map((_,i)=>i)).map(index=>({
    index,value:'',annotations:[],memo:'',next:'',tags:[]
  }))}
}
export function reviewed(existing:string[], attempt:Attempt) {
  const next = new Set(existing)
  for (const item of attempt.items) {
    const k = key(attempt.qid,item.index)
    if (item.grade==='ok') next.delete(k)
    else if (item.grade) next.add(k)
  }
  return [...next]
}

export function summary(as:Attempt[]){
  let ok=0, part=0, no=0, seconds=0
  for(const a of as){
    seconds+=a.seconds
    for(const i of a.items){ if(i.grade==='ok')ok++;if(i.grade==='part')part++;if(i.grade==='no')no++ }
  }
  const count=ok+part+no
  return {ok,part,no,count,seconds,rate:count?Math.round(ok*100/count):null}
}

export const timeText=(seconds:number)=>{
  const hours=Math.floor(seconds/3600)
  if(seconds>0 && seconds<60)return seconds+' 秒'
  return (hours?hours+' 時間 ':'')+Math.floor(seconds%3600/60)+' 分'
}
export const dateKey=(d:Date)=>[d.getFullYear(),d.getMonth()+1,d.getDate()].join('-')

export type Target='すべて'|'未演習'|'復習待ち'|'部分正解'|'過去に不正解'|'お気に入り'
export type Filter={mode:Mode;field:string;term:string;target:Target;order:'新しい順'|'古い順'|'ランダム';count:number}
export type PracticeFilter=Omit<Filter,'count'>&{count:number|'all'}
export const defaults:Filter={mode:'written',field:'',term:'',target:'すべて',order:'新しい順',count:1}

export function getTasks(questions:Question[],data:StudyData,filter:Pick<Filter,'mode'|'field'|'term'|'target'>){
  const seen=new Set<string>(),wrong=new Set<string>(),partials=new Set<string>()
  for(const a of data.attempts)for(const item of a.items){
    const id=key(a.qid,item.index)
    if(item.grade==='no')wrong.add(id)
    if(item.grade==='part'&&!seen.has(id))partials.add(id)
    seen.add(id)
  }
  const review=new Set(data.review)
  const all:Task[]=[]
  for(const q of questions){
    if(q.mode!==filter.mode||filter.field&&filter.field!==q.field||filter.term&&filter.term!==(q.term??(q.custom?'自作問題':'サンプル')))continue
    if(filter.target==='お気に入り'&&!data.favorites.includes(q.id))continue
    const indexes=q.parts.map((_,i)=>i).filter(i=>{
      const id=key(q.id,i)
      switch(filter.target){
        case '未演習':return !seen.has(id)
        case '復習待ち':return review.has(id)
        case '部分正解':return partials.has(id)
        case '過去に不正解':return wrong.has(id)
        default:return true
      }
    })
    if(indexes.length)all.push(indexes.length===q.parts.length?{qid:q.id}:{qid:q.id,indexes})
  }
  return all
}
export function taskCount(count:PracticeFilter['count'],available:number){
  return count==='all'?available:Math.min(count,available)
}
export function selectTasks(tasks:Task[],filter:PracticeFilter){
  const list=tasks.slice()
  if(filter.order==='ランダム'){
    for(let i=list.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));[list[i],list[j]]=[list[j],list[i]]
    }
  }else if(filter.order==='古い順')list.reverse()
  return list.slice(0,taskCount(filter.count,list.length))
}
export function recentReviews(data:StudyData,byId:Map<string,Question>){
  const reviews=new Set(data.review)
  const out:{q:Question;item:ResponseItem;a:Attempt}[]=[]
  for(const a of data.attempts){
    const q=byId.get(a.qid)
    if(q)for(const item of a.items){
      if(reviews.delete(key(q.id,item.index)))out.push({q,item,a})
    }
  }
  return out
}
export const categories={
  テクノロジ系:['基礎理論','アルゴリズムとプログラミング','コンピュータ構成要素','システム構成要素','ソフトウェア','ハードウェア','ユーザーインタフェース','情報メディア','データベース','ネットワーク','情報セキュリティ','システム開発技術','ソフトウェア開発管理技術'],
  マネジメント系:['プロジェクトマネジメント','サービスマネジメント','システム監査'],
  ストラテジ系:['システム戦略','システム企画','経営戦略マネジメント','技術戦略マネジメント','ビジネスインダストリ','企業活動','法務']
}
