import {createHash, randomUUID} from 'node:crypto'
import {createReadStream, createWriteStream} from 'node:fs'
import {lstat, mkdir, open, readFile, rename, rm, link, writeFile} from 'node:fs/promises'
import {createGunzip} from 'node:zlib'
import {dirname, join, resolve} from 'node:path'
import {homedir} from 'node:os'
import {Readable, Transform} from 'node:stream'
import {pipeline} from 'node:stream/promises'
import distribution from './codex-distributions.json' with {type:'json'}
import {userDataDirectory} from './paths.mjs'

const installType = 'ap-note-managed-codex'
const installTimeout = 15 * 60 * 1000
const maxUnpackedBytes = 600 * 1024 * 1024
const allowedHosts = new Set(['github.com','release-assets.githubusercontent.com'])

export function selectCodexDistribution(platform=process.platform,arch=process.arch) {
  const key = platform + '-' + arch
  const selected = distribution.assets[key]
  if (!selected) throw new Error('このOSまたはCPU向けのCodex CLIはありません。')
  return {...selected,tag:distribution.tag,version:distribution.version,key}
}

function managedRoot() {
  const data = userDataDirectory(process.platform,process.env,homedir())
  return resolve(dirname(data),'codex-cli')
}

export function managedCodexPath() {
  return join(managedRoot(),distribution.tag,process.platform==='win32'?'codex.exe':'codex')
}

function safeDistribution(item) {
  if (!item || typeof item !== 'object' ||
      typeof item.tag !== 'string' || !/^rust-v\d+\.\d+\.\d+$/.test(item.tag) ||
      typeof item.version !== 'string' || item.tag !== 'rust-v'+item.version ||
      typeof item.name !== 'string' || !/^[a-z0-9_-]+(?:\.exe)?\.tar\.gz$/.test(item.name) ||
      typeof item.entry !== 'string' || !/^[a-z0-9_-]+(?:\.exe)?$/.test(item.entry) ||
      !Number.isSafeInteger(item.bytes) || item.bytes <= 0 || item.bytes > 150*1024*1024 ||
      typeof item.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(item.sha256)) {
    throw new Error('Codex CLI の配布情報が正しくありません。')
  }
  const expected='https://github.com/openai/codex/releases/download/'+item.tag+'/'+item.name
  if (item.url !== expected) throw new Error('許可されていないCodex CLIの取得先です。')
}

async function fileSha256(path) {
  const hash=createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest('hex')
}

function allZero(buffer) {
  for (const value of buffer) if (value !== 0) return false
  return true
}

function tarString(buffer) {
  const end=buffer.indexOf(0)
  return buffer.subarray(0,end<0?buffer.length:end).toString('utf8')
}

function tarSize(buffer) {
  const raw=tarString(buffer).trim()
  if (!/^[0-7]+$/.test(raw)) throw new Error('Codex CLI アーカイブの形式を確認できません。')
  const size=Number.parseInt(raw,8)
  if (!Number.isSafeInteger(size)||size<1||size>maxUnpackedBytes) throw new Error('Codex CLI の展開サイズが上限を超えています。')
  return size
}

function binaryMagic(platform,header) {
  if (platform==='win32') return header.subarray(0,2).toString('ascii')==='MZ'
  if (platform==='linux') return header.length>=4&&header[0]===0x7f&&header.toString('ascii',1,4)==='ELF'
  return header.length>=4&&header.toString('hex',0,4)==='cffaedfe'
}

async function writeFully(file,buffer) {
  let offset=0
  while (offset<buffer.length) {
    const result=await file.write(buffer,offset,buffer.length-offset,null)
    if (!result.bytesWritten) throw new Error('Codex CLI の実行ファイルを保存できません。')
    offset+=result.bytesWritten
  }
}

// Releases contain exactly one named regular file. Refuse links or alternate
// paths so an archive cannot write outside the private installation folder.
async function extractCodexArchive(archivePath,outputPath,item) {
  const unzip=createReadStream(archivePath).pipe(createGunzip())
  let pending=Buffer.alloc(0)
  let offset=0
  let remaining=0
  let padding=0
  let finished=false
  let output
  let found=false
  let written=0
  let entrySize=0
  let magic=Buffer.alloc(0)
  const outputHash=createHash('sha256')
  try {
    for await (const chunk of unzip) {
      if (finished) {
        if (!allZero(chunk)) throw new Error('Codex CLI アーカイブに不正なデータがあります。')
        continue
      }
      pending=offset?Buffer.concat([pending.subarray(offset),chunk]):Buffer.concat([pending,chunk])
      offset=0
      while (!finished) {
        if (remaining) {
          const available=pending.length-offset
          if (!available) break
          const count=Math.min(remaining,available)
          const data=pending.subarray(offset,offset+count)
          if (found) {
            if (magic.length<4) magic=Buffer.concat([magic,data.subarray(0,4-magic.length)])
            await writeFully(output,data)
            outputHash.update(data)
            written+=data.length
          }
          offset+=count
          remaining-=count
          if (!remaining) padding=(512-entrySize%512)%512
          continue
        }
        if (padding) {
          const available=pending.length-offset
          if (available<padding) break
          offset+=padding
          padding=0
          continue
        }
        if (pending.length-offset<512) break
        const header=pending.subarray(offset,offset+512)
        offset+=512
        if (allZero(header)) {
          finished=true
          if (!allZero(pending.subarray(offset))) throw new Error('Codex CLI アーカイブに不正なデータがあります。')
          break
        }
        const base=tarString(header.subarray(0,100))
        const prefix=tarString(header.subarray(345,500))
        const name=prefix?prefix+'/'+base:base
        const type=header[156]
        if ((type!==0&&type!==48)||found||name!==item.entry) throw new Error('Codex CLI アーカイブに不明なファイルが含まれています。')
        const size=tarSize(header.subarray(124,136))
        entrySize=size
        remaining=size
        output=await open(outputPath,'wx',0o600)
        found=true
      }
    }
    if (!finished||!found||remaining||padding||written!==entrySize||!binaryMagic(item.platform,magic)) {
      throw new Error('Codex CLI アーカイブの実行ファイルが一致しません。')
    }
    await output.sync()
    await output.close()
    output=undefined
    return outputHash.digest('hex')
  } finally {
    await output?.close().catch(()=>{})
    unzip.destroy()
  }
}

async function downloadArchive(path,item,signal,fetchImpl) {
  safeDistribution(item)
  signal?.throwIfAborted()
  const timed=AbortSignal.timeout(installTimeout)
  const requestSignal=signal?AbortSignal.any([signal,timed]):timed
  let response
  try {
    response=await fetchImpl(item.url,{method:'GET',redirect:'follow',signal:requestSignal,headers:{accept:'application/octet-stream','accept-encoding':'identity'}})
  } catch (error) {
    if (signal?.aborted) signal.throwIfAborted()
    if (timed.aborted) throw new Error('Codex CLI のダウンロードがタイムアウトしました。')
    throw new Error('Codex CLI に接続できません。ネット接続をご確認ください。',{cause:error})
  }
  if (!response.ok||!response.body) {
    await response.body?.cancel()
    throw new Error('Codex CLI のダウンロードに失敗しました（HTTP '+response.status+'）。')
  }
  let finalUrl
  try { finalUrl=new URL(response.url||item.url) } catch { await response.body.cancel();throw new Error('Codex CLI の配布URLを確認できません。') }
  if (finalUrl.protocol!=='https:'||!allowedHosts.has(finalUrl.hostname)||finalUrl.username||finalUrl.password) {
    await response.body.cancel()
    throw new Error('許可されていないCodex CLIの配布先です。')
  }
  const length=response.headers.get('content-length')
  if (length&&Number(length)!==item.bytes) {
    await response.body.cancel()
    throw new Error('Codex CLI のファイルサイズが一致しません。')
  }
  let bytes=0
  const hash=createHash('sha256')
  const verify=new Transform({
    transform(chunk,encoding,callback){
      bytes+=chunk.length
      if (bytes>item.bytes) return callback(new Error('Codex CLI のダウンロードサイズが上限を超えました。'))
      hash.update(chunk)
      callback(null,chunk)
    },
  })
  try {
    await pipeline(Readable.fromWeb(response.body),verify,createWriteStream(path,{flags:'wx',mode:0o600}),{signal:requestSignal})
  } catch (error) {
    if (signal?.aborted) signal.throwIfAborted()
    if (timed.aborted) throw new Error('Codex CLI のダウンロードがタイムアウトしました。')
    throw error
  }
  if (bytes!==item.bytes||hash.digest('hex')!==item.sha256) throw new Error('Codex CLI の公式配布物とSHA-256が一致しません。')
}

async function writeMarker(path,value) {
  const temporary=path+'.'+randomUUID()+'.tmp'
  try {
    await writeFile(temporary,JSON.stringify(value)+'\n',{flag:'wx',mode:0o600})
    await rename(temporary,path)
  } finally { await rm(temporary,{force:true}) }
}

async function installAt(root,item,signal,fetchImpl=globalThis.fetch) {
  safeDistribution(item)
  signal?.throwIfAborted()
  const installationDirectory=join(resolve(root),item.tag)
  const binaryName=item.platform==='win32'?'codex.exe':'codex'
  const binaryPath=join(installationDirectory,binaryName)
  const markerPath=join(installationDirectory,'.ap-note-codex.json')
  await mkdir(resolve(root),{recursive:true,mode:0o700})
  let existing=false
  try {
    const info=await lstat(installationDirectory)
    if (!info.isDirectory()||info.isSymbolicLink()) throw new Error('Codex CLI の保存先は別のファイルと競合しています。')
    existing=true
  } catch (error) { if (error.code!=='ENOENT') throw error }
  const metadata={type:installType,tag:item.tag,asset:item.name,archiveSha256:item.sha256}
  if (existing) {
    let previous
    try {
      const markerInfo=await lstat(markerPath)
      if (!markerInfo.isFile()||markerInfo.isSymbolicLink()) throw new Error('不明なCodex CLIの所有情報です。')
      previous=JSON.parse(await readFile(markerPath,'utf8'))
    } catch (error) {
      if (error.code==='ENOENT') throw new Error('Codex CLI の保存先に既存ファイルがあります。変更していません。')
      throw error
    }
    if (previous.type!==installType||previous.tag!==item.tag||previous.asset!==item.name||previous.archiveSha256!==item.sha256) {
      throw new Error('Codex CLI の保存先に別バージョンまたは別ファイルがあります。変更していません。')
    }
    try {
      const info=await lstat(binaryPath)
      if (!info.isFile()||info.isSymbolicLink()) throw new Error('Codex CLI の実行ファイルが通常のファイルではありません。')
      const digest=await fileSha256(binaryPath)
      if (previous.binarySha256===digest) return binaryPath
      if (previous.binarySha256) throw new Error('Codex CLI がインストール後に変更されています。変更していません。')
      const handle=await open(binaryPath,'r')
      const head=Buffer.alloc(4)
      try { await handle.read(head,0,4,0) } finally { await handle.close() }
      if (!binaryMagic(item.platform,head)) throw new Error('Codex CLI の既存実行ファイルを確認できません。変更していません。')
      await writeMarker(markerPath,{...metadata,binarySha256:digest})
      return binaryPath
    } catch (error) { if (error.code!=='ENOENT') throw error }
  } else {
    await mkdir(installationDirectory,{mode:0o700})
    await writeFile(markerPath,JSON.stringify(metadata)+'\n',{flag:'wx',mode:0o600})
  }

  const id=randomUUID()
  const archivePath=join(installationDirectory,'download-'+id+'.tar.gz.part')
  const extractedPath=join(installationDirectory,'extract-'+id+'.tmp')
  try {
    await downloadArchive(archivePath,item,signal,fetchImpl)
    signal?.throwIfAborted()
    const binarySha256=await extractCodexArchive(archivePath,extractedPath,item)
    signal?.throwIfAborted()
    if (item.platform!=='win32') {
      const handle=await open(extractedPath,'r')
      try { await handle.chmod(0o700) } finally { await handle.close() }
    }
    try { await link(extractedPath,binaryPath) }
    catch (error) {
      if (error.code==='EEXIST') throw new Error('別のCodex CLIが同時に保存先へ追加されました。もう一度お試しください。')
      throw error
    }
    await writeMarker(markerPath,{...metadata,binarySha256})
    return binaryPath
  } finally {
    await rm(archivePath,{force:true}).catch(()=>{})
    await rm(extractedPath,{force:true}).catch(()=>{})
  }
}

export async function installCodex(signal) {
  const selected=selectCodexDistribution()
  selected.platform=process.platform
  return installAt(managedRoot(),selected,signal)
}

// Internal file-system injection point for isolated tests of release handling.
export async function installCodexArtifactForTest(root,item,signal,fetchImpl=globalThis.fetch) {
  if (process.env.NODE_TEST_CONTEXT===undefined) throw new Error('このCodex CLIインストール用テスト関数は通常のアプリから呼び出せません。')
  return installAt(root,item,signal,fetchImpl)
}
