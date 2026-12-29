import test from 'node:test'
import assert from 'node:assert/strict'
import {defaults, emptyStudy, getTasks, makeAttempt, recentReviews, selectTasks, summary, dateKey, timeText} from '../src/model.ts'
import {key} from '../src/types.ts'

const written={id:'pm',mode:'written',term:'令和7年 秋期',field:'ネットワーク',parts:[1,2,3,4].map(n=>({label:'設問'+n,answer:'テスト'}))}
const previous={...written,id:'older',term:'令和6年 秋期',field:'データベース'}
const custom={...written,id:'mine',term:undefined,custom:true}
const choice={id:'am',mode:'choice',term:written.term,field:'ネットワーク',parts:[{label:'問1',answer:'イ'}]}
const questions=[custom,written,previous,choice]
const byId=new Map(questions.map(q=>[q.id,q]))

function history(){
  const data=emptyStudy()
  const first=makeAttempt({qid:'pm',indexes:[0,1,2]},written)
  first.seconds=61
  first.items[0].grade='part'
  first.items[1].grade='no'
  first.items[2].grade='no'
  const retry=makeAttempt({qid:'pm',indexes:[0,1]},written)
  retry.seconds=25
  retry.items[0].grade='ok'
  retry.items[1].grade='part'
  data.attempts=[retry,first]
  data.review=[key('pm',2),key('pm',1)]
  data.favorites=['older','am']
  return data
}

test('Mode, year, field, favorite and custom filters compose without leaking other modes',()=>{
  const tasks=filter=>getTasks(questions,history(),{...defaults,...filter}).map(t=>t.qid)
  assert.deepEqual(tasks({}),['mine','pm','older'])
  assert.deepEqual(tasks({term:'自作問題'}),['mine'])
  assert.deepEqual(tasks({field:'ネットワーク'}),['mine','pm'])
  assert.deepEqual(tasks({field:'ネットワーク',term:written.term}),['pm'])
  assert.deepEqual(tasks({field:'データベース',term:written.term}),[])
  assert.deepEqual(tasks({target:'お気に入り'}),['older'])
  assert.deepEqual(tasks({mode:'choice',target:'お気に入り'}),['am'])
})

test('Question filters track each subquestion independently across repeated attempts',()=>{
  const data=history()
  const positions=target=>getTasks([written],data,{...defaults,target})[0].indexes
  assert.deepEqual(positions('未演習'),[3])
  assert.deepEqual(positions('部分正解'),[1])
  assert.deepEqual(positions('過去に不正解'),[1,2])
  assert.deepEqual(positions('復習待ち'),[1,2])
  const rows=recentReviews(data,byId)
  assert.deepEqual(rows.map(r=>[r.item.index,r.item.grade]),[[1,'part'],[2,'no']])
  assert.equal(rows[0].a.id,data.attempts[0].id)
  data.review=[]
  assert.deepEqual(recentReviews(data,byId),[])
  assert.deepEqual(getTasks([written],data,{...defaults,target:'復習待ち'}),[])
  assert.deepEqual(positions('過去に不正解'),[1,2])
})

test('New attempts only include requested parts and do not carry old notes or grades',()=>{
  const task={qid:'pm',indexes:[2,1]}
  const a=makeAttempt(task,written)
  a.items[0].memo='メモ'
  a.items[0].annotations.push({side:'model',start:0,end:1,text:'注釈'})
  a.items[0].grade='no'
  assert.deepEqual(a.items[1].annotations,[])
  const b=makeAttempt(task,written)
  assert.notEqual(a.id,b.id)
  assert.deepEqual(b.items.map(item=>item.index),[2,1])
  assert.equal(b.items[0].memo,'')
  assert.deepEqual(b.items[0].annotations,[])
  assert.equal(b.items[0].grade,undefined)
  assert.equal(makeAttempt({qid:'pm'},written).items.length,4)
})

test('Task ordering respects count without mutating the original selection',()=>{
  const pool=getTasks(questions,history(),defaults)
  const pick=(order,count)=>selectTasks(pool,{...defaults,order,count}).map(t=>t.qid)
  assert.deepEqual(pick('古い順',2),['older','pm'])
  assert.deepEqual(pick('新しい順',1),['mine'])
  assert.deepEqual(pick('ランダム',10).sort(),['mine','older','pm'])
  assert.deepEqual(pool.map(t=>t.qid),['mine','pm','older'])
})

test('All questions follows the current pool while numeric limits still apply above 80',()=>{
  const tasks=Array.from({length:120},(_,i)=>({qid:String(i)}))
  const pick=(pool,count)=>selectTasks(pool,{...defaults,count})
  assert.deepEqual(pick(tasks,'all'),tasks)
  assert.deepEqual(pick(tasks,80),tasks.slice(0,80))
  assert.deepEqual(pick(tasks,101),tasks.slice(0,101))
  assert.deepEqual(pick(tasks.slice(0,1),30),tasks.slice(0,1))
  assert.deepEqual(pick([],'all'),[])
})

test('Statistics count graded items, combine attempt durations and group by local calendar date',()=>{
  const data=history()
  assert.deepEqual(summary([]),{ok:0,part:0,no:0,count:0,seconds:0,rate:null})
  assert.deepEqual(summary([...data.attempts,makeAttempt({qid:'pm'},written)]),{ok:1,part:2,no:2,count:5,seconds:86,rate:20})
  assert.equal(timeText(0),'0 分')
  assert.equal(timeText(59),'59 秒')
  assert.equal(timeText(3670),'1 時間 1 分')
  assert.equal(dateKey(new Date(2025,11,31,23,59)),'2025-12-31')
  assert.equal(dateKey(new Date(2026,0,1,0,1)),'2026-1-1')
})
