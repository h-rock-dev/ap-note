import {desktopTarget} from '../server/platform.mjs'
import {mkdir} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('..',import.meta.url))
const dir=join(root,'.launcher')

async function install(){
  desktopTarget()
  if(process.platform==='darwin'){
    execFileSync('/bin/bash',['scripts/create-macos-launcher.sh'],{cwd:root,stdio:'inherit'})
    return
  }
  const icon=join(root,'scripts','icons','ap-note.ico')
  await mkdir(dir,{recursive:true})
  const {installWindows}=await import('./install-windows.mjs')
  await installWindows({root,dir,icon,node:process.execPath})
  console.log('スタートメニューに「AP 演習ノート」を追加しました。')
}

install().catch(error=>{
  console.error('起動アプリを作成できませんでした。',error.message)
  process.exitCode=1
})
