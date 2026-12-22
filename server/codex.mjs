import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'

export class TutorError extends Error {}
const unavailable = 'ChatGPT の利用枠を確認できません。Codex CLI のログイン状態とネット接続をご確認ください。'

// Do not inherit API keys, provider endpoints, or the parent agent's session.
export function cliEnv(env = process.env) {
  return {PATH:env.PATH, HOME:env.HOME, TMPDIR:env.TMPDIR, LANG:'en_US.UTF-8'}
}

export function checkAllowance(account, limits) {
  if (account?.type !== 'chatgpt') throw new TutorError('Codex CLI に ChatGPT でログインしてください。API キーでは利用できません。')
  if (!limits || !['free','go','plus','pro','prolite','promax'].includes(limits.planType)
    || limits.credits?.hasCredits !== false || limits.credits?.unlimited !== false
    || limits.individualLimit != null) {
    throw new TutorError('追加課金を避けるため、個人のプラン内利用枠のみで使えることを確認できない場合は実行しません。')
  }
  const windows = [limits.primary, limits.secondary].filter(Boolean)
  if (!windows.length || windows.some(w=>!Number.isFinite(w.usedPercent) || w.usedPercent<0)) throw new TutorError(unavailable)
  if (limits.rateLimitReachedType || limits.spendControlReached || windows.some(w=>w.usedPercent>=98)) {
    throw new TutorError('ChatGPT の利用枠が残りわずか、または上限です。枠が回復してからお試しください。')
  }
}

function connectAppServer(cwd,signal) {
  const proc=spawn('codex',['app-server','--stdio'],{
    env:cliEnv(),cwd,timeout:15000,signal,stdio:['pipe','pipe','ignore']
  })
  // Requests are sequential. Notifications can arrive between replies.
  const lines=createInterface({input:proc.stdout})
  const replies=lines[Symbol.asyncIterator]()
  proc.on('error',()=>lines.close())
  proc.stdin.on('error',()=>lines.close())
  let nextId=0
  function send(method,params,id){
    signal.throwIfAborted()
    proc.stdin.write(JSON.stringify({method,params,id})+'\n')
  }
  return {
    async request(method,params={}){
      const id=++nextId
      send(method,params,id)
      while(true){
        const line=await replies.next()
        if(line.done)throw new TutorError(unavailable)
        const message=JSON.parse(line.value)
        if(message.id!==id)continue
        if(message.error)throw new TutorError(unavailable)
        return message.result
      }
    },
    notify(method,params={}){send(method,params)},
    close(){
      proc.stdin.end()
      if(signal.aborted)proc.kill()
    }
  }
}

async function withAppServer(cwd,signal,createClient,run) {
  const client=createClient(cwd,signal)
  try{
    await client.request('initialize',{clientInfo:{name:'ap_note',title:'AP 演習ノート',version:'1.0.0'}})
    client.notify('initialized',{})
    return await run(client)
  }finally{client.close()}
}

const modelIdPattern=/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/
const effortPattern=/^[a-z][a-z0-9_-]{0,31}$/

export function normalizeModels(models) {
  if(!Array.isArray(models))throw new TutorError(unavailable)
  return models.flatMap(model=>{
    const id=model?.id
    if(typeof id!=='string'||!modelIdPattern.test(id)||model.model!==id||model.hidden===true||
      !Array.isArray(model.inputModalities)||!model.inputModalities.includes('image')||
      typeof model.displayName!=='string'||!model.displayName.trim())return []
    const efforts=[...new Set((Array.isArray(model.supportedReasoningEfforts)?model.supportedReasoningEfforts:[])
      .map(item=>item?.reasoningEffort).filter(value=>typeof value==='string'&&effortPattern.test(value)))]
    const defaultEffort=model.defaultReasoningEffort
    if(!efforts.length||!efforts.includes(defaultEffort))return []
    return [{id,name:model.displayName,efforts,defaultEffort,isDefault:model.isDefault===true}]
  })
}

async function readModelCatalog(client) {
  const models=[]
  const cursors=new Set()
  let cursor
  do{
    const params={limit:100,includeHidden:false,...(cursor?{cursor}:{})}
    const page=await client.request('model/list',params)
    if(!Array.isArray(page?.data))throw new TutorError(unavailable)
    models.push(...page.data)
    cursor=page.nextCursor
    if(cursor){
      if(typeof cursor!=='string'||cursors.has(cursor))throw new TutorError(unavailable)
      cursors.add(cursor)
    }
  }while(cursor)
  return normalizeModels(models)
}

async function verifyAccount(client) {
  const {account}=await client.request('account/read',{refreshToken:false})
  if(account?.type!=='chatgpt')checkAllowance(account)
  const limits=await client.request('account/rateLimits/read',{})
  checkAllowance(account,limits?.rateLimits)
}

export function preflight(cwd,signal,createClient=connectAppServer) {
  return withAppServer(cwd,signal,createClient,verifyAccount)
}

// Verify both the allowance and the model in the same process before rendering pages.
export function preflightWithModels(cwd,signal,createClient=connectAppServer) {
  return withAppServer(cwd,signal,createClient,async client=>{
    await verifyAccount(client)
    return readModelCatalog(client)
  })
}

// The settings picker only needs model metadata.
export async function listModels(cwd,signal,createClient=connectAppServer) {
  try{
    const models=await withAppServer(cwd,signal,createClient,readModelCatalog)
    if(models.length)return models
  }catch{
    signal.throwIfAborted()
  }
  throw new TutorError('画像に対応するモデルを取得できません。Codex CLI のログイン状態と接続をご確認ください。')
}

export function buildExecArgs(schemaFile,images,model,effort) {
  if(typeof model!=='string'||!modelIdPattern.test(model)||typeof effort!=='string'||!effortPattern.test(effort)){
    throw new TutorError('設定 → AI連携でモデルと推論強度を選び直してください。')
  }
  return ['exec','--ignore-user-config','--ignore-rules','--skip-git-repo-check',
    '--ephemeral','--sandbox','read-only','--no-subagents','--color','never',
    ...['shell_tool','apps','plugins','computer_use','hooks','multi_agent_v2'].flatMap(name=>['--disable',name]),
    '--model',model,'-c','forced_login_method="chatgpt"','-c','model_provider="openai"',
    '-c','web_search="disabled"','-c',`model_reasoning_effort="${effort}"`,
    '--output-schema',schemaFile,...images.flatMap(image=>['--image',image]),'-']
}

export function execTimeout(effort) {
  if(['xhigh','max','ultra','persistent'].includes(effort))return 600000
  if(effort==='medium'||effort==='high')return 300000
  return 150000
}

export async function askCodex(cwd, prompt, schema, images, signal, selection) {
  const file=join(cwd,'output.schema.json')
  await writeFile(file,JSON.stringify(schema))
  const args=buildExecArgs(file,images,selection?.model,selection?.effort)
  const proc=spawn('codex',args,{env:cliEnv(),cwd,signal,timeout:execTimeout(selection.effort),stdio:['pipe','pipe','ignore']})
  let result=''
  proc.stdin.on('error',()=>{})
  proc.stdout.setEncoding('utf8').on('data',chunk=>{
    result+=chunk
    if (result.length>128000) proc.kill()
  })
  const exit=new Promise((resolve,reject)=>{
    proc.once('error',reject)
    proc.once('close',resolve)
  })
  proc.stdin.end(prompt)
  if (await exit !== 0) throw new TutorError('Codex の応答を取得できません。ログイン、利用上限、接続を確認してからもう一度お試しください。')
  return JSON.parse(result)
}
