import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {readBackup,createBackup} from '../src/backup.ts'
import {emptyStudy} from '../src/model.ts'
import {change,createRun,finish,saveResult} from '../src/cbt/model.ts'
import {press,zero} from '../src/cbt/arithmetic.ts'
import {kanaKey,matches,paint,rewrite,validMemo} from '../src/cbt/scratch.ts'

const calc=(...keys)=>keys.reduce(press,zero).display
test('CBT desk calculator supports decimal editing, chaining, sign, retry and division by zero',()=>{
  assert.equal(calc('1','00','BS','+','2','×','3','='),'36')
  assert.equal(calc('0','.','1','+','0','.','.','2','='),'0.3')
  assert.equal(calc('2','±','×','4','=','='),'-32')
  assert.equal(calc('4','÷','0','='),'E')
  assert.equal(calc('4','÷','0','=','5','−','1','='),'4')
  assert.equal(calc('1','+','×','5','AC','±','3','÷','2','='),'-1.5')
})
test('CBT memo highlights follow edits, split at recoloring, and erase only the selected range',()=>{
  const text='赤青黄赤青黄'
  let marks=paint([],0,6,'red')
  marks=paint(marks,2,4,'blue')
  marks=paint(marks,3,5)
  assert.deepEqual(marks,[{start:0,end:2,color:'red'},{start:2,end:3,color:'blue'},{start:5,end:6,color:'red'}])
  const edited=rewrite({text,marks},'赤青赤青黄')
  assert.equal(validMemo(edited),true)
  assert.deepEqual(edited.marks,[{start:0,end:2,color:'red'},{start:4,end:5,color:'red'}])
  assert.equal(rewrite(edited,'赤青赤青い黄').marks[1].start,5)
  assert.deepEqual(matches(text,'赤青'),[0,3])
  assert.deepEqual(matches(text,''),[])
  assert.equal(kanaKey('KeyT',false),'か')
  assert.equal(kanaKey('KeyZ',true),'っ')
})
test('CBT tools round-trip only in active runs, with page and color checks on restore',()=>{
  const [q]=JSON.parse(readFileSync(new URL('../public/written.json',import.meta.url)))
  const bank=new Map([[q.id,q]])
  const marks=paint([],0,2,'yellow')
  const stroke={page:q.page,size:1,color:'red',points:[[0,100],[1000,200]]}
  let s=createRun([q],'practice',5,1)
  s=change(s,{type:'memo',memo:{text:'テスト',marks}},2)
  s=change(s,{type:'kana',on:true},3)
  s=change(s,{type:'ink',side:'main',strokes:[stroke]},4)
  s=change(s,{type:'ink',side:'extra',strokes:[{...stroke,color:'blue'}]},5)
  const d={...emptyStudy(),cbt:s}
  const round=run=>readBackup(createBackup({...d,cbt:run}),[q])
  assert.deepEqual(round(s).cbt,s)
  for(const mutate of [
    x=>x.memo.marks[0].end=4,x=>x.memo.marks[0].color='other',x=>x.memo.text='a'.repeat(10001),
    x=>x.ink[0].main[0].points[0][0]=10001,x=>x.ink[0].extra[0].page=q.page-1,x=>x.ink[0].main[0].size=0,
    x=>x.ink[0].main[0].color='constructor',x=>x.ink[1]={},x=>x.kana='yes'
  ]){
    const bad=structuredClone(s)
    mutate(bad)
    assert.throws(()=>round(bad))
  }
  Object.assign(d,saveResult(d,finish(s,bank,10)))
  const result=readBackup(createBackup(d),[q]).cbtHistory[0]
  for(const key of ['memo','ink','kana'])assert.equal(key in result,false)
  assert.equal(d.cbt,undefined)
})
