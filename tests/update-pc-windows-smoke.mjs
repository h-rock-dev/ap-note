import assert from 'node:assert/strict'
import {installWindows} from '../scripts/gui/update-pc.mjs'

const [file,executable,version]=process.argv.slice(2)
assert.ok(file&&executable&&version,'Pass the downloaded installer, installed app and verified version.')
await installWindows({file,executable,version})
console.log('Silent Windows update completed and the installed version was verified.')
