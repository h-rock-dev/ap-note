import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync, readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {categories} from '../src/model.ts'
import {topics} from '../src/types.ts'

const file = path => new URL('../public/'+path, import.meta.url)
const json = path => JSON.parse(readFileSync(file(path),'utf8'))
const morning = json('morning.json')
const written = json('written.json')
const sources = json('ipa/sources.json')
const audit = existsSync(file('ipa/audit.json')) ? json('ipa/audit.json') : null
const group = list => Object.groupBy(list,q=>q.id.split('-')[0])
const am = group(morning)
const pm = group(written)
const terms = Object.keys(am)

test('IPA catalog covers all 33 AP sessions, in newest-first order, with complete numbering',()=>{
  assert.equal(morning.length,2640)
  assert.equal(written.length,372)
  assert.equal(new Set([...morning,...written].map(q=>q.id)).size,3012)
  assert.equal(terms.length,33)
  assert.deepEqual(terms,Object.keys(pm))
  assert.equal(new Set(written.map(q=>q.term)).size,33)
  assert.equal(terms[0],'2025r07a')
  assert.equal(terms.at(-1),'2009h21h')
  for(const [i,term] of terms.entries()){
    const year = Number(term.slice(0,4))
    if(i) assert.ok(year<=am[terms[i-1]][0].year)
    const n = year<2013 || term==='2013h25h' ? 12 : 11
    assert.equal(am[term].length,80,term)
    assert.equal(pm[term].length,n,term)
    const label = am[term][0].term
    assert.ok(label.trim())
    for(const period of ['am','pm']){
      const questions = period==='am' ? am[term] : pm[term]
      for(const [index,q] of questions.entries()){
        assert.equal(q.term,label,q.id)
        assert.equal(q.year,year,q.id)
        assert.equal(q.number,index+1,q.id)
        assert.equal(q.id,term+'-'+period+'-'+q.number)
        assert.equal(q.mode,period==='am' ? 'choice' : 'written')
        assert.ok(q.title.trim(),q.id)
        assert.equal(q.pdf,'/ipa/'+term+'_ap_'+period+'_qs.pdf')
        assert.equal(q.answerPdf,'/ipa/'+term+'_ap_'+period+'_ans.pdf')
        if(period==='pm') assert.equal(q.commentPdf,'/ipa/'+term+'_ap_pm_cmnt.pdf')
        assert.equal(q.source,sources[q.pdf.slice(5)],q.id)
        assert.ok(Number.isInteger(q.page) && q.page>=1 && Number.isInteger(q.endPage) && q.endPage>=q.page,q.id)
        if(audit){
          const {pdfs}=audit[term]
          assert.ok(q.endPage<=pdfs[period+'_qs'].pages,q.id)
          if(q.answerPage!=null) assert.ok(q.answerPage>=1 && q.answerPage<=pdfs[period+'_ans'].pages,q.id)
        }
      }
    }
  }
})

test('[IPA-PDF] All 165 source PDFs are referenced, local and consistent with the IPA manifest',()=>{
  const used = new Set([...morning,...written].flatMap(q=>[q.pdf,q.answerPdf,q.commentPdf].filter(Boolean).map(p=>p.slice(5))))
  assert.equal(used.size,165)
  assert.deepEqual(new Set(Object.keys(sources)),used)
  for(const name of used){
    const url = new URL(sources[name])
    assert.equal(url.origin,'https://www.ipa.go.jp')
    assert.ok(url.pathname.endsWith('/'+name),name)
    const bytes=readFileSync(file('ipa/'+name))
    assert.equal(bytes.toString('ascii',0,5),'%PDF-',name)
    assert.ok(bytes.subarray(-1024).includes('%%EOF'),name)
    if(audit){
      const [term,suffix]=name.slice(0,-4).split('_ap_')
      const pdf=audit[term].pdfs[suffix]
      assert.equal(bytes.length,pdf.bytes,name)
      assert.equal(createHash('sha256').update(bytes).digest('hex'),pdf.sha256,name)
    }
  }
})

test('Choice questions have valid answer keys, topic filters and bounded PDF crops',()=>{
  assert.deepEqual(new Set(morning.map(q=>q.field)),new Set(Object.values(categories).flat()))
  for(const q of morning){
    assert.equal(q.parts.length,1,q.id)
    assert.match(q.parts[0].answer,/^[アイウエ]$/,q.id)
    assert.equal(q.page,q.endPage,q.id)
    assert.equal(q.crop.length,4,q.id)
    const [x,y,right,bottom]=q.crop
    assert.ok(x>=0 && x<right && right<=1 && y>=0 && y<bottom && bottom<=1,q.id)
  }
})

test('Every afternoon paper covers all topics, with contiguous pages and usable model answers',()=>{
  for(const term of terms){
    assert.deepEqual(new Set(pm[term].map(q=>q.field)),new Set(topics),term)
    for(const [i,q] of pm[term].entries()){
      if(i)assert.equal(pm[term][i-1].endPage+1,q.page,q.id)
      assert.ok(q.parts.length>0,q.id)
      assert.equal(new Set(q.parts.map(p=>p.label)).size,q.parts.length,q.id)
      assert.ok(Number.isInteger(q.answerPage) && q.answerPage>0,q.id)
      for(const part of q.parts){
        assert.ok(part.label.trim() && part.answer.trim(),q.id)
        if(part.limit!=null)assert.ok(Number.isSafeInteger(part.limit) && part.limit>0,q.id)
      }
    }
    if(audit){
      const answers=pm[term].flatMap(q=>q.parts)
      assert.equal(answers.length,audit[term].parts,term)
      assert.equal(answers.filter(p=>p.limit!=null).length,audit[term].limits,term)
    }
  }
})
