import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {emptyStudy,makeAttempt} from '../src/model.ts'
import {readBackup,createBackup} from '../src/backup.ts'
import {change,clock,completePaper,createRun,finish,remaining,saveResult} from '../src/cbt/model.ts'

const read=name=>JSON.parse(readFileSync(new URL('../public/'+name+'.json',import.meta.url)))
const morning=read('morning'), written=read('written')
const bank=new Map([...morning,...written].map(q=>[q.id,q]))
const am=morning.slice(0,80)
const start=1000000,deadline=start+9000000
const mock=()=>createRun(am,'mock',150,start)
const answer=(s,value,now)=>change(s,{type:'answer',index:0,value},now)

test('CBT A only offers complete official papers with every question once, in order',()=>{
  const terms=new Set(morning.map(q=>q.term))
  assert.equal(terms.size,33)
  for(const term of terms)assert.ok(completePaper(morning.filter(q=>q.term===term),'choice'),term)
  for(const qs of [am.slice(1),am.toReversed(),[...am.slice(0,79),am[0]],morning.slice(1,81)]){
    assert.equal(completePaper(qs,'choice'),false)
    assert.throws(()=>createRun(qs,'mock',150))
  }
  assert.throws(()=>createRun(am,'mock',149))
})

test('CBT A uses wall time, allows deselection and never accepts a late edit, even after reload',()=>{
  let s=mock()
  assert.equal(clock(remaining(s,start)),'150:00')
  s=answer(s,'イ',start+1234)
  s=change(s,{type:'flag'},start+2000)
  s=answer(s,'',start+2500)
  assert.equal(s.sheets[0].answers[0].value,'')
  assert.equal(s.sheets[0].answers[0].firstChoice,'イ')
  s=change(s,{type:'move',position:2},start+3000)
  s=change(s,{type:'move',position:0},start+4000)
  assert.equal(s.sheets[0].answers[0].flag,true)
  assert.equal(s.sheets[0].answers[0].grade,undefined)
  assert.equal(s.since,change(s,{type:'pause'},start+5000).since)
  s=answer(s,am[0].parts[0].answer,deadline-1)
  assert.equal(clock(remaining(s,deadline-1)),'0:01')
  const restored=readBackup(createBackup({...emptyStudy(),cbt:s}),am)
  assert.equal(remaining(restored.cbt,deadline+3000),0)
  assert.equal(answer(restored.cbt,'ア',deadline),restored.cbt)
  const r=finish(restored.cbt,bank,deadline+60000)
  assert.equal(r.elapsedMs,9000000)
  assert.equal(r.finishedAt,deadline)
  assert.equal(r.timeout,true)
  assert.equal(r.sheets[0].revisitMs,8996000)
  const d={...restored,...saveResult(restored,r)}
  assert.equal(d.attempts.length,80)
  assert.equal(d.review.length,79)
  assert.equal(d.attempts[0].items[0].grade,'ok')
  assert.equal(d.cbt,undefined)
  assert.deepEqual(saveResult(d,r),{})
  assert.deepEqual(readBackup(createBackup(d),am).cbtHistory,[r])
})

test('CBT practice can pause; restoring or submitting it preserves the ordinary draft and settings',()=>{
  const task={qid:written[0].id}
  const current=makeAttempt(task,written[0])
  current.items[1].value='通常演習の下書き'
  const base={...emptyStudy(),session:{tasks:[task],position:0,stage:'answer',current,completed:[],review:false,activePart:1}}
  base.settings.aiEnabled=false
  const old=readBackup(createBackup(base),[written[0]])
  assert.deepEqual(old,base)
  const cbt=change(createRun(am.slice(0,2),'practice',19,start),{type:'pause'},start+1200)
  const d=readBackup(createBackup({...old,cbt}),[...am,written[0]])
  assert.equal(remaining(d.cbt,deadline),19*60000-1200)
  assert.equal(answer(d.cbt,'イ',deadline),d.cbt)
  const resumed=change(d.cbt,{type:'resume'},deadline)
  const r=finish(resumed,bank,deadline+2000)
  assert.equal(r.elapsedMs,3200)
  const saved={...d,...saveResult(d,r)}
  assert.deepEqual(saved.session,base.session)
  assert.deepEqual(saved.settings,base.settings)
})

test('CBT backup rejects unknown IDs, changed time, duplicate history and invalid answer references',()=>{
  const run=mock()
  for(const mutate of [
    s=>s.sheets[1].qid='missing',s=>s.sheets[1].qid=am[0].id,
    s=>s.selected[2]=1,s=>s.position=-1,s=>s.since=null,s=>s.elapsedMs=1,
    s=>s.sheets[0].answers=[],s=>s.sheets[0].answers[0].flag=0,
    s=>s.sheets[0].answers[0].grade='ok',s=>s.sheets[0].answers[0].value='オ'
  ]){
    const d={...emptyStudy(),cbt:structuredClone(run)}
    mutate(d.cbt)
    assert.throws(()=>readBackup(createBackup(d),am),String(mutate))
  }
  const d={...emptyStudy(),cbt:run}
  Object.assign(d,saveResult(d,finish(run,bank,deadline)))
  d.cbtHistory.push(d.cbtHistory[0])
  assert.throws(()=>readBackup(createBackup(d),am))
  d.cbtHistory.pop()
  d.attempts.pop()
  assert.throws(()=>readBackup(createBackup(d),am))
})
