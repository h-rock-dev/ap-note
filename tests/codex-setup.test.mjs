import test from 'node:test'
import assert from 'node:assert/strict'
import {Readable} from 'node:stream'
import {EventEmitter} from 'node:events'
import {existsSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
import {authorizationUrl,setupCodex} from '../server/codex-setup.mjs'
import {managedCodexPath} from '../server/codex-install.mjs'
import {tutorMiddleware} from '../server/tutor.mjs'

const url='https://auth.openai.com/oauth/authorize?redirect_uri=http%3A%2F%2Flocalhost%3A1455%2Fauth%2Fcallback'
const signal=new AbortController().signal
function fixture({present=false,loggedIn=false,authorized=true}={}){
  const events=[]
  const deps={
    resolve:()=>{
      if(!present)throw Error('not installed')
      return {command:managedCodexPath(),args:[]}
    },
    install:async()=>{events.push('install');present=true},
    open:async href=>{assert.equal(href,url);events.push('open')},
    createClient:()=>({
      async request(method,params){
        events.push(method)
        if(method==='account/read')return {account:loggedIn?{type:'chatgpt',email:'sensitive'}:null}
        if(method==='account/login/start'){
          assert.deepEqual(params,{type:'chatgpt'})
          return {type:'chatgpt',loginId:'local',authUrl:url}
        }
        if(!['initialize','account/login/cancel'].includes(method))assert.fail(method)
        return {}
      },
      notify:()=>{},close:()=>events.push('close'),
      async waitForLogin(id){
        assert.equal(id,'local')
        events.push('completion')
        loggedIn=authorized
        return authorized
      }
    }),
  }
  return {deps,events}
}
test('Inspection never installs or opens a browser, installation never starts sign-in',async()=>{
  const {deps,events}=fixture()
  assert.deepEqual(await setupCodex('inspect',signal,deps),{installed:false,loggedIn:false,managed:false})
  assert.deepEqual(events,[])
  assert.deepEqual(await setupCodex('install',signal,deps),{installed:true,loggedIn:false,managed:true})
  assert.deepEqual(events,['install','initialize','account/read','close'])
})
test('Setup keeps the working directory until the CLI releases it',async()=>{
  const {deps}=fixture({present:true})
  const create=deps.createClient
  let directory,existedDuringClose=false
  deps.createClient=cwd=>{
    directory=cwd
    return {...create(),async close(){
      await delay(20)
      existedDuringClose=existsSync(cwd)
    }}
  }
  await setupCodex('inspect',signal,deps)
  assert.equal(existedDuringClose,true)
  assert.equal(existsSync(directory),false)
})
test('ChatGPT login checks completion and the account and returns only booleans',async()=>{
  const {deps,events}=fixture({present:true})
  assert.deepEqual(await setupCodex('login',signal,deps),{installed:true,loggedIn:true,managed:true})
  assert.deepEqual(events,['initialize','account/read','account/login/start','open','completion','account/read','close'])
  events.length=0
  await setupCodex('login',signal,deps)
  assert.deepEqual(events,['initialize','account/read','close'])
})
test('Cancelled or failed OAuth does not report success or leak the authorization URL',async()=>{
  const {deps,events}=fixture({present:true,authorized:false})
  await assert.rejects(setupCodex('login',signal,deps),/ログインできませんでした/)
  deps.open=async()=>{throw Error(url)}
  await assert.rejects(setupCodex('login',signal,deps),/認証画面を開けません/)
  assert.deepEqual(events.slice(-2),['account/login/cancel','close'])
  await assert.rejects(setupCodex('login',AbortSignal.abort(),deps),{name:'AbortError'})
})
test('Only official HTTPS authentication and the local Codex callback can be opened',()=>{
  assert.equal(authorizationUrl(url),url)
  for(const value of [url.replace('https','http'),url.replace('localhost','example.org'),
    url.replace('auth.openai.com','auth.openai.com.example.org'),url.replace('1455',''),url.replace('callback','file')]){
    assert.throws(()=>authorizationUrl(value))
  }
})
test('Local setup endpoint rejects untrusted callers and caller-supplied commands',async()=>{
  const calls=[]
  const handle=tutorMiddleware(undefined,undefined,undefined,async action=>{
    calls.push(action)
    return {installed:true,managed:false,loggedIn:false}
  })
  const headers={host:'127.0.0.1:5173',origin:'http://127.0.0.1:5173','content-type':'application/json','x-ap-note':'study','sec-fetch-site':'same-origin'}
  async function post(body,override){
    const req=Object.assign(Readable.from([JSON.stringify(body)]),{
      url:'/api/ap-tutor/setup',method:'POST',headers:{...headers,...override},
      socket:{localPort:5173,remoteAddress:'127.0.0.1'}
    })
    const res=Object.assign(new EventEmitter(),{writeHead(code){this.code=code;return this},end(){}})
    await handle(req,res)
    return res.code
  }
  assert.equal(await post({action:'install'},{origin:'https://example.org'}),403)
  for(const body of [{action:'install',url},{action:'login',command:'codex'},{action:'logout'},null]){
    assert.equal(await post(body),400)
  }
  assert.equal(await post({action:'inspect'}),200)
  assert.deepEqual(calls,['inspect'])
})
