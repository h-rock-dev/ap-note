import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {findWrittenPapers,importWritten} from '../scripts/import-written.mjs'
import {mergeCatalog} from '../src/catalog.ts'

const pages=[{url:'https://www.ipa.go.jp/shiken/mondai-kaiotu/2025r07.html',html:
  ['qs','ans','cmnt'].map(k=>'<a href="/shiken/2025r07h_ap_pm_'+k+'.pdf">PDF</a>').join('')+
  '<a href="https://example.org/2025r07a_ap_pm_qs.pdf">対象外</a>'}]
const official=JSON.parse(await readFile('public/written.json','utf8'))

test('[IPA-PDF] A previously missing AP written session imports locally from the original scan, once',async()=>{
  const base=pathToFileURL((await mkdtemp(join(tmpdir(),'ap-written-')) )+'/')
  try{
    const key='2025r07h'
    const existing=official.filter(q=>!q.id.startsWith(key))
    const expected=official.filter(q=>q.id.startsWith(key))
    let calls=0
    const get=async url=>{
      calls++
      return readFile('public/ipa/'+new URL(url).pathname.split('/').at(-1))
    }
    assert.equal(findWrittenPapers(pages).length,1)
    const options={base,known:existing,get}
    const status={status:'current',message:'新しく公開された問題はありません。'}
    const results=await importWritten(pages,status,options)
    assert.equal(status.status,'updated')
    assert.equal(status.message,'午後の公開問題を1回分追加しました。')
    assert.equal(results.length,11)
    assert.deepEqual(results.map(q=>[q.id,q.page,q.endPage,q.answerPage]),expected.map(q=>[q.id,q.page,q.endPage,q.answerPage]))
    assert.ok(results[0].parts[0].answer.includes(expected[0].parts[0].answer))
    assert.equal(results[0].needsCheck,true)
    assert.ok((await readFile(new URL(results[0].pdf.slice(1),base))).length>1000)
    assert.deepEqual(await importWritten(pages,status,options),results)
    assert.equal(calls,3)
    assert.deepEqual(mergeCatalog(existing,results).map(q=>q.id),official.map(q=>q.id))
    assert.equal(mergeCatalog(official,results).length,official.length)
  }finally{await rm(base,{recursive:true,force:true})}
})

test('Incompatible official documents are held for review without affecting existing questions',async()=>{
  const base=pathToFileURL((await mkdtemp(join(tmpdir(),'ap-incompatible-')) )+'/')
  try{
    const status={message:''}
    const bad=await importWritten(pages,status,{base,known:[],get:async()=>{throw Error('offline')}})
    assert.equal(bad.length,0)
    assert.equal(status.status,'needs-review')
    assert.equal(mergeCatalog(official,bad).length,official.length)
  }finally{await rm(base,{recursive:true,force:true})}
})
