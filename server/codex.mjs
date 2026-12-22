import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {existsSync} from 'node:fs'
import {writeFile} from 'node:fs/promises'
import path from 'node:path'
import {managedCodexPath} from './codex-install.mjs'
import manifest from '../package.json' with {type:'json'}

export class TutorError extends Error {}
const unavailable = 'ChatGPT の利用枠を確認できません。Codex CLI のログイン状態とネット接続をご確認ください。'

const own = (env, name) => {
  const key = Object.keys(env).find(item => item.toLowerCase() === name.toLowerCase())
  return key === undefined ? undefined : env[key]
}

// Keep the CLI's account files, temp directory and OS runtime available while
// excluding API keys, proxy overrides and the parent application's session.
export function cliEnv(env = process.env, platform = process.platform) {
  const result = {}
  const names = platform === 'win32'
    ? ['PATH','HOME','USERPROFILE','APPDATA','LOCALAPPDATA','TMP','TEMP','HOMEDRIVE','HOMEPATH',
      'SYSTEMROOT','WINDIR','SYSTEMDRIVE','COMSPEC','PATHEXT','LANG']
    : ['PATH','HOME','TMPDIR','LANG']
  for (const name of names) {
    const value = own(env, name)
    if (typeof value === 'string' && value) result[name] = value
  }
  if (!result.HOME && result.USERPROFILE) result.HOME = result.USERPROFILE
  // A desktop session may not have loaded the shell profile for nvm.
  if(platform===process.platform && env===process.env && platform!=='win32'){
    result.PATH=[path.dirname(process.execPath),result.PATH].filter(Boolean).join(path.delimiter)
  }
  return result
}

function candidateDirs(env, platform, nodePath, pathApi) {
  const result = (own(env, 'PATH') || '').split(pathApi.delimiter).filter(Boolean)
  const add = value => { if (value && !result.includes(value)) result.push(value) }
  const home = own(env, 'HOME') || own(env, 'USERPROFILE')
  const prefix = own(env, 'NPM_CONFIG_PREFIX')
  if (platform === 'win32') {
    add(prefix)
    add(own(env, 'APPDATA') && pathApi.join(own(env, 'APPDATA'), 'npm'))
    add(own(env, 'LOCALAPPDATA') && pathApi.join(own(env, 'LOCALAPPDATA'), 'Programs', 'Codex'))
    add(home && pathApi.join(home, 'AppData', 'Roaming', 'npm'))
  } else {
    add(prefix && pathApi.join(prefix, 'bin'))
    add(home && pathApi.join(home, '.local', 'bin'))
    add(home && pathApi.join(home, '.npm-global', 'bin'))
    add(home && pathApi.join(home, '.npm', 'bin'))
    if (platform === 'darwin') {
      add('/opt/homebrew/bin')
      add('/usr/local/bin')
    } else if (platform === 'linux') {
      add('/usr/local/bin')
      add('/usr/bin')
    }
  }
  if (nodePath) add(pathApi.dirname(nodePath))
  return result.filter(directory=>pathApi.isAbsolute(directory))
}

// Windows npm installs a .cmd shim that cannot be spawned with shell:false.
// Run the actual package entry point with this process's known Node executable.
export function resolveCodex(env = process.env, platform = process.platform, nodePath = process.execPath, exists = existsSync) {
  if(env===process.env&&platform===process.platform){
    const command=managedCodexPath()
    if(command&&exists(command))return {command,args:[]}
  }
  const pathApi = platform === 'win32' ? path.win32 : path.posix
  for (const directory of candidateDirs(env, platform, nodePath, pathApi)) {
    const command=pathApi.join(directory,platform==='win32'?'codex.exe':'codex')
    if(exists(command))return {command,args:[]}
    if(platform==='win32'){
      const entry=pathApi.join(directory,'node_modules','@openai','codex','bin','codex.js')
      if(exists(entry))return {command:nodePath,args:[entry]}
    }
  }
  throw new TutorError('Codex CLI が見つかりません。設定 → AI連携でインストールしてください。')
}

export function checkAllowance(account, limits) {
  if (account?.type !== 'chatgpt') throw new TutorError('設定 → AI連携で ChatGPT にログインしてください。API キーでは利用できません。')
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

function connectAppServer(cwd,signal,timeout=15000) {
  const cli=resolveCodex()
  const proc=spawn(cli.command,[...cli.args,'app-server','--stdio'],{
    env:cliEnv(),cwd,timeout,signal,stdio:['pipe','pipe','ignore'],shell:false,windowsHide:true
  })
  const closed=new Promise(resolve=>proc.once('close',resolve))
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
  async function readMessage(){
    const line=await replies.next()
    if(line.done)throw new TutorError(unavailable)
    return JSON.parse(line.value)
  }
  return {
    async request(method,params={}){
      const id=++nextId
      send(method,params,id)
      while(true){
        const message=await readMessage()
        if(message.id!==id)continue
        if(message.error)throw new TutorError(unavailable)
        return message.result
      }
    },
    async waitForLogin(loginId){
      while(true){
        const message=await readMessage()
        if(message.method==='account/login/completed'&&message.params?.loginId===loginId)
          return message.params.success===true
      }
    },
    notify(method,params={}){send(method,params)},
    async close(){
      // Windows locks the working directory until the CLI has actually exited.
      proc.stdin.end()
      const force=setTimeout(()=>proc.kill('SIGKILL'),3000).unref()
      try{await closed}finally{clearTimeout(force)}
    }
  }
}

export async function withAppServer(cwd,signal,createClient=connectAppServer,run,timeout) {
  const client=createClient(cwd,signal,timeout)
  try{
    await client.request('initialize',{clientInfo:{name:'ap_note',title:'AP 演習ノート',version:manifest.version}})
    client.notify('initialized',{})
    return await run(client)
  }finally{await client.close()}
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
  const file=path.join(cwd,'output.schema.json')
  await writeFile(file,JSON.stringify(schema))
  const args=buildExecArgs(file,images,selection?.model,selection?.effort)
  const cli=resolveCodex()
  const proc=spawn(cli.command,[...cli.args,...args],{
    env:cliEnv(),cwd,signal,timeout:execTimeout(selection.effort),stdio:['pipe','pipe','ignore'],shell:false,windowsHide:true
  })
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
