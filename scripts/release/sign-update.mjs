import {sign} from 'node:crypto'
import {stat,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {format,installers,digest,manifestName,project,verifyManifest} from '../gui/update-feed.mjs'
import manifest from '../../package.json' with {type:'json'}

const directory='release/out'
const release={format,project,version:manifest.version,assets:{}}
for(const name of installers){
  const path=join(directory,name)
  release.assets[name]={bytes:(await stat(path)).size,sha256:await digest(path)}
}
const signature=sign(null,Buffer.from(JSON.stringify(release)),process.env.AP_NOTE_UPDATE_SIGNING_KEY)
const document={release,signature:signature.toString('base64')}
for(const name of installers)verifyManifest(document,name)
await writeFile(join(directory,manifestName),JSON.stringify(document)+'\n',{flag:'wx'})
console.log('Signed and verified update metadata for v'+release.version)
