import {execFileSync} from 'node:child_process'
import {access,lstat,mkdtemp,realpath,rename,rm,rmdir} from 'node:fs/promises'
import {constants as fsConstants} from 'node:fs'
import {homedir,tmpdir} from 'node:os'
import {basename,dirname,isAbsolute,join,resolve} from 'node:path'

const bundleName='AP 演習ノート.app'
const bundleIdentifier='jp.hrockdev.ap-note'
const hdiutil='/usr/bin/hdiutil'
const codesign='/usr/bin/codesign'
const ditto='/usr/bin/ditto'
const plutil='/usr/bin/plutil'
const versionPattern=/^\d+\.\d+\.\d+$/
const commandOptions={encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:180000,maxBuffer:2*1024*1024}

function run(file,args){
  try{return execFileSync(file,args,commandOptions).trim()}
  catch{throw new Error('Mac版の更新ファイルを確認できません。もう一度お試しください。')}
}

function bundleInfo(bundlePath){
  const infoPath=join(bundlePath,'Contents','Info.plist')
  const info=JSON.parse(run(plutil,['-convert','json','-o','-',infoPath]))
  if(info.CFBundlePackageType!=='APPL'||info.CFBundleIdentifier!==bundleIdentifier||
     info.CFBundleName!=='AP 演習ノート'||typeof info.CFBundleExecutable!=='string'||
     basename(info.CFBundleExecutable)!==info.CFBundleExecutable||!versionPattern.test(info.CFBundleShortVersionString||'')||
     info.CFBundleVersion!==info.CFBundleShortVersionString){
    throw new Error('AP 演習ノートのアプリケーション情報が一致しません。')
  }
  return {version:info.CFBundleShortVersionString,executable:info.CFBundleExecutable}
}

function verifySignature(bundlePath){
  try{execFileSync(codesign,['--verify','--deep','--strict',bundlePath],{stdio:'ignore',timeout:120000})}
  catch{throw new Error('Mac版のアプリ署名を確認できません。')}
}

function allowedApplicationRoots(extra=[]){
  return [...new Set(['/Applications',join(homedir(),'Applications'),...extra].map(path=>resolve(path)))]
}

async function installedApplication(executable,roots){
  if(process.platform!=='darwin'||typeof executable!=='string'||!executable||!isAbsolute(executable)){
    throw new Error('このMac版アプリの保存場所からは更新できません。')
  }
  const binary=resolve(executable)
  if(basename(dirname(binary))!=='MacOS'||basename(dirname(dirname(binary)))!=='Contents'||
     basename(dirname(dirname(dirname(binary))))!==bundleName){
    throw new Error('AP 演習ノートの起動ファイルを確認できません。')
  }
  const appPath=dirname(dirname(dirname(binary)))
  const parent=dirname(appPath)
  if(!roots.includes(parent))throw new Error('アプリケーションフォルダーからの更新に対応していません。')
  const parentInfo=await lstat(parent)
  if(!parentInfo.isDirectory()||parentInfo.isSymbolicLink())throw new Error('アプリケーションフォルダーを確認できません。')
  const actualParent=await realpath(parent)
  const validRoots=await Promise.all(roots.map(path=>realpath(path).catch(()=>'')))
  if(!validRoots.includes(actualParent))throw new Error('アプリケーションフォルダーを確認できません。')
  await access(parent,fsConstants.W_OK|fsConstants.X_OK).catch(()=>{throw new Error('アプリケーションフォルダーへ書き込めません。アプリをユーザーのApplicationsフォルダーへ移して再試行してください。')})
  const appInfo=await lstat(appPath)
  if(!appInfo.isDirectory()||appInfo.isSymbolicLink())throw new Error('インストール済みアプリを確認できません。')
  const info=bundleInfo(appPath)
  if(binary!==join(appPath,'Contents','MacOS',info.executable))throw new Error('AP 演習ノートの起動ファイルを確認できません。')
  await access(binary,fsConstants.X_OK).catch(()=>{throw new Error('AP 演習ノートの起動ファイルを開けません。')})
  verifySignature(appPath)
  return {appPath,parent,info}
}

export function preflightMac(executable,options={}){
  return installedApplication(executable,allowedApplicationRoots(options.applicationRoots||[]))
    .then(app=>({supported:true,appPath:app.appPath,version:app.info.version}))
    .catch(error=>({supported:false,reason:error.message}))
}

function compareVersions(left,right){
  const a=left.split('.').map(Number)
  const b=right.split('.').map(Number)
  for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]-b[i]
  return 0
}

async function verifyApp(bundlePath,expectedVersion){
  const info=bundleInfo(bundlePath)
  if(info.version!==expectedVersion)throw new Error('Mac版の更新バージョンが一致しません。')
  const executable=join(bundlePath,'Contents','MacOS',info.executable)
  const binary=await lstat(executable).catch(()=>null)
  if(!binary?.isFile()||binary.isSymbolicLink())throw new Error('Mac版の実行ファイルが見つかりません。')
  await access(executable,fsConstants.X_OK).catch(()=>{throw new Error('Mac版の実行ファイルを開けません。')})
  verifySignature(bundlePath)
}

export async function installMac({file,executable,version},options={}){
  if(typeof file!=='string'||!isAbsolute(file)||typeof version!=='string'||!versionPattern.test(version)){
    throw new Error('Mac版の更新情報を確認できません。')
  }
  const installed=await installedApplication(executable,allowedApplicationRoots(options.applicationRoots||[]))
  if(compareVersions(version,installed.info.version)<=0)throw new Error('新しいMac版アプリではありません。')
  const archive=resolve(file)
  const archiveInfo=await lstat(archive).catch(()=>null)
  if(!archiveInfo?.isFile()||archiveInfo.isSymbolicLink()){
    throw new Error('Mac版の更新ファイルを確認できません。')
  }
  const work=await mkdtemp(join(installed.parent,'.ap-note-update-'))
  const stage=join(work,bundleName)
  const backup=join(work,'previous.app')
  let mount
  let mounted=false
  let preserveWork=false
  let replaced=false
  try{
    mount=await mkdtemp(join(tmpdir(),'ap-note-update-mount-'))
    try{
      execFileSync(hdiutil,['attach','-readonly','-nobrowse','-noautoopen','-mountpoint',mount,archive],{stdio:'ignore',timeout:120000})
      mounted=true
    }catch{throw new Error('Mac版の更新イメージを開けません。')}
    const source=join(mount,bundleName)
    const sourceInfo=await lstat(source).catch(()=>null)
    if(!sourceInfo?.isDirectory()||sourceInfo.isSymbolicLink())throw new Error('更新イメージにアプリがありません。')
    await verifyApp(source,version)
    try{execFileSync(ditto,['--rsrc','--extattr',source,stage],{stdio:'ignore',timeout:900000})}
    catch{throw new Error('Mac版アプリを準備できません。空き容量を確認して再試行してください。')}
    await verifyApp(stage,version)
    try{execFileSync(hdiutil,['detach',mount],{stdio:'ignore',timeout:120000});mounted=false}
    catch{throw new Error('Mac版の更新イメージを閉じられません。')}

    await rename(installed.appPath,backup)
    try{
      await rename(stage,installed.appPath)
      replaced=true
      await verifyApp(installed.appPath,version)
    }catch(error){
      try{
        if(replaced)await rm(installed.appPath,{recursive:true,force:true})
        await rename(backup,installed.appPath)
        replaced=false
      }catch{
        preserveWork=true
        throw new Error('Mac版アプリの更新と復元に失敗しました。元のアプリは「'+backup+'」に残っています。')
      }
      if(error instanceof Error&&error.message.includes('確認できません'))throw error
      throw new Error('新しいMac版アプリを配置できませんでした。元のアプリを復元しました。')
    }
    await rm(backup,{recursive:true,force:true}).catch(()=>{preserveWork=true})
    return {updated:true,version,appPath:installed.appPath}
  }catch(error){
    if(error instanceof Error)throw error
    throw new Error('Mac版の更新に失敗しました。')
  }finally{
    if(mounted&&mount){
      try{execFileSync(hdiutil,['detach',mount],{stdio:'ignore',timeout:120000})}
      catch{}
    }
    if(mount)await rmdir(mount).catch(()=>{})
    if(!preserveWork)await rm(work,{recursive:true,force:true}).catch(()=>{})
  }
}
