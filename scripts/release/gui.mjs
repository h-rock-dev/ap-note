import {desktopTarget} from '../../server/platform.mjs'
import {execFileSync} from 'node:child_process'
import {readdir,rename,rm} from 'node:fs/promises'
import {resolve} from 'node:path'
import {packager} from '@electron/packager'
import manifest from '../../package.json' with {type:'json'}

const {canvas}=desktopTarget()
const mac=process.platform==='darwin'
const name='AP 演習ノート'
if(mac){
  execFileSync('swiftc',['scripts/launcher-icon.swift','-framework','AppKit','-o','release/make-icon'])
  execFileSync('release/make-icon',[resolve('release/ap-note.icns'),resolve('public/ap.svg')])
}
const [folder]=await packager({
  name,executableName:mac?name:'APNote',appBundleId:'jp.hrockdev.ap-note',
  win32metadata:{CompanyName:'AP Note contributors'},
  appVersion:manifest.version,electronVersion:'45.8.2',
  dir:resolve('release/stage'),out:resolve('release/packaged'),
  icon:mac?'release/ap-note.icns':'scripts/icons/ap-note.ico',
  // Only staged files, including the standalone Node executable, are needed.
  prune:false,asar:false,overwrite:true,osxSign:false,
  ...(process.env.ELECTRON_CACHE?{download:{cacheRoot:process.env.ELECTRON_CACHE}}:{}),
})
const target=resolve('release/gui')
await rm(target,{force:true,recursive:true})
await rename(folder,target)
if(mac){
  const app=resolve(target,name+'.app')
  for(const file of ['LICENSE','LICENSES.chromium.html','version']){
    await rename(resolve(target,file),resolve(app,'Contents/Resources',file))
  }
  const plist=resolve(app,'Contents/Info.plist')
  const settings=JSON.parse(execFileSync('plutil',['-convert','json','-o','-',plist]))
  console.log('macOS minimum:',settings.LSMinimumSystemVersion)
  // Preserve the node runtime's signature. Sign the resized app and each helper.
  const native=resolve(app,'Contents/Resources/app/node_modules/@napi-rs/canvas-'+canvas)
  for(const item of await readdir(native)){
    if(item.endsWith('.node'))execFileSync('codesign',['--force','--sign','-',resolve(native,item)])
  }
  execFileSync('codesign',['--force','--deep','--sign','-',app])
  execFileSync('codesign',['--verify','--strict','--deep',app])
}
