import {createHash, randomUUID} from 'node:crypto'
import {execFile as runFile} from 'node:child_process'
import {constants} from 'node:fs'
import {access, chmod, lstat, mkdir, readFile, rename, rm, writeFile} from 'node:fs/promises'
import {homedir} from 'node:os'
import {basename, dirname, isAbsolute, join, resolve} from 'node:path'
import {promisify} from 'node:util'

const execFile=promisify(runFile)
const readyMarker='X-APNote-Launcher=true'

function hasControl(value) {
  return /[\u0000-\u001f\u007f]/u.test(value)
}

function escapeExecArgument(value) {
  value=String(value)
  if(hasControl(value))throw new Error('アプリの起動パスに改行などの制御文字は使えません。')
  // Exec quoting is decoded after the desktop entry's string escapes.
  const quoted=value.replace(/["\\$\x60]/g,character=>'\\'+character)
  return '"'+quoted.replaceAll('\\','\\\\').replaceAll('%','%%')+'"'
}

function escapeDesktopValue(value) {
  value=String(value)
  if(hasControl(value))throw new Error('アプリのパスに改行などの制御文字は使えません。')
  return value.replaceAll('\\','\\\\').replaceAll('\n','\\n').replaceAll('\t','\\t')
    .replaceAll('\r','\\r').replaceAll(' ','\\s')
}

function rootKey(root) {
  return createHash('sha256').update(root).digest('hex').slice(0,16)
}

export function buildDesktopEntry({root,launcher,python,node,icon}) {
  root=resolve(root)
  launcher=resolve(launcher)
  python=resolve(python)
  node=resolve(node)
  icon=resolve(icon)
  const exec=[python,launcher,'--root',root,'--node',node,'--icon',icon]
    .map(escapeExecArgument).join(' ')
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Version=1.0',
    'Name=AP 演習ノート',
    'Comment=応用情報技術者試験の過去問を学習します',
    'Exec='+exec,
    'TryExec=python3',
    'Icon='+escapeDesktopValue(icon),
    'Terminal=false',
    'Categories=Education;',
    'StartupNotify=false',
    readyMarker,
    'X-APNote-Project-SHA256='+rootKey(root),
    '',
  ].join('\n')
}

async function fileExists(path) {
  try{
    await access(path,constants.F_OK)
    return true
  }catch(error){
    if(error.code==='ENOENT')return false
    throw error
  }
}

async function writeAtomically(path,bytes) {
  const temp=join(dirname(path),'.'+basename(path)+'.'+randomUUID()+'.tmp')
  try{
    await writeFile(temp,bytes,{flag:'wx',mode:0o644})
    await chmod(temp,0o644)
    await rename(temp,path)
  }finally{await rm(temp,{force:true})}
}

export async function installLinux({
  root,dir,icon,node,
  execFileImpl=execFile,
  platform=process.platform,
  env=process.env,
}) {
  if(platform!=='linux')throw new Error('Linux で起動アプリを作成してください。')
  if(![root,dir,icon,node].every(value=>typeof value==='string'&&isAbsolute(value))) {
    throw new Error('起動アプリのファイルパスが正しくありません。')
  }
  root=resolve(root)
  dir=resolve(dir)
  icon=resolve(icon)
  node=resolve(node)
  if(dir!==resolve(root,'.launcher'))throw new Error('起動アプリはプロジェクト内の .launcher に作成してください。')
  const launcher=join(root,'scripts','launcher-linux.py')
  if(!await fileExists(launcher))throw new Error('Linux用の起動画面 scripts/launcher-linux.py が見つかりません。')
  for(const path of [join(root,'scripts','desktop.mjs'),icon,node]) {
    if(!await fileExists(path))throw new Error('起動に必要なファイルが見つかりません: '+path)
  }

  let python
  try{
    const result=await execFileImpl('python3',['-c','import sys,tkinter;print("%d\\t%d\\t%s" % (sys.version_info[0],sys.version_info[1],sys.executable))'],{
      env,encoding:'utf8',windowsHide:true,timeout:10000,maxBuffer:65536
    })
    const [major,minor,...executable]=result.stdout.trim().split('\t')
    python=executable.join('\t')
    if(major!=='3'||Number(minor)<10||!isAbsolute(python))
      throw new Error('Python 3.10 以降と tkinter が必要です。')
  }catch{
    throw new Error('Python 3.10 以降と tkinter が必要です。Ubuntu / Debian は python3-tk、Fedora は python3-tkinter をインストールしてください。')
  }

  const dataHome=env.XDG_DATA_HOME&&isAbsolute(env.XDG_DATA_HOME)?resolve(env.XDG_DATA_HOME):join(env.HOME||homedir(),'.local','share')
  const applications=join(dataHome,'applications')
  const icons=join(dataHome,'icons','hicolor','256x256','apps')
  const key=rootKey(root)
  const desktop=join(applications,'ap-note.desktop')
  const iconName='ap-note-'+key+'.png'
  const installedIcon=join(icons,iconName)

  await mkdir(dir,{recursive:true})
  await mkdir(applications,{recursive:true})
  await mkdir(icons,{recursive:true})
  const [desktopExists,iconExists]=await Promise.all([fileExists(desktop),fileExists(installedIcon)])
  if(desktopExists){
    const info=await lstat(desktop)
    const contents=info.isFile()?await readFile(desktop,'utf8'):''
    if(info.isSymbolicLink()||!contents.includes(readyMarker)||!/^X-APNote-Project-SHA256=[a-f0-9]{16}$/mu.test(contents))
      throw new Error('既存のアプリ登録を上書きしません。登録元を確認してください: '+desktop)
  }
  if(iconExists&&(!desktopExists||!(await lstat(installedIcon)).isFile())){
    throw new Error('既存のアイコンを上書きしません。')
  }

  const png=await readFile(icon)
  if(png.length<8||!png.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))
    throw new Error('起動アプリのアイコンがPNG形式ではありません。')

  const entry=buildDesktopEntry({root,launcher,python,node,icon:installedIcon})
  await writeAtomically(installedIcon,png)
  await writeAtomically(desktop,entry)
  return {desktop,icon:installedIcon,python}
}
