import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {
  extractAnswerLetters, findAnnualPages, findMorningPairs, locateQuestionPages,
  makeMorningQuestions, missingMorningPairs, periodLabel, readAnswerPdf, updatePublicMorning,
} from '../scripts/auto-import-public-morning.mjs'
import {mergeCatalog} from '../src/catalog.ts'

const pdf = path => new URL('../public/'+path,import.meta.url)

test('official index discovery finds new annual pages and paired AM PDFs only on IPA',()=>{
  const index = '<a href="/shiken/mondai-kaiotu/2025r07.html">old</a>'+
    '<a href="/shiken/mondai-kaiotu/2026r08.html">new</a>'
  const pages = findAnnualPages(index)
  assert.equal(pages.length,2)
  const html = '<a href="./nl-att/2026r08a_ap_am_qs.pdf">questions</a>'+
    '<a href="./nl-att/2026r08a_ap_am_ans.pdf">answers</a>'+
    '<a href="https://example.com/2026r08b_ap_am_qs.pdf">foreign</a>'
  const pairs = findMorningPairs(html,'https://www.ipa.go.jp/shiken/mondai-kaiotu/2026r08.html')
  assert.deepEqual(pairs.map(({period,qs,ans})=>({period,qs:!!qs,ans:!!ans})),[
    {period:'2026r08a',qs:true,ans:true},
  ])
})

test('an officially listed period missing from the local bank becomes an import candidate',()=>{
  const pairs = findMorningPairs(
    '<a href="/docs/2026r08a_ap_am_qs.pdf">questions</a><a href="/docs/2026r08a_ap_am_ans.pdf">answers</a>',
    'https://www.ipa.go.jp/shiken/mondai-kaiotu/2026r08.html',
  )
  const known = new Set(['2025r07a-am-1','2025r07a-am-80'])
  assert.deepEqual(missingMorningPairs(pairs,known).map(pair=>pair.period),['2026r08a'])
  assert.deepEqual(missingMorningPairs(pairs,new Set(['2026r08a-am-1'])),[])
})

test('answer parsing and generated records cover all 80 questions in a newly published period',()=>{
  const text = Array.from({length:80},(_,i)=>`問 ${i+1} ${['ア','イ','ウ','エ'][i%4]}`).join(' ')
  const answers = extractAnswerLetters(text)
  assert.throws(()=>extractAnswerLetters(text+' 問1 ア'))
  assert.throws(()=>extractAnswerLetters(text.replace('問 8 エ','')))
  const pageMap = answers.map((_,i)=>({page:4+Math.floor(i/2),crop:[.064,.08,.954,.44]}))
  const questions = makeMorningQuestions({period:'2026r08a',answers,pdf:'/ipa/auto/2026r08a/am_qs.pdf',
    answerPdf:'/ipa/auto/2026r08a/am_ans.pdf',source:'https://www.ipa.go.jp/docs/2026r08a_ap_am_qs.pdf',pageMap})
  assert.equal(periodLabel('2026r08a'),'令和8年 秋期')
  assert.equal(questions.length,80)
  assert.equal(questions[0].id,'2026r08a-am-1')
  assert.equal(questions.at(-1).number,80)
  assert.equal(questions[17].parts[0].answer,'イ')
  assert.equal(questions[17].page,12)
})

test('[IPA-PDF] current official answer PDF is parsed into the same 80 answer letters as the bank',async()=>{
  const [bytes,bank] = await Promise.all([
    readFile(pdf('ipa/2025r07a_ap_am_ans.pdf')),
    readFile(pdf('morning.json'),'utf8'),
  ])
  const actual = await readAnswerPdf(bytes)
  const expected = JSON.parse(bank).filter(q=>q.id.startsWith('2025r07a-am-')).map(q=>q.parts[0].answer)
  assert.deepEqual(actual.answers,expected)
  assert.equal(actual.pageCount,1)
})

test('[IPA-PDF] question marker extraction preserves per-question booklet pages and crops',async()=>{
  const [bytes,bank] = await Promise.all([
    readFile(pdf('ipa/2025r07a_ap_am_qs.pdf')),
    readFile(pdf('morning.json'),'utf8'),
  ])
  const actual = await locateQuestionPages(bytes,'2025r07a')
  const expected = JSON.parse(bank).filter(q=>q.id.startsWith('2025r07a-am-')).sort((a,b)=>a.number-b.number)
  assert.equal(actual.length,80)
  for(let i=0;i<80;i++){
    assert.equal(actual[i].page,expected[i].page,`問${i+1} page`)
    assert.ok(Math.abs(actual[i].crop[1]-expected[i].crop[1])<.003,`問${i+1} top crop`)
    assert.ok(Math.abs(actual[i].crop[3]-expected[i].crop[3])<.003,`問${i+1} bottom crop`)
  }
})

test('[IPA-PDF] A new session is discovered, saved once, then offered before older questions',async()=>{
  const base=pathToFileURL((await mkdtemp(join(tmpdir(),'ap-morning-')) )+'/')
  try{
    const bank=JSON.parse(await readFile(pdf('morning.json'),'utf8'))
    const index=new URL('morning-extra.json',base)
    const directory=new URL('ipa/auto/',base)
    let downloads=0
    const fetchText=async url=>{
      if(url.endsWith('index.html'))return '<a href="2024r06.html"></a><a href="2026r08.html"></a>'
      if(url.endsWith('2026r08.html'))return '<a href="2026r08a_ap_am_qs.pdf"></a><a href="2026r08a_ap_am_ans.pdf"></a>'
      assert.ok(!url.includes('2024r06'))
      return ''
    }
    const fetchPdf=async url=>{
      downloads++
      return readFile(pdf('ipa/2025r07h_ap_am_'+(url.endsWith('_ans.pdf')?'ans':'qs')+'.pdf'))
    }
    const opts={index,directory,fetchText,fetchPdf,existingQuestions:bank}
    const {status,questions}=await updatePublicMorning(opts)
    assert.equal(status.importedChoiceQuestions,80)
    assert.equal(questions.length,80)
    const saved=JSON.parse(await readFile(index,'utf8'))
    assert.deepEqual(saved,questions)
    const actual=mergeCatalog(bank,saved)
    assert.equal(actual.length,bank.length+80)
    assert.equal(actual[0].id,'2026r08a-am-1')
    assert.deepEqual(saved.map(q=>[q.page,q.parts[0].answer]),bank.filter(q=>q.id.startsWith('2025r07h-')).map(q=>[q.page,q.parts[0].answer]))
    assert.ok((await readFile(new URL(saved[0].pdf.slice(1),base))).length>1000)
    const repeated=await updatePublicMorning({...opts,previousExtra:saved})
    assert.equal(repeated.status.importedChoiceQuestions,0)
    assert.equal(downloads,2)
  }finally{await rm(base,{recursive:true,force:true})}
})
