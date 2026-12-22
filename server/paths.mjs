import {homedir} from 'node:os'
import {isAbsolute,join,sep} from 'node:path'
import {pathToFileURL} from 'node:url'
import manifest from '../package.json' with {type:'json'}

// Distributable apps may live on a read-only volume. Keep downloads and
// generated indexes together and independent of the installed app version.
export function userDataDirectory(platform,env,home){
  if(platform==='darwin')return join(home,'Library','Application Support','ap-note','data')
  if(platform==='win32')return join(env.LOCALAPPDATA||join(home,'AppData','Local'),'ap-note','data')
  const base=env.XDG_DATA_HOME
  return join(base&&isAbsolute(base)?base:join(home,'.local','share'),'ap-note','data')
}

export const packaged=manifest.apNotePackaged===true
export const publicRoot=new URL('../public/',import.meta.url)
export const dataRoot=packaged
  ?pathToFileURL((process.env.AP_NOTE_DATA_DIR||userDataDirectory(process.platform,process.env,homedir()))+sep)
  :publicRoot
