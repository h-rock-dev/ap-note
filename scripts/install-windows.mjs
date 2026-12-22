import {execFile as childExecFile} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdir, readFile, rename, rm, stat, writeFile} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {join, resolve, isAbsolute, win32} from 'node:path'
import {promisify} from 'node:util'

const execFile = promisify(childExecFile)
const executableName = 'APNoteLauncher.exe'
const markerName = '.windows-launcher.json'
const markerType = 'ap-note-windows-launcher'

async function existingFile(path) {
  try {
    const info = await stat(path)
    return info.isFile()
  } catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }
}

function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

function compilerPath(env, exists) {
  const windowsDir = env.WINDIR || env.SystemRoot
  if (!windowsDir || !win32.isAbsolute(windowsDir)) {
    throw new Error('Windows の .NET Framework コンパイラーを確認できません。')
  }
  const candidates = ['Framework64', 'Framework'].map(folder =>
    win32.join(windowsDir, 'Microsoft.NET', folder, 'v4.0.30319', 'csc.exe'))
  const compiler = candidates.find(exists)
  if (!compiler) {
    throw new Error('.NET Framework 4.x の C# コンパイラーが見つかりません。Windows の標準機能を確認してください。')
  }
  return compiler
}

export async function installWindows({
  root,
  dir,
  icon,
  node,
  execFileImpl = execFile,
  platform = process.platform,
  env = process.env,
  existsImpl = existsSync,
}) {
  if (platform !== 'win32') throw new Error('Windows で起動アプリを作成してください。')
  if (![root, dir, icon, node].every(value => typeof value === 'string' && isAbsolute(value))) {
    throw new Error('起動アプリのファイルパスが正しくありません。')
  }
  const projectRoot = resolve(root)
  const outputDir = resolve(dir)
  if (outputDir !== resolve(projectRoot, '.launcher')) {
    throw new Error('起動アプリはプロジェクト内の .launcher に作成してください。')
  }
  if (!(await existingFile(join(projectRoot, 'scripts', 'desktop.mjs')))) {
    throw new Error('scripts/desktop.mjs が見つかりません。')
  }
  const source = join(projectRoot, 'scripts', 'launcher-windows.cs')
  for (const path of [source, icon, node]) {
    if (!(await existingFile(path))) throw new Error('必要なファイルが見つかりません: ' + path)
  }
  await mkdir(outputDir, {recursive:true})
  const outputExe = join(outputDir, executableName)
  const markerPath = join(outputDir, markerName)
  const hasExe = await existingFile(outputExe)
  if (hasExe) {
    let previous
    try {
      previous = JSON.parse(await readFile(markerPath, 'utf8'))
    } catch {
      throw new Error('既存の起動アプリを上書きしません。生成元を確認してください。')
    }
    if (previous?.type !== markerType || previous?.executable !== executableName ||
        previous?.root !== projectRoot || previous?.sha256 !== hash(await readFile(outputExe))) {
      throw new Error('既存の起動アプリはこのインストーラーが作成したものと確認できません。上書きしません。')
    }
  } else if (await existingFile(markerPath)) {
    throw new Error('起動アプリの生成情報と実行ファイルが一致しません。')
  }

  const compiler = compilerPath(env, existsImpl)
  const temporaryExe = join(outputDir, '.APNoteLauncher.' + process.pid + '.' + Date.now() + '.exe')
  try {
    await execFileImpl(compiler, [
      '/nologo',
      '/codepage:65001',
      '/target:winexe',
      '/platform:anycpu',
      '/reference:System.Windows.Forms.dll',
      '/reference:System.Drawing.dll',
      '/main:LauncherForm',
      '/win32icon:' + icon,
      '/out:' + temporaryExe,
      source,
    ], {windowsHide:true, maxBuffer:1024*1024, env})
    if (!(await existingFile(temporaryExe))) throw new Error('起動アプリのコンパイル結果が作成されませんでした。')

    const bytes = await readFile(temporaryExe)
    await rename(temporaryExe, outputExe)
    await writeFile(markerPath, JSON.stringify({
      type:markerType,
      executable:executableName,
      root:projectRoot,
      sha256:hash(bytes),
    }) + '\n', {encoding:'utf8'})
    await execFileImpl(outputExe, ['--install', projectRoot, node], {windowsHide:true, timeout:15000, env})
    return outputExe
  } catch (error) {
    if (error.stdout) console.error(error.stdout)
    throw error
  } finally {
    await rm(temporaryExe, {force:true})
  }
}
