import test from 'node:test'
import assert from 'node:assert/strict'
import {unzipSync, zipSync, strToU8} from 'fflate'
import {createBackup, readBackup} from '../src/backup.ts'
import {emptyStudy, makeAttempt} from '../src/model.ts'

const official = {id:'ap-test',mode:'written',title:'テスト',field:'ネットワーク',parts:[{label:'設問1',answer:'管理画面を保護するため。'}]}
const custom = {
  id:'custom-doc',custom:true,mode:'written',title:'問題文',field:'情報セキュリティ',
  pdf:'data:application/pdf;base64,' + Buffer.from('%PDF-1.7\n内容').toString('base64'),
  parts:[{label:'設問1',answer:'暗号化',keywords:['暗号化|暗号']}]
}
const archived = {
  id:'custom-pic',custom:true,mode:'choice',title:'画像テスト',field:'情報セキュリティ',
  image:'data:image/png;base64,' + Buffer.from(new Uint8Array(24577).fill(42)).toString('base64'),
  parts:[{label:'問1',answer:'イ',choices:['A','B','C','D']}]
}

function fixture(){
  const task = {qid:custom.id,indexes:[0]}
  const attempt = makeAttempt({qid:official.id},official)
  const saved = makeAttempt(task,custom)
  saved.items[0].value='途中'
  Object.assign(attempt.items[0], {
    grade:'part', memo:'具体的に', next:'主語を書く', tags:['記述不足'], value:'保護するため。',
    annotations:[{side:'answer',start:0,end:2,text:'何を？'},{side:'model',start:0,end:4,text:'この用語を忘れない'}]
  })
  return {...emptyStudy(),custom:[custom],deleted:[archived],attempts:[attempt],favorites:[archived.id],
    review:[official.id+':0'],keywords:{'ap-test:0':['管理画面|管理ページ']},lastBackup:Date.now(),
    session:{tasks:[task],position:0,review:true,completed:[],stage:'answer',activePart:0,current:saved}}
}

test('ZIP backup round-trips settings, annotated attempts, draft and archived attachments',()=>{
  const study=fixture()
  study.settings.pdfContinuous=true
  study.settings.aiEnabled=false
  study.settings.aiModel='test-model-1.2'
  study.settings.aiEffort='xhigh'
  const snapshot=structuredClone(study)
  const bytes=createBackup(study)
  const files=unzipSync(bytes)
  assert.ok(files['study.json'])
  assert.ok(files['attachments/0.pdf'])
  assert.ok(files['attachments/1.png'])
  assert.equal(new TextDecoder().decode(files['study.json']).includes('data:image'),false)
  assert.deepEqual(readBackup(bytes,[official,{...custom,title:'別のPCの編集済みデータ'}]),study)
  assert.deepEqual(study,snapshot)
  assert.deepEqual(readBackup(createBackup(emptyStudy()),[]),emptyStudy())
})

test('ZIP restore rejects invalid files, changed contents, missing or extra entries',()=>{
  const bytes=createBackup(fixture())
  const files=unzipSync(bytes)
  assert.throws(()=>readBackup(bytes,[custom]))
  assert.throws(()=>readBackup(strToU8('not zip'),[official]))
  assert.throws(()=>readBackup(bytes.subarray(0,bytes.length-1),[official]))
  const pack = entries => zipSync(entries,{level:0})
  assert.throws(()=>readBackup(pack({...files,'../test.png':new Uint8Array([1])}),[official]))
  const missing={...files}
  delete missing['attachments/1.png']
  assert.throws(()=>readBackup(pack(missing),[official]))
  files['attachments/0.pdf'][0] ^= 1
  assert.throws(()=>readBackup(pack(files),[official]))
})

test('No untrusted links, invalid references or out-of-range offsets survive restoration',()=>{
  for (const modify of [
    data=>{data.version=2},
    data=>{data.attempts[0].items[0].annotations[0].end=100000},
    data=>{data.custom[0].source='https://example.com/'},
    data=>{data.review.push('ap-test:2')},
    data=>{data.settings.timer=1},
    data=>{data.settings.pdfContinuous='false'},
    data=>{data.settings.aiEnabled='true'},
    data=>{data.settings.aiModel='--debug'},
    data=>{data.settings.aiModel=['test-model']},
    data=>{data.settings.aiEffort='high"'},
    data=>{data.settings.aiEffort=false},
    data=>{data.session.current.qid=official.id},
    data=>{data.session.activePart=1},
    data=>{data.session.tasks[0].indexes=[-1]},
    data=>{data.attempts.push(data.attempts[0])},
    data=>{data.keywords['ap-test:0']=[1]},
  ]) {
    const data=structuredClone(fixture())
    modify(data)
    assert.throws(()=>readBackup(createBackup(data),[official]),String(modify))
  }
})
