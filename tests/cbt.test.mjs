import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {emptyStudy,makeAttempt} from '../src/model.ts'
import {readBackup,createBackup} from '../src/backup.ts'
import {applyAssessment,change,clock,completePaper,confirmGrades,createRun,finish,markSheet,remaining,required,saveResult,unmarked} from '../src/cbt/model.ts'
import {breakdown,score,recentMocks} from '../src/cbt/analysis.ts'
import {control,forms,normalize,toggle} from '../src/cbt/fields.ts'
import {tutorialMinutes,tutorialPage,tutorialQuestions} from '../src/cbt/tutorial.ts'

const read=name=>JSON.parse(readFileSync(new URL('../public/'+name+'.json',import.meta.url)))
const morning=read('morning'), written=read('written')
const bank=new Map([...morning,...written].map(q=>[q.id,q]))
const am=morning.slice(0,80)
const pm=written.slice(0,11)
const start=1000000,deadline=start+9000000
const mock=()=>createRun(am,'mock',150,start)
const answer=(s,value,now)=>change(s,{type:'answer',index:0,value},now)
const select=(s,positions,now=start+100)=>change(s,{type:'select',positions},now)

test('Tutorials use local pages, provide all controls and cannot become study records',()=>{
  for(const [mode,count,minutes] of [['choice',5,3],['written',8,5]]){
    const qs=tutorialQuestions(mode)
    assert.equal(qs.length,count)
    assert.equal(tutorialMinutes(mode),minutes)
    const run=createRun(qs,'tutorial',minutes,start)
    const local=new Map(qs.map(q=>[q.id,q]))
    assert.ok(qs.every(q=>tutorialPage(q.id)&&!q.pdf&&!bank.has(q.id)))
    if(mode==='written')assert.deepEqual(qs.at(-1).parts.map((_,i)=>control(qs.at(-1),i).type),
      ['buttons','multi','dropdown','line','paragraph'])
    assert.deepEqual(saveResult({...emptyStudy(),cbt:run},finish(run,local,deadline)),{})
    assert.throws(()=>readBackup(createBackup({...emptyStudy(),cbt:run}),qs))
  }
})

test('CBT analysis distinguishes cleared answers, first choices and actual return visits',()=>{
  const correct=am[0].parts[0].answer,wrong=correct==='ア'?'イ':'ア'
  let s=answer(mock(),wrong,start+5000)
  s=change(s,{type:'move',position:1},start+6000)
  s=answer(s,am[1].parts[0].answer,start+7000)
  s=answer(s,'',start+8000)
  s=change(s,{type:'move',position:0},start+10000)
  s=answer(s,correct,start+11000)
  const r=finish(s,bank,start+12000)
  const report=breakdown(r,bank)
  assert.deepEqual(report.times,[5000,7000])
  assert.deepEqual([report.correct,report.blank,report.gained,report.lost,report.revisit],[1,79,1,1,2000])
  assert.equal(report.groups(true).reduce((a,g)=>a+g.items.length,0),80)
  assert.equal(report.groups().reduce((a,g)=>a+g.time,0),12000)
  assert.equal(report.retry.length,79)
  const samples=Array.from({length:12},(_,i)=>({...r,finishedAt:100-i}))
  assert.deepEqual(recentMocks([...samples,{...r,kind:'practice'},{...r,graded:false},{...r,mode:'written'}],'choice'),
    samples.slice(0,10).reverse())
})

test('CBT analysis counts unselected reading time but excludes unselected answers and flags',()=>{
  let s=change(createRun(pm,'mock',150,start),{type:'move',position:1},start+100)
  s=answer(s,'対象外',start+200)
  s=change(s,{type:'flag',index:0},start+300)
  const r=confirmGrades(finish(s,bank,start+450))
  const report=breakdown(r,bank)
  assert.equal(report.flagged,0)
  assert.equal(report.excluded,350)
  assert.equal(report.blank,pm[0].parts.length)
  assert.deepEqual(report.times,[])
  assert.deepEqual(report.retry,[{qid:pm[0].id,indexes:pm[0].parts.map((_,i)=>i)}])
  assert.equal(report.groups().length,1)
  assert.equal(report.groups()[0].time,100)
})

test('CBT B input metadata follows part order and never needs the model answer to render',()=>{
  const types=new Set()
  for(const [term,paper] of Object.entries(forms))for(const [n,row] of Object.entries(paper)){
    const q=bank.get(term+'-pm-'+n)
    assert.ok(q)
    for(const [part,field] of Object.entries(row)){
      const label=q.id+' #'+part
      const index=Number(part)-1
      assert.ok(q.parts[index],label)
      const answer=q.parts[index].answer
      const redacted={...q,parts:q.parts.map(({answer,...p})=>p)}
      assert.deepEqual(control(redacted,index),field,label)
      types.add(field.type)
      if(field.options){
        const symbols=answer.split(/[，,、]\s*/)
        assert.equal(field.type==='multi',symbols.length>1,label)
        assert.equal(field.options.length,new Set(field.options).size)
        for(const v of symbols)assert.ok(field.options.includes(v),label)
      }else if(field.accept==='integer')assert.match(answer,/^[0-9,]+$/,label)
    }
  }
  assert.deepEqual(types,new Set(['buttons','multi','dropdown','line']))
  assert.equal(control(pm[0],6).type,'paragraph')
  for(const q of written){
    q.parts.forEach((p,i)=>{
      if(/^[アイウエオカキクケコサシスセソタチツテト](，[アイウエオカキクケコサシスセソタチツテト])*$/.test(p.answer))
        assert.ok(control(q,i).options,q.id+' '+p.label)
    })
  }
  assert.equal(control(bank.get('2024r06a-pm-7'),3).options.at(-1),'カ')
  assert.equal(Object.keys(forms).length,33)
  assert.equal(control(bank.get('2009h21a-pm-8'),0).options.at(-1),'(14)')
  assert.equal(control(bank.get('2019h31h-pm-7'),4).options.at(-1),'（テ）')
  assert.equal(control(bank.get('2015h27h-pm-1'),6,'以前の入力').type,'line')
  assert.equal(control(bank.get('2015h27h-pm-1'),6,'ア，イ').type,'multi')
  assert.equal(control(bank.get('2009h21a-pm-5'),0).options.at(-1),'ケ')
  assert.equal(control(bank.get('2011h23a-pm-8'),1).options.at(-1),'シ')
  assert.equal(control(bank.get('2024r06h-pm-7'),4).options.at(-1),'テ')
  assert.deepEqual(control(bank.get('2019h31h-pm-2'),3).options,['イ','ウ','エ','オ'])
})

test('CBT B limits count graphemes after conversion and preserve line breaks',()=>{
  assert.equal(normalize('か\u3099𠮷\n愛👩‍💻終',{type:'paragraph',limit:4}),'か\u3099𠮷\n愛👩‍💻')
  assert.equal(normalize('数３a 1\n', {type:'line',accept:'integer'}),'31')
  assert.equal(normalize('WＷｗ　３a', {type:'line',accept:'alphanumeric',limit:4}),'WWw3')
  const opts=['ア','イ','ウ']
  assert.equal(toggle(opts,'ウ','ア'),'ア，ウ')
  assert.equal(toggle(opts,'ア，ウ','ウ'),'ア')
})

test('CBT B accepts precisely the current 1+4 format, keeps every paper available in practice',()=>{
  const terms=[...new Set(written.map(q=>q.term))]
  const allowed=terms.filter(t=>completePaper(written.filter(q=>q.term===t),'written'))
  assert.equal(allowed.length,20)
  assert.equal(allowed.at(-1),'平成27年 秋期')
  const old=written.filter(q=>q.term==='平成27年 春期')
  assert.equal(old.length,11)
  assert.throws(()=>createRun(old,'mock',150))
  assert.equal(createRun(old,'practice',45).selected.length,11)
  assert.equal(completePaper(pm.map(q=>({...q,year:2027})),'written'),false)
})

test('CBT B commits selection separately from answers and never changes it at the deadline',()=>{
  let s=createRun(pm,'mock',150,start)
  assert.deepEqual(s.selected,[0])
  assert.equal(required(s),5)
  for(const bad of [[],[1],[0,1,2,3,4,5],[0,0],[0,2,1],[0,11],[0,1.5]])assert.equal(select(s,bad),s)
  s=select(s,[0,1,2,3,4])
  s=change(s,{type:'move',position:1},start+101)
  s=answer(s,'採点対象外',start+102)
  s=change(s,{type:'flag',index:0},start+103)
  assert.equal(s.sheets[1].answers[1].flag,false)
  s=change(s,{type:'flag'},start+104)
  assert.ok(s.sheets[1].answers.every(a=>a.flag))
  s=select(s,[0,2],deadline-1)
  assert.equal(select(s,[0,2,4],deadline),s)
  const d=readBackup(createBackup({...emptyStudy(),cbt:s}),pm)
  const r=finish(d.cbt,bank,deadline)
  assert.deepEqual(r.selected,[0,2])
  assert.equal(r.sheets[1].answers[0].value,'採点対象外')
  assert.equal(r.sheets[1].answers[0].grade,undefined)
  assert.equal(r.sheets[0].answers[0].grade,'no')
  assert.equal(score(r),null)
  Object.assign(d,saveResult(d,r))
  assert.equal(d.attempts.length,0)
  Object.assign(d,saveResult(d,confirmGrades(r)))
  assert.deepEqual(d.attempts.map(a=>a.qid),[pm[0].id,pm[2].id])
  assert.deepEqual(readBackup(createBackup(d),pm).attempts,d.attempts)
})

test('CBT B saves provisional marks, scores missing questions as zero and respects newer reviews',()=>{
  let s=createRun(pm,'mock',150,start)
  pm[0].parts.forEach((p,index)=>{s=change(s,{type:'answer',index,value:p.answer},start+index)})
  const d={...emptyStudy(),cbt:s}
  const raw=finish(s,bank,start+12000)
  assert.equal(unmarked(raw),pm[0].parts.length)
  assert.throws(()=>confirmGrades(raw))
  Object.assign(d,saveResult(d,raw))
  const marked=markSheet(raw,0,pm[0].parts.map((_,index)=>({index,grade:'part'})))
  assert.equal(markSheet(marked,3,[{index:0,grade:'ok'}]),marked)
  Object.assign(d,saveResult(d,marked))
  assert.deepEqual(readBackup(createBackup(d),pm).cbtHistory,[marked])
  const later={...makeAttempt({qid:pm[0].id,indexes:[0]},pm[0]),time:deadline}
  later.items[0].grade='ok'
  d.attempts=[later]
  const done=confirmGrades(marked)
  Object.assign(d,saveResult(d,done))
  assert.equal(score(done),10)
  assert.equal(d.attempts.length,2)
  assert.equal(d.attempts[0].id,later.id)
  assert.ok(!d.review.includes(pm[0].id+':0'))
  assert.ok(d.review.includes(pm[0].id+':1'))
  assert.deepEqual(saveResult(d,done),{})
  const backup=readBackup(createBackup(d),pm)
  backup.cbtHistory[0].sheets[1].answers[0].grade='ok'
  assert.throws(()=>readBackup(createBackup(backup),pm))
})

test('CBT B AI assessment respects manual grades, skips blanks and unselected sheets, and survives confirmation',()=>{
  let s=createRun(pm,'mock',150,start)
  s=change(s,{type:'answer',index:0,value:'手動優先の解答'},start+100)
  s=change(s,{type:'answer',index:1,value:'AI採点の解答'},start+200)
  s=change(s,{type:'move',position:1},start+300)
  s=change(s,{type:'answer',index:0,value:'未選択の解答'},start+400)
  const task={qid:written[0].id}
  const current=makeAttempt(task,written[0])
  current.items[0].value='通常演習の下書き'
  const session={tasks:[task],position:0,stage:'answer',current,completed:[],review:false,activePart:0}
  const d={...emptyStudy(),session,cbt:s}
  const raw=finish(s,bank,start+500)
  Object.assign(d,saveResult(d,raw))
  const manual=markSheet(raw,0,[{index:0,grade:'ok'}])
  Object.assign(d,saveResult(d,manual))
  const proposals=[
    {index:0,grade:'part',reason:'条件が一部不足',correction:'修正例0',tip:'ポイント0'},
    {index:1,grade:'no',reason:'論点が異なる',correction:'修正例1',tip:'ポイント1'},
  ]
  assert.equal(applyAssessment(manual,1,proposals),manual)
  assert.throws(()=>applyAssessment(manual,0,[proposals[0]]))
  assert.throws(()=>applyAssessment(manual,0,[proposals[0],{...proposals[1],reason:'   '}]))
  const assessed=applyAssessment(manual,0,proposals)
  assert.equal(assessed.sheets[0].answers[0].grade,'ok')
  assert.equal(assessed.sheets[0].answers[0].assessment.grade,'part')
  assert.equal(assessed.sheets[0].answers[1].grade,'no')
  assert.equal(assessed.sheets[0].answers[1].assessment.reason,'論点が異なる')
  assert.equal(assessed.sheets[0].answers[2].grade,'no')
  assert.equal(assessed.sheets[0].answers[2].assessment,undefined)
  Object.assign(d,saveResult(d,assessed))
  assert.deepEqual(readBackup(createBackup(d),pm).cbtHistory,[assessed])
  const confirmed=confirmGrades(assessed)
  assert.equal(applyAssessment(confirmed,0,proposals),confirmed)
  Object.assign(d,saveResult(d,confirmed))
  assert.deepEqual(d.session,session)
  assert.equal(d.attempts.length,1)
  assert.equal(d.attempts[0].items[0].grade,'ok')
  assert.equal(d.attempts[0].items[0].assessment.correction,'修正例0')
  assert.equal(d.attempts[0].items[1].assessment.tip,'ポイント1')
  assert.equal(d.attempts[0].items[2].assessment,undefined)
  assert.deepEqual(saveResult(d,confirmed),{})
  assert.deepEqual(readBackup(createBackup(d),pm).attempts,d.attempts)
})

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
