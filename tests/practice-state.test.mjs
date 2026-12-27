import test from 'node:test'
import assert from 'node:assert/strict'
import {createBackup,readBackup} from '../src/backup.ts'
import {emptyStudy,makeAttempt} from '../src/model.ts'
import {validatePractice} from '../src/practice-state.ts'

const q={
  id:'written-test',mode:'written',title:'例題',field:'データベース',
  pdf:'/ipa/test.pdf',page:4,endPage:6,
  parts:[{label:'設問1',answer:'甲'},{label:'設問2',answer:'乙'},{label:'設問3',answer:'丙'}]
}
const bank=new Map([[q.id,q]])
function fixture(){
  const task={qid:q.id,indexes:[2,0]}
  return {...emptyStudy(),session:{
    tasks:[task],position:0,stage:'answer',current:makeAttempt(task,q),
    completed:[],review:true,activePart:0
  }}
}
function state(){
  return {
    strict:false,flags:[2],ratio:58,
    memo:{text:'確認する',marks:[{start:0,end:2,color:'yellow'}]},
    ink:{main:[{page:5,color:'red',size:1,points:[[0,1],[9999,10000]]}],extra:[]},
    views:{main:{page:5,offset:.35,zoom:120},extra:{page:4,offset:0,zoom:100}}
  }
}

test('Legacy sessions and new practice state round trip with the same answer indexes',()=>{
  const legacy=fixture()
  legacy.session.current.items[0].value='途中'
  assert.doesNotThrow(()=>validatePractice(legacy.session,bank))
  assert.deepEqual(readBackup(createBackup(legacy),[q]),legacy)
  const current=structuredClone(legacy)
  current.session.practice=state()
  assert.doesNotThrow(()=>validatePractice(current.session,bank))
  assert.deepEqual(readBackup(createBackup(current),[q]),current)
  assert.equal(current.session.current.items[0].index,2)
})

test('Practice state rejects bad references, bounds and malformed scratch data on load and restore',()=>{
  const invalid=[
    p=>{p.strict=1},
    p=>{p.flags=[1]}, // Not among the selected items.
    p=>{p.flags=[2,2]},
    p=>{p.ratio=81},
    p=>{p.memo.marks[0].end=100},
    p=>{p.ink.main[0].page=7},
    p=>{p.ink.main[0].points[0][0]=-1},
    p=>{p.views.main.page=3},
    p=>{p.views.main.offset=-.1},
    p=>{p.views.main.zoom=49},
    p=>{p.views.extra.zoom=251},
    p=>{p.views.other={page:4,offset:0,zoom:100}},
  ]
  for(const mutate of invalid){
    const data=fixture()
    data.session.practice=state()
    mutate(data.session.practice)
    assert.throws(()=>validatePractice(data.session,bank),String(mutate))
    assert.throws(()=>readBackup(createBackup(data),[q]),String(mutate))
  }
})

test('Uploaded PDF pages can be restored before the PDF is opened',()=>{
  const custom={
    id:'custom-practice',custom:true,mode:'written',title:'自作',field:'その他',
    pdf:'data:application/pdf;base64,'+Buffer.from('%PDF-1.7').toString('base64'),
    parts:[{label:'設問1',answer:'答え'}]
  }
  const task={qid:custom.id}
  const data={...emptyStudy(),custom:[custom],session:{
    tasks:[task],position:0,stage:'answer',current:makeAttempt(task,custom),
    completed:[],review:false,activePart:0,
    practice:{views:{main:{page:42,offset:.5,zoom:100}},ink:{main:[
      {page:42,color:'blue',size:1,points:[[100,100]]}
    ]}}
  }}
  assert.deepEqual(readBackup(createBackup(data),[]),data)
})
