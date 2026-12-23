import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {checkDocs} from '../scripts/check-docs.mjs'

function fixture(t, links) {
  const root = mkdtempSync(join(tmpdir(), 'ap-note-docs-'))
  t.after(()=>rmSync(root, {recursive:true,force:true}))
  mkdirSync(join(root, '.github'))
  mkdirSync(join(root, 'docs', 'specs'), {recursive:true})
  for (const name of ['AGENTS.md','CONTRIBUTING.md','.github/PULL_REQUEST_TEMPLATE.md']) {
    writeFileSync(join(root, name), '# Test')
  }
  writeFileSync(join(root, 'README.md'),
    '[方針](AGENTS.md) [参加](CONTRIBUTING.md) [PR](.github/PULL_REQUEST_TEMPLATE.md)')
  writeFileSync(join(root, 'docs/README.md'), '[使い方](../README.md)\n' + links.join('\n'))
  writeFileSync(join(root, 'docs/specs/study.md'), '# 演習・PDF\n## 要約\n## 要約\n[一覧](../README.md)')
  return checkDocs(root)
}

test('Documentation checks follow nested links, images and Japanese headings, ignoring examples', t=>{
  const result = fixture(t, [
    '[演習](specs/study.md#演習pdf) [`要約`](specs/study.md#要約-1)',
    '![example](specs/study.md)',
    '[外部](https://example.org/) `[例](example.md)` <!-- [コメント](comment.md) -->',
    '```md', '[例](missing.md)', '```'
  ])
  assert.deepEqual(result, {errors:[], pages:6, links:8})
})

test('Documentation checks report missing files, headings and unreachable pages', t=>{
  const {errors} = fixture(t, ['![画像](missing.png) [見出し](../AGENTS.md#unknown)'])
  assert.equal(errors.length,3)
  for (const part of ['missing.png','AGENTS.md#unknown','study.md']) {
    assert.ok(errors.some(message=>message.includes(part)))
  }
})
