import {desktopTarget} from '../../server/platform.mjs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {lstat,readFile} from 'node:fs/promises'
import path from 'node:path'

const execute=promisify(execFile)
const timeout=15*60*1000
const knownVersion=/^\d+\.\d+\.\d+$/

async function run(command,args){
  const result=await execute(command,args,{encoding:'utf8',windowsHide:true,timeout,maxBuffer:8*1024*1024,shell:false})
  return result.stdout.trim()
}

function requireVersion(version){
  if(typeof version!=='string'||!knownVersion.test(version))throw new Error('アップデートのバージョンを確認できません。')
}

async function requirePackage(file,name){
  if(typeof file!=='string'||!path.isAbsolute(file)||path.basename(file)!==name)
    throw new Error('アップデートファイルを確認できません。')
  const info=await lstat(file)
  if(!info.isFile()||info.isSymbolicLink()||info.size<=0||info.size>500*1024*1024)
    throw new Error('アップデートファイルの状態を確認できません。')
}

export function registryInstallPath(value){
  const text=value.trim()
  const match=text.match(/^\s*InstallLocation\s+REG_SZ\s+(.+?)\s*$/im)
  const candidate=(match?.[1]??text).trim()
  if(!path.win32.isAbsolute(candidate)||/[\r\n]/.test(candidate))
    throw new Error('現在のインストール先を確認できません。')
  return path.win32.resolve(candidate)
}

export function sameWindowsPath(a,b){return path.win32.resolve(a).toLowerCase()===path.win32.resolve(b).toLowerCase()}

export async function installWindows({file,executable,version},{run:command=run}={}){
  requireVersion(version)
  if(process.platform!=='win32')throw new Error('Windows版の更新はWindows上で実行してください。')
  await requirePackage(file,desktopTarget().installer)
  if(typeof executable!=='string'||!path.win32.isAbsolute(executable)||path.win32.basename(executable).toLowerCase()!=='apnote.exe')
    throw new Error('インストール済みアプリを確認できません。')
  const install=path.win32.dirname(path.win32.resolve(executable))
  const powershell=path.win32.join(process.env.SystemRoot||'C:\\Windows',
    'System32','WindowsPowerShell','v1.0','powershell.exe')
  const query="[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false);(Get-ItemPropertyValue -LiteralPath 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\APNote' -Name 'InstallLocation')"
  const actual=registryInstallPath(await command(powershell,['-NoLogo','-NoProfile','-NonInteractive','-Command',query]))
  if(!sameWindowsPath(install,actual))throw new Error('更新先がインストール済みアプリと一致しません。')
  const metadataPath=path.win32.join(install,'resources','app','package.json')
  const markerPath=path.win32.join(install,'APNote.install')
  const current=JSON.parse(await readFile(metadataPath,'utf8'))
  const marker=(await readFile(markerPath,'utf8')).trim()
  if(!knownVersion.test(current.version)||marker!==current.version)throw new Error('インストール済みアプリのバージョンを確認できません。')
  await command(file,['/S'])
  const updated=JSON.parse(await readFile(metadataPath,'utf8'))
  const updatedMarker=(await readFile(markerPath,'utf8')).trim()
  if(updated.version!==version||updatedMarker!==version)throw new Error('更新を完了できませんでした。')
  return {version}
}
