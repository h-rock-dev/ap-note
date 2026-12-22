import {mkdir} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('..',import.meta.url))
const dir=join(root,'.launcher')

async function install(){
  if(process.platform==='darwin'){
    execFileSync('/bin/bash',['scripts/create-macos-launcher.sh'],{cwd:root,stdio:'inherit'})
    return
  }
  const windows=process.platform==='win32'
  if(!windows&&process.platform!=='linux')throw new Error('macOS、Windows、Linux に対応しています。')
  const icon=join(root,'scripts','icons',windows?'ap-note.ico':'ap-note.png')
  await mkdir(dir,{recursive:true})
  const options={root,dir,icon,node:process.execPath}
  if(windows){
    const {installWindows}=await import('./install-windows.mjs')
    await installWindows(options)
    console.log('スタートメニューに「AP 演習ノート」を追加しました。')
  }else{
    const {installLinux}=await import('./install-linux.mjs')
    await installLinux(options)
    console.log('アプリ一覧に「AP 演習ノート」を追加しました。')
  }
}

install().catch(error=>{
  console.error('起動アプリを作成できませんでした。',error.message)
  process.exitCode=1
})
