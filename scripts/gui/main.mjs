import {app,BrowserWindow,dialog,ipcMain,Menu,session,shell} from 'electron'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {join} from 'node:path'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {linkKind,origin} from './links.mjs'
import {createUpdates,failedMessage} from './updates.mjs'
import {isApplying,launchUpdate} from './update-worker.mjs'

const root=app.getAppPath()
const smoke=process.env.AP_NOTE_LAUNCHER_QUIT_AFTER_READY==='1'&&process.env.AP_NOTE_LAUNCHER_NO_BROWSER==='1'
const profile=smoke?mkdtempSync(join(tmpdir(),'ap-note-check-')):null
if(profile)app.setPath('userData',profile)
const webPreferences={nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true}
const mac=process.platform==='darwin'
let main,child,quitting=false,code=0
let updates,updateDirectory,apply=false,restart=false

async function exitApp(){
  if(apply&&code===0){
    try{await launchUpdate({directory:updateDirectory,root,version:app.getVersion(),restart})}
    catch{dialog.showErrorBox('AP 演習ノート',failedMessage)}
  }
  app.exit(code)
}

function shutdown(status=0){
  if(quitting)return
  quitting=true
  code=status
  apply=updates?.stop(restart)??false
  if(!child)return void exitApp()
  child.stdin.end()
  // Only the Node process we created belongs to this window.
  setTimeout(()=>child?.kill(),5000).unref()
}

async function registerUpdates(){
  updateDirectory=join(app.getPath('userData'),'updates')
  if(await isApplying(updateDirectory)){
    await dialog.showMessageBox({message:'AP 演習ノートを更新しています。少し待ってから開いてください。'})
    return false
  }
  updates=await createUpdates({directory:updateDirectory,version:app.getVersion(),notify:state=>{
    if(main&&!main.isDestroyed())main.webContents.send('update:changed',state)
  }})
  const handle=(name,action)=>ipcMain.handle('update:'+name,(event,...args)=>{
    const frame=event.senderFrame
    if(!frame||!main||main.isDestroyed()||quitting||event.sender!==main.webContents||
      frame!==main.webContents.mainFrame||frame.origin!==origin||linkKind(frame.url)!=='main'){
      throw Error('アプリの設定画面から操作してください。')
    }
    return action(...args)
  })
  handle('state',()=>updates.state())
  handle('auto',enabled=>updates.setAutomatic(enabled))
  handle('check',()=>{void updates.check(true);return updates.state()})
  handle('restart',()=>{
    if(updates.state().status!=='ready')throw Error('更新の準備ができていません。')
    restart=true
    setImmediate(()=>app.quit())
  })
  return true
}

function protect(contents){
  const restrict=(event,url)=>{
    if(!['main','pdf'].includes(linkKind(url)))event.preventDefault()
  }
  contents.on('will-navigate',restrict)
  contents.on('will-redirect',restrict)
  contents.setWindowOpenHandler(({url})=>{
    const kind=linkKind(url)
    if(kind==='pdf')return {action:'allow',overrideBrowserWindowOptions:{webPreferences,width:980,height:800}}
    if(kind==='external'&&!smoke)shell.openExternal(url).catch(()=>{})
    return {action:'deny'}
  })
}

function report(line){
  if(!main||main.isDestroyed()||quitting)return
  if(smoke)console.log(line)
  const progress=line.match(/取得済み (\d+) \/ (\d+) 件/)
  const ratio=progress?Number(progress[1])/Number(progress[2]):null
  if(ratio!==null)main.setProgressBar(ratio)
  main.webContents.executeJavaScript(
    'document.querySelector("p").textContent='+JSON.stringify(line)+';'+
    (ratio!==null?'document.querySelector("progress").value='+ratio:'')
  ).catch(()=>{})
}

async function failed(reason){
  if(quitting)return
  if(smoke){console.error(reason);return shutdown(1)}
  const {response}=await dialog.showMessageBox(main,{type:'error',message:'AP 演習ノートを開けませんでした。',
    detail:reason,buttons:['再試行','終了'],cancelId:1})
  if(!quitting&&response===0)app.relaunch()
  shutdown(1)
}

async function showNotebook(){
  main.setProgressBar(-1)
  await main.loadURL(origin+'/')
  if(!smoke){updates?.start();return}
  // CI must see the actual React UI inside a sandboxed renderer.
  const ready=await main.webContents.executeJavaScript('new Promise(resolve=>{'+
    'let count=0; const timer=setInterval(()=>{'+
    'if (document.body.innerText.includes("分野から選ぶ") && typeof process==="undefined" && window.apUpdates) { clearInterval(timer);resolve(true) }'+
    'else if (++count>150) { clearInterval(timer);resolve(false) }},100)})')
  if(!ready)throw Error('演習ホームを表示できませんでした。')
  const state=await main.webContents.executeJavaScript('window.apUpdates.state()')
  if(!state.automatic||state.version!==app.getVersion())throw Error('更新設定を確認できませんでした。')
  console.log('AP_NOTE_UPDATER_VERIFIED')
  console.log('AP_NOTE_GUI_VERIFIED')
  shutdown()
}

async function start(){
  if(!await registerUpdates())return shutdown()
  const ses=session.defaultSession
  ses.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false))
  ses.setPermissionCheckHandler(()=>false)
  app.on('web-contents-created',(_event,contents)=>{
    if(contents.getType()==='window')protect(contents)
  })
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac?[{role:'appMenu'}]:[]),{role:'editMenu'},
    {label:'表示',submenu:[{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{role:'togglefullscreen'}]},
    {role:'windowMenu'},
  ]))
  main=new BrowserWindow({width:1340,height:880,minWidth:860,minHeight:600,show:false,
    title:'AP 演習ノート',backgroundColor:'#f5f7fb',autoHideMenuBar:true,
    webPreferences:{...webPreferences,preload:join(root,'scripts','gui','preload.cjs')},
    icon:join(root,'scripts','gui','ap-note.png')})
  main.on('closed',()=>shutdown())
  main.webContents.on('render-process-gone',()=>failed('演習画面の処理が停止しました。'))
  await main.loadFile(join(root,'scripts','gui','startup.html'))
  if(quitting)return
  main.show()
  const exe=join(root,process.platform==='win32'?'node.exe':'node')
  const env={...process.env}
  delete env.NODE_OPTIONS
  delete env.NODE_PATH
  child=spawn(exe,[join(root,'scripts','desktop.mjs')],{cwd:root,env,windowsHide:true,stdio:'pipe'})
  child.stdin.on('error',()=>{})
  let error='',loaded=false
  child.on('error',()=>{error='同梱の起動ファイルを実行できません。再インストールしてください。'})
  child.stderr.setEncoding('utf8').on('data',chunk=>{error=(error+chunk).slice(-1800)})
  child.once('close',()=>{
    child=null
    if(quitting)void exitApp()
    else failed(error||'演習の準備中にローカルサーバーが停止しました。')
  })
  createInterface({input:child.stdout}).on('line',line=>{
    if(quitting||loaded)return
    if(line==='AP_NOTE_READY'||line==='AP_NOTE_REUSED'){
      loaded=true
      showNotebook().catch(error=>failed(error.message))
    }else report(line)
  })
}

if(!app.requestSingleInstanceLock())app.quit()
else{
  app.on('second-instance',()=>{
    if(!main||main.isDestroyed())return
    if(main.isMinimized())main.restore()
    main.show()
    main.focus()
  })
  app.on('before-quit',event=>{event.preventDefault();shutdown()})
  app.on('window-all-closed',()=>shutdown())
  app.on('quit',()=>{
    if(profile)try{rmSync(profile,{recursive:true,force:true,maxRetries:2})}catch{/* Windows can still hold a cache file. */}
  })
  app.whenReady().then(start).catch(error=>failed(error.message))
}
