import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {lstat,readFile} from 'node:fs/promises'
import path from 'node:path'

const execute=promisify(execFile)
const timeout=15*60*1000
const knownVersion=/^\d+\.\d+\.\d+$/
const windowsName='AP-Note-Windows-x64.exe'
const linuxNames={deb:'AP-Note-Linux-amd64.deb',rpm:'AP-Note-Linux-x86_64.rpm'}
const linuxExecutable='/opt/ap-note/APNote'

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

export function linuxInstallCommand(kind,file){
  if(typeof file!=='string'||!path.posix.isAbsolute(file)||!['deb','rpm'].includes(kind))
    throw new Error('Linuxパッケージの種類を確認できません。')
  const manager=kind==='deb'?'/usr/bin/apt-get':'/usr/bin/dnf'
  const args=kind==='deb'?['install','--yes','--no-install-recommends',file]:['install','--assumeyes',file]
  return {command:'/usr/bin/pkexec',args:[manager,...args]}
}

async function windowsInstall({file,executable,version},{run:command=run}={}){
  requireVersion(version)
  if(process.platform!=='win32')throw new Error('Windows版の更新はWindows上で実行してください。')
  await requirePackage(file,windowsName)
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

async function owner(command,args,runCommand=run){
  try{return await runCommand(command,args)}catch{return ''}
}

export async function linuxPackage(runCommand=run){
  if(process.platform!=='linux')throw new Error('Linux版の更新はLinux上で実行してください。')
  const info=await lstat(linuxExecutable)
  if(!info.isFile()||info.isSymbolicLink())throw new Error('インストール済みアプリを確認できません。')
  const [deb,rpm]=await Promise.all([
    owner('/usr/bin/dpkg-query',['--search',linuxExecutable],runCommand),
    owner('/usr/bin/rpm',['-qf','--qf','%{NAME}',linuxExecutable],runCommand),
  ])
  const hasDeb=deb.split(/\r?\n/).some(line=>line==='ap-note: '+linuxExecutable)
  const hasRpm=rpm==='ap-note'
  if(hasDeb===hasRpm)throw new Error('DEB または RPM のインストール情報を確認できません。')
  return hasDeb?'deb':'rpm'
}

async function linuxInstall({file,executable,version},{run:command=run,elevate=run,packageType}={}){
  requireVersion(version)
  if(process.platform!=='linux')throw new Error('Linux版の更新はLinux上で実行してください。')
  if(typeof executable!=='string'||path.resolve(executable)!==linuxExecutable)
    throw new Error('インストール済みアプリを確認できません。')
  const kind=packageType??await linuxPackage(command)
  if(!['deb','rpm'].includes(kind))throw new Error('Linuxパッケージの種類を確認できません。')
  await requirePackage(file,linuxNames[kind])

  let name,installedVersion
  if(kind==='deb'){
    name=await command('/usr/bin/dpkg-deb',['--field',file,'Package'])
    installedVersion=await command('/usr/bin/dpkg-deb',['--field',file,'Version'])
    const arch=await command('/usr/bin/dpkg-deb',['--field',file,'Architecture'])
    if(arch!=='amd64')throw new Error('このLinuxパッケージのCPUを確認できません。')
  }else{
    name=await command('/usr/bin/rpm',['-qp','--qf','%{NAME}',file])
    installedVersion=await command('/usr/bin/rpm',['-qp','--qf','%{VERSION}',file])
    const arch=await command('/usr/bin/rpm',['-qp','--qf','%{ARCH}',file])
    if(arch!=='x86_64')throw new Error('このLinuxパッケージのCPUを確認できません。')
  }
  if(name!=='ap-note'||installedVersion!==version)throw new Error('アプリ用の更新ファイルとして確認できません。')

  // pkexec asks Polkit for explicit desktop authorization before package changes.
  const invocation=linuxInstallCommand(kind,file)
  await elevate(invocation.command,invocation.args)
  const reported=kind==='deb'
    ?await command('/usr/bin/dpkg-query',['--show','--showformat=${Version}','ap-note'])
    :await command('/usr/bin/rpm',['-q','--qf','%{VERSION}','ap-note'])
  if(reported!==version)throw new Error('Linuxパッケージの更新を確認できません。')
  return {version,package:kind}
}

export async function installWindows(input,dependencies){return windowsInstall(input,dependencies)}
export async function installLinux(input,dependencies){return linuxInstall(input,dependencies)}
