import {createHash, verify} from 'node:crypto'
import {createReadStream,createWriteStream,readFileSync} from 'node:fs'
import {lstat,rename,rm,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {Readable,Transform} from 'node:stream'
import {pipeline} from 'node:stream/promises'

export const project='h-rock-dev/ap-note'
export const manifestName='AP-Note-Update.json'
const releases='https://github.com/'+project+'/releases/'
const key=readFileSync(new URL('update-public.pem',import.meta.url))
const invalid='更新ファイルを検証できませんでした。'
export const assets={
  'darwin-arm64':'AP-Note-macOS-arm64.dmg',
  'darwin-x64':'AP-Note-macOS-x86_64.dmg',
  'win32-x64':'AP-Note-Windows-x64.exe',
  'linux-x64-deb':'AP-Note-Linux-amd64.deb',
  'linux-x64-rpm':'AP-Note-Linux-x86_64.rpm',
}

export function isVersion(value){
  return typeof value==='string'&&/^(?:0|[1-9]\d{0,7})(?:\.(?:0|[1-9]\d{0,7})){2}$/.test(value)
}

export function newer(next,current){
  if(!isVersion(next)||!isVersion(current))return false
  const a=next.split('.').map(Number),b=current.split('.').map(Number)
  for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]>b[i]
  return false
}

// Check the pinned public key before trusting *any* metadata. File names and
// release URLs are chosen by this app, never by the renderer or the manifest.
export function verifyManifest(document,publicKey=key){
  const {release,signature}=document??{}
  if(!release||typeof signature!=='string'||!/^[A-Za-z0-9+/]{86}==$/.test(signature)||
     !verify(null,Buffer.from(JSON.stringify(release)),publicKey,Buffer.from(signature,'base64'))||
     release.project!==project||release.format!==1||!isVersion(release.version))throw Error(invalid)
  for(const name of Object.values(assets)){
    const item=release.assets?.[name]
    if(!Number.isSafeInteger(item?.bytes)||item.bytes<=0||item.bytes>1024**3||
      typeof item.sha256!=='string'||!/^[0-9a-f]{64}$/.test(item.sha256))throw Error(invalid)
  }
  return release
}

export async function digest(path){
  const hash=createHash('sha256')
  for await(const chunk of createReadStream(path))hash.update(chunk)
  return hash.digest('hex')
}

async function get(url,signal,fetcher){
  for(let step=0;step<5;step++){
    const target=new URL(url)
    if(target.username||target.password||
       !(target.href.startsWith(releases)||target.origin==='https://release-assets.githubusercontent.com')){
      throw Error(invalid)
    }
    const response=await fetcher(target.href,{signal,redirect:'manual',headers:{'accept-encoding':'identity'}})
    if(response.status===200&&response.body)return response
    await response.body?.cancel()
    const next=response.headers.get('location')
    if(!next||![301,302,303,307,308].includes(response.status))break
    url=new URL(next,target).href
  }
  throw Error('GitHub Releases に接続できませんでした。')
}

export async function fetchManifest(signal,fetcher=fetch){
  const timeout=AbortSignal.any([signal,AbortSignal.timeout(30000)])
  const response=await get(releases+'latest/download/'+manifestName,timeout,fetcher)
  let raw=Buffer.alloc(0)
  for await(const chunk of response.body){
    if(raw.length+chunk.length>16384)throw Error(invalid)
    raw=Buffer.concat([raw,chunk])
  }
  return JSON.parse(raw.toString('utf8'))
}

export async function checkFile(file,expected){
  const info=await lstat(file)
  if(!info.isFile()||info.size!==expected.bytes||await digest(file)!==expected.sha256)throw Error(invalid)
}

export async function downloadUpdate({directory,document,name,signal,progress,fetcher=fetch,publicKey=key}){
  const release=verifyManifest(document,publicKey)
  if(!Object.values(assets).includes(name))throw Error(invalid)
  const expected=release.assets[name]
  const file=join(directory,name)
  const part=file+'.part'
  const meta=join(directory,manifestName)
  try{
    await rm(meta,{force:true})
    await rm(part,{force:true})
    const cached=await checkFile(file,expected).then(()=>true,()=>false)
    if(!cached){
      const timeout=AbortSignal.any([signal,AbortSignal.timeout(20*60_000)])
      const response=await get(releases+'download/v'+release.version+'/'+name,timeout,fetcher)
      const length=response.headers.get('content-length')
      if(length!==null&&Number(length)!==expected.bytes){
        await response.body.cancel()
        throw Error(invalid)
      }
      const hash=createHash('sha256')
      let bytes=0,last=0
      const track=new Transform({transform(chunk,_encoding,done){
        bytes+=chunk.length
        if(bytes>expected.bytes)return done(Error(invalid))
        hash.update(chunk)
        const percent=Math.floor(100*bytes/expected.bytes)
        if(percent!==last)progress(percent)
        last=percent
        done(null,chunk)
      }})
      await pipeline(Readable.fromWeb(response.body),track,createWriteStream(part,{flags:'wx',mode:0o600}),{signal:timeout})
      if(bytes!==expected.bytes||hash.digest('hex')!==expected.sha256)throw Error(invalid)
      await rename(part,file)
    }
    signal.throwIfAborted()
    await writeFile(meta,JSON.stringify(document),{flag:'wx',mode:0o600})
  }finally{await rm(part,{force:true}).catch(()=>{})}
}
