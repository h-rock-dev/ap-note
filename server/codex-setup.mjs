import {desktopTarget} from './platform.mjs'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {resolveCodex,withAppServer,TutorError} from './codex.mjs'
import {installCodex,managedCodexPath} from './codex-install.mjs'

const loginTimeout=5*60_000
const loginError='ChatGPT にログインできませんでした。もう一度ログインしてください。'

// The browser returns to the CLI's own loopback listener. No password,
// OAuth URL, authorization code or account details are sent to the renderer.
export function authorizationUrl(value){
  const url=new URL(value)
  const callback=new URL(url.searchParams.get('redirect_uri'))
  if(!['https://auth.openai.com','https://chatgpt.com'].includes(url.origin)||
     url.username||url.password||callback.protocol!=='http:'||
     !['localhost','127.0.0.1'].includes(callback.hostname)||!callback.port||
     callback.username||callback.password||callback.pathname!=='/auth/callback'){
    throw new TutorError('Codex の認証先を確認できません。')
  }
  return url.href
}

async function openBrowser(url){
  desktopTarget()
  const [exe,...args]=process.platform==='darwin'?['/usr/bin/open',url]:
    [join(process.env.SystemRoot,'System32','rundll32.exe'),'url.dll,FileProtocolHandler',url]
  const browser=spawn(exe,args,{shell:false,windowsHide:true,stdio:'ignore'})
  await once(browser,'spawn')
  browser.unref()
}

const signedIn=async client=>(await client.request('account/read',{refreshToken:false}))?.account?.type==='chatgpt'

async function signIn(client,open,signal){
  const pending=await client.request('account/login/start',{type:'chatgpt'})
  if(!pending?.loginId||pending.type!=='chatgpt')throw new TutorError(loginError)
  try{
    signal.throwIfAborted()
    await open(authorizationUrl(pending.authUrl))
  }catch{
    if(!signal.aborted)await client.request('account/login/cancel',{loginId:pending.loginId}).catch(()=>{})
    throw new TutorError('認証画面を開けませんでした。既定のブラウザを確認してください。')
  }
  if(!await client.waitForLogin(pending.loginId)||!await signedIn(client))throw new TutorError(loginError)
}

export async function setupCodex(action,signal,{
  resolve=resolveCodex, install=installCodex, open=openBrowser, createClient,
}={}){
  signal.throwIfAborted()
  if(action==='install'){
    try{await install(signal)}
    catch{throw new TutorError('Codex CLI をインストールできませんでした。ネット接続とディスクの空き容量を確認して再試行してください。')}
  }
  let cli
  try{cli=resolve()}catch{
    if(action==='inspect')return {installed:false,loggedIn:false,managed:false}
    throw new TutorError('Codex CLI をインストールしてからログインしてください。')
  }

  const cwd=await mkdtemp(join(tmpdir(),'ap-note-setup-'))
  const login=action==='login'
  const timeout=AbortSignal.timeout(login?loginTimeout:15000)
  const control=AbortSignal.any([signal,timeout])
  try{
    return await withAppServer(cwd,control,createClient,async client=>{
      let loggedIn=await signedIn(client)
      if(login&&!loggedIn){
        await signIn(client,open,control)
        loggedIn=true
      }
      return {installed:true,loggedIn,managed:cli.command===managedCodexPath()}
    },login?loginTimeout+1000:15000)
  }catch(error){
    if(login&&timeout.aborted)throw new TutorError('ログインの待ち時間を過ぎました。もう一度お試しください。')
    if(login&&error instanceof TutorError)throw error
    throw new TutorError(login?loginError:'Codex CLI の状態を確認できませんでした。')
  }finally{await rm(cwd,{recursive:true,force:true,maxRetries:5})}
}
