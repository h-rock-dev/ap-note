// Fetch only the IPA originals matching this release's question index.
import { createHash, randomUUID } from 'node:crypto'
import { constants, copyFile, mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { dataRoot, publicRoot, packaged } from '../server/paths.mjs'

const file = name => new URL('ipa/' + name, dataRoot)
// Installer smoke tests run the installed GUI with one local fixture, without
// contacting IPA. Normal launches always use the bundled verification data.
const testing = process.env.AP_NOTE_LAUNCHER_QUIT_AFTER_READY === '1' &&
  process.env.AP_NOTE_LAUNCHER_NO_BROWSER === '1' && process.env.AP_NOTE_DATA_DIR
const json = async name => JSON.parse(await readFile(new URL('ipa/'+name, testing ? dataRoot : publicRoot), 'utf8'))
const matches = (bytes, entry) => bytes.length === entry.bytes &&
  createHash('sha256').update(bytes).digest('hex') === entry.sha256

async function download({name, url, entry}) {
  let bytes
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url, {redirect:'error', signal:AbortSignal.timeout(120_000)})
      if (!response.ok) {
        await response.body?.cancel()
        throw new Error('HTTP ' + response.status)
      }
      bytes = Buffer.from(await response.arrayBuffer())
      if (!matches(bytes, entry)) throw new Error('取得したPDFが登録済みの原本と一致しません')
      break
    } catch (err) {
      const reason = err.cause?.code || err.message
      if (attempt === 3) throw new Error(name + ' を取得できませんでした（' + reason + '）')
      console.warn(name + ' を再試行します（' + reason + '）')
      await delay(attempt * 1500)
    }
  }
  // Never replace an existing file, even when two starts run simultaneously.
  const tmp = file('temp-' + randomUUID() + '.pdf')
  await writeFile(tmp, bytes, {flag:'wx'})
  try {
    await copyFile(tmp, file(name), constants.COPYFILE_EXCL)
  } finally {
    await unlink(tmp)
  }
}

async function sync() {
  await mkdir(file(''), {recursive:true})
  const audit = await json('audit.json')
  const sources = await json('sources.json')
  const missing = []
  const names = Object.keys(sources)
  const expected = Object.values(audit).reduce((n, item) => n + Object.keys(item.pdfs).length, 0)
  if (!names.length || names.length !== expected) throw new Error('PDF一覧と検証データの件数が一致しません。')
  console.log('IPA の過去問PDFを確認中（' + names.length + ' 件）')
  for (const name of names) {
    const match = /^(\d{4}[hr]\d{2}(?:h|a|o|tokubetsu))_ap_((?:am|pm)_(?:qs|ans|cmnt))\.pdf$/.exec(name)
    const entry = match && audit[match[1]]?.pdfs[match[2]]
    const url = new URL(sources[name])
    if (!entry || url.origin !== 'https://www.ipa.go.jp' || !url.pathname.endsWith('/' + name))
      throw new Error('PDF一覧を確認してください（' + name + '）')
    try {
      if (!matches(await readFile(file(name)), entry))
        throw new Error(fileURLToPath(file(name)) + ' が原本と一致しません。別の場所に退避してから再実行してください。')
    } catch (err) {
      if (err.code !== 'ENOENT') throw err
      missing.push({name, url, entry})
    }
  }
  const count = missing.length
  if (count) {
    http.setGlobalProxyFromEnv?.()
    const size = Math.ceil(missing.reduce((n, item) => n + item.entry.bytes, 0) / (1024 * 1024))
    console.log('IPA から未取得のPDFをダウンロードします（' + count + ' 件、約 ' + size + ' MiB）')
    let done = 0
    async function worker() {
      while (missing.length) {
        const item = missing.shift()
        try {
          await download(item)
        } catch (err) {
          missing.length = 0
          throw err
        }
        if (++done % 10 === 0 || done === count) console.log('取得済み ' + done + ' / ' + count + ' 件')
      }
    }
    await Promise.all(Array.from({length:3}, worker))
  }
  console.log('過去問PDFの確認が完了しました。')
}

sync().catch(err => {
  console.error(err.message)
  console.error('取得済みのPDFは保持しています。問題を解消して' + (packaged ? 'アプリを開き直してください。' : ' npm run ipa:sync を再実行してください。'))
  process.exitCode = 1
})
