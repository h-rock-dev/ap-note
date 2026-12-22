import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile, mkdtemp, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {EventEmitter} from 'node:events'
import {Readable} from 'node:stream'
import {checkAllowance, cliEnv, listModels, preflightWithModels, normalizeModels, buildExecArgs, execTimeout} from '../server/codex.mjs'
import {planRequest, validateResult, tutor, selectModel, tutorMiddleware, renderPages} from '../server/tutor.mjs'
import {createBackup, readBackup} from '../src/backup.ts'
import {emptyStudy,makeAttempt} from '../src/model.ts'

const [choice]=JSON.parse(await readFile('public/morning.json','utf8'))
const [written]=JSON.parse(await readFile('public/written.json','utf8'))
const entry={grade:'part', reason:'要素が不足',correction:'修正例',tip:'条件を確認'}
const explanation={reason:'根拠',options:'比較',tip:'着眼点'}

test('Codex only uses personal ChatGPT allowances without credits or metered billing',()=>{
  const login={type:'chatgpt'}
  const limits={planType:'plus',primary:{usedPercent:3},secondary:{usedPercent:14},credits:{hasCredits:false,unlimited:false}}
  checkAllowance(login,limits)
  for(const account of [null,{type:'apiKey'},{type:'amazonBedrock'}])assert.throws(()=>checkAllowance(account,limits))
  for(const patch of [
    {credits:null},{credits:{hasCredits:true,unlimited:false}},{credits:{hasCredits:false,unlimited:true}},
    {planType:'enterprise_cbp_usage_based'},{primary:{usedPercent:98}},{secondary:{usedPercent:100}},
    {primary:null,secondary:null},{primary:{}},{rateLimitReachedType:'rate_limit_reached'},
    {individualLimit:{}},{spendControlReached:true}
  ])assert.throws(()=>checkAllowance(login,{...limits,...patch}))
  const env=cliEnv({PATH:'/bin',HOME:'/home',CODEX_API_KEY:'key',OPENAI_API_KEY:'key',OPENAI_BASE_URL:'url'})
  assert.equal(env.PATH,'/bin')
  assert.ok(!JSON.stringify(env).includes('key')&&!JSON.stringify(env).includes('url'))
})

test('Written assessment only sends filled-in answers and matches feedback by part, retaining blanks locally',()=>{
  const rows=[{index:6,value:'文'.repeat(35),memo:'秘密メモ',tags:['自由タグ']},{index:3,value:''},{index:0,value:'ク'}]
  const plan=planRequest(written,{items:rows})
  assert.equal(plan.submitted,2)
  assert.ok(!/秘密メモ|自由タグ|"index":3/.test(plan.prompt))
  assert.match(plan.prompt,/learnerResponse/)
  const response={items:[{...entry,index:0},{...entry,index:6,grade:'ok',correction:'字'.repeat(40)}]}
  const result=validateResult(written,plan,response)
  assert.deepEqual(result.items.map(r=>r.grade),['part','no','part'])
  assert.equal(result.items[0].correction,written.parts[6].answer)
  assert.equal(result.items[1].correction,written.parts[3].answer)
  assert.match(result.items[1].reason,/未回答/)
  for(const items of [[],[rows[0],rows[0]],[{index:999,value:'a'}],[{index:0,value:3}],[null]]){
    assert.throws(()=>planRequest(written,{items}))
  }
  assert.throws(()=>validateResult(written,plan,{items:[response.items[0]]}))
  assert.throws(()=>validateResult(written,plan,{items:[response.items[0],response.items[0]]}))
  assert.throws(()=>validateResult(written,plan,{items:[response.items[0],{...entry,index:6,grade:'invalid'}]}))
})

test('Reject mismatched answer keys and invalid backup feedback',()=>{
  const plan=planRequest(choice,{})
  assert.throws(()=>validateResult(choice,plan,{...explanation,answer:'?'}))
  assert.deepEqual(validateResult(choice,plan,{...explanation,answer:choice.parts[0].answer}),explanation)
  const study=emptyStudy()
  study.explanations={[choice.id]:explanation}
  const a=makeAttempt({qid:written.id},written)
  a.items[0].assessment={...entry}
  study.attempts.push(a)
  const restore=()=>readBackup(createBackup(study),[choice,written])
  assert.deepEqual(restore(),study)
  a.items[0].assessment.reason={}
  assert.throws(restore)
  delete a.items[0].assessment
  study.explanations[choice.id]={...explanation,tip:{}}
  assert.throws(restore)
})

test('Local tutor accepts the same-origin page only and ignores client-supplied file paths',async()=>{
  const handle=tutorMiddleware(async q=>({pdf:q.pdf}))
  const headers={host:'127.0.0.1:5173',origin:'http://127.0.0.1:5173','content-type':'application/json','x-ap-note':'study','sec-fetch-site':'same-origin'}
  async function request(h={},ip='127.0.0.1',qid=choice.id){
    const req=Object.assign(Readable.from([JSON.stringify({qid,pdf:'/bogus'})]),{
      url:'/api/ap-tutor',method:'POST',headers:{...headers,...h},socket:{localPort:5173,remoteAddress:ip}
    })
    const res=Object.assign(new EventEmitter(),{writeHead(code){this.code=code;return this},end(v){this.value=JSON.parse(v)}})
    await handle(req,res)
    return res
  }
  for(const h of [{origin:'https://example.org'},{host:'example.org'},{'x-ap-note':''},{'sec-fetch-site':'cross-site'},{'content-type':'text/plain'}]){
    assert.equal((await request(h)).code,403)
  }
  assert.equal((await request({},'10.0.0.2')).code,403)
  assert.equal((await request({},undefined,'custom-foo')).code,400)
  const result=await request()
  assert.equal(result.code,200)
  assert.equal(result.value.pdf,choice.pdf)
})

test('Tutor connection status checks the local plan without sending answers or calling the model',async()=>{
  let preflights=0
  const handle=tutorMiddleware(()=>{assert.fail('tutor must not run for a status check')},async(cwd,signal)=>{
    preflights++
    assert.match(cwd,/ap-note-status-/)
    assert.equal(signal.aborted,false)
  })
  const headers={host:'127.0.0.1:5173',origin:'http://127.0.0.1:5173','content-type':'application/json','x-ap-note':'study','sec-fetch-site':'same-origin'}
  async function request({url='/api/ap-tutor/status',method='POST',h={},ip='127.0.0.1',body={}}={}){
    const req=Object.assign(Readable.from([JSON.stringify(body)]),{
      url,method,headers:{...headers,...h},socket:{localPort:5173,remoteAddress:ip}
    })
    const res=Object.assign(new EventEmitter(),{writeHead(code){this.code=code;return this},end(v){this.value=JSON.parse(v)}})
    await handle(req,res)
    return res
  }
  for(const h of [{origin:'https://example.org'},{host:'example.org'},{'x-ap-note':''},{'sec-fetch-site':'cross-site'},{'content-type':'text/plain'}]){
    assert.equal((await request({h})).code,403)
  }
  assert.equal((await request({method:'GET'})).code,403)
  assert.equal((await request({ip:'10.0.0.2'})).code,403)
  const invalid=await request({body:{qid:choice.id}})
  assert.equal(invalid.code,400)
  assert.deepEqual(Object.keys(invalid.value),['error'])
  assert.equal(preflights,0)
  const result=await request()
  assert.equal(result.code,200)
  assert.deepEqual(result.value,{ready:true})
  assert.equal(preflights,1)
})

test('Tutor status shares busy and cancellation handling with assessment requests',async()=>{
  let startCheck
  const started=new Promise(resolve=>{startCheck=resolve})
  let finishCheck
  const pending=new Promise(resolve=>{finishCheck=resolve})
  let signal
  const handle=tutorMiddleware(undefined,async(_cwd,receivedSignal)=>{
    signal=receivedSignal
    startCheck()
    await pending
  })
  const headers={host:'127.0.0.1:5173',origin:'http://127.0.0.1:5173','content-type':'application/json','x-ap-note':'study','sec-fetch-site':'same-origin'}
  function dispatch(url='/api/ap-tutor/status',body={}){
    const req=Object.assign(Readable.from([JSON.stringify(body)]),{
      url,method:'POST',headers,socket:{localPort:5173,remoteAddress:'127.0.0.1'}
    })
    const res=Object.assign(new EventEmitter(),{writeHead(code){this.code=code;return this},end(v){this.value=JSON.parse(v)}})
    return {res,done:handle(req,res)}
  }
  const first=dispatch()
  await started
  const second=dispatch('/api/ap-tutor',{})
  await second.done
  assert.equal(second.res.code,429)
  first.res.destroyed=true
  first.res.emit('close')
  finishCheck()
  await first.done
  assert.equal(signal.aborted,true)
  assert.equal(first.res.value,undefined)
})

const modelCatalog=[
  {id:'gpt-fast',model:'gpt-fast',displayName:'Fast vision',hidden:false,isDefault:true,
    inputModalities:['text','image'],defaultReasoningEffort:'medium',
    supportedReasoningEfforts:[{reasoningEffort:'medium'},{reasoningEffort:'high'},{reasoningEffort:'xhigh'}]},
  {id:'gpt-low',model:'gpt-low',displayName:'Low vision',hidden:false,isDefault:false,
    inputModalities:['text','image'],defaultReasoningEffort:'medium',
    supportedReasoningEfforts:[{reasoningEffort:'low'},{reasoningEffort:'medium'}]},
  {id:'gpt-text',model:'gpt-text',displayName:'Text only',hidden:false,isDefault:false,
    inputModalities:['text'],defaultReasoningEffort:'low',supportedReasoningEfforts:[{reasoningEffort:'low'}]},
  {id:'gpt-hidden',model:'gpt-hidden',displayName:'Hidden vision',hidden:true,isDefault:false,
    inputModalities:['image'],defaultReasoningEffort:'low',supportedReasoningEfforts:[{reasoningEffort:'low'}]}
]

test('Model discovery uses model/list without allowance checks and preflight reuses its app-server',async()=>{
  const limits={planType:'plus',primary:{usedPercent:3},secondary:{usedPercent:14},credits:{hasCredits:false,unlimited:false}}
  const calls=[]
  const clients=[]
  const createClient=()=>{
    const client={
      async request(method,params){
        calls.push({method,params})
        if(method==='initialize')return {}
        if(method==='account/read')return {account:{type:'chatgpt'}}
        if(method==='account/rateLimits/read')return {rateLimits:limits}
        if(method==='model/list')return {data:modelCatalog,nextCursor:null}
        assert.fail('unexpected app-server request: '+method)
      },
      notify(method){calls.push({method})},
      close(){client.closed=true}
    }
    clients.push(client)
    return client
  }
  const available=await preflightWithModels('/tmp/ap-test',new AbortController().signal,createClient)
  assert.equal(clients.length,1)
  assert.equal(clients[0].closed,true)
  assert.deepEqual(calls.map(call=>call.method),[
    'initialize','initialized','account/read','account/rateLimits/read','model/list'
  ])
  assert.deepEqual(available.map(model=>model.id),['gpt-fast','gpt-low'])
  calls.length=0
  const listed=await listModels('/tmp/ap-test',new AbortController().signal,createClient)
  assert.deepEqual(calls.map(call=>call.method),['initialize','initialized','model/list'])
  assert.equal(listed[0].name,'Fast vision')
  assert.deepEqual(listed[0].efforts,['medium','high','xhigh'])
  assert.equal(listed[0].defaultEffort,'medium')
  assert.equal(listed[0].isDefault,true)
})

test('Model and effort selection defaults safely and builds explicit CLI arguments',async()=>{
  const models=normalizeModels(modelCatalog)
  assert.deepEqual(selectModel(models,{}),{model:'gpt-fast',effort:'medium'})
  assert.deepEqual(selectModel(models,{model:'gpt-low'}),{model:'gpt-low',effort:'low'})
  assert.deepEqual(selectModel(models,{model:'gpt-fast',effort:'xhigh'}),{model:'gpt-fast',effort:'xhigh'})
  for(const selection of [
    {model:'old-model'}, {model:'gpt-text'}, {model:'gpt-fast',effort:'persistent'},
    {model:'gpt-fast;echo-no',effort:'low'}, {model:'gpt-fast',effort:'not valid'}
  ])assert.throws(()=>selectModel(models,selection),/設定.*AI連携/)
  const args=buildExecArgs('/tmp/schema.json',['/tmp/question.png'],'gpt-fast','ultra')
  assert.equal(args[args.indexOf('--model')+1],'gpt-fast')
  assert.ok(args.includes('model_reasoning_effort="ultra"'))
  assert.deepEqual(args.slice(-3),['--image','/tmp/question.png','-'])
  assert.throws(()=>buildExecArgs('/tmp/schema.json',[],'unsafe;id','low'),/設定.*AI連携/)
  assert.equal(execTimeout('low'),150000)
  assert.equal(execTimeout('high'),300000)
  assert.equal(execTimeout('ultra'),600000)
})

test('Tutor resolves selected model after preflight and rejects stale settings before rendering',async()=>{
  const models=normalizeModels(modelCatalog)
  let selection
  let rendered=0
  const result=await tutor(choice,{model:'gpt-fast',effort:'xhigh'},new AbortController().signal,{
    checkPreflight:async()=>models,
    render:async()=>{rendered++;return ['/tmp/question.png']},
    ask:async(_cwd,_prompt,_schema,_images,_signal,selected)=>{
      selection=selected
      return {answer:choice.parts[0].answer,...explanation}
    }
  })
  assert.deepEqual(selection,{model:'gpt-fast',effort:'xhigh'})
  assert.deepEqual(result,explanation)
  assert.equal(rendered,1)
  rendered=0
  await assert.rejects(tutor(choice,{model:'old-model',effort:'high'},new AbortController().signal,{
    checkPreflight:async()=>models,
    render:async()=>{rendered++;return ['/tmp/question.png']},
    ask:async()=>assert.fail('stale settings must not be sent')
  }),/設定.*AI連携/)
  assert.equal(rendered,0)
})

test('Model list requests do not hold the shared tutor busy lock',async()=>{
  let startModels
  const started=new Promise(resolve=>{startModels=resolve})
  let finishModels
  const pending=new Promise(resolve=>{finishModels=resolve})
  const models=normalizeModels(modelCatalog)
  const handle=tutorMiddleware(async()=>({graded:true}),async()=>{},async()=>{
    startModels()
    await pending
    return models
  })
  const headers={host:'127.0.0.1:5173',origin:'http://127.0.0.1:5173','content-type':'application/json','x-ap-note':'study','sec-fetch-site':'same-origin'}
  function dispatch(url,body={}){
    const req=Object.assign(Readable.from([JSON.stringify(body)]),{
      url,method:'POST',headers,socket:{localPort:5173,remoteAddress:'127.0.0.1'}
    })
    const res=Object.assign(new EventEmitter(),{writeHead(code){this.code=code;return this},end(v){this.value=JSON.parse(v)}})
    return {res,done:handle(req,res)}
  }
  const listing=dispatch('/api/ap-tutor/models')
  await started
  const status=dispatch('/api/ap-tutor/status')
  await status.done
  const assessment=dispatch('/api/ap-tutor',{qid:choice.id})
  await assessment.done
  assert.equal(status.res.code,200)
  assert.equal(assessment.res.code,200)
  finishModels()
  await listing.done
  assert.equal(listing.res.code,200)
  assert.deepEqual(listing.res.value,{models})
})

test('[IPA-PDF] Render one cropped question from the real IPA scan without sending data',async()=>{
  const cwd=await mkdtemp(join(tmpdir(),'ap-render-test-'))
  try{
    const signal=new AbortController().signal
    const files=await renderPages(choice,cwd,signal)
    assert.equal(files.length,1)
    const bytes=await readFile(files[0])
    assert.equal(bytes.toString('ascii',1,4),'PNG')
    assert.ok(bytes.readUInt32BE(16)>800)
    await assert.rejects(renderPages({...choice,pdf:'/ipa/../../other.pdf'},cwd,signal))
  }finally{await rm(cwd,{recursive:true,force:true})}
})
