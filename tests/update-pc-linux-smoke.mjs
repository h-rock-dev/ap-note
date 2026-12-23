import assert from 'node:assert/strict'
import {installLinux,linuxPackage} from '/opt/ap-note/resources/app/gui/update-pc.mjs'

const [file,executable,version]=process.argv.slice(2)
assert.ok(file&&executable&&version,'Pass the downloaded package, installed app and verified version.')
const rpm=file.endsWith('.rpm')
assert.equal(await linuxPackage(),rpm?'rpm':'deb')
let authorizedCommand
await installLinux({file,executable,version},{
  elevate:async(command,args)=>{
    assert.equal(command,'/usr/bin/pkexec')
    assert.equal(args[0],rpm?'/usr/bin/dnf':'/usr/bin/apt-get')
    authorizedCommand=args
  }
})
assert.deepEqual(authorizedCommand,rpm?['/usr/bin/dnf','install','--assumeyes',file]:
  ['/usr/bin/apt-get','install','--yes','--no-install-recommends',file])
console.log('Verified the local package, GUI authorization command and installed version.')
