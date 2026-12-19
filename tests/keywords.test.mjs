import test from 'node:test'
import assert from 'node:assert/strict'
import {charCount,defaultKeywords,checkKeywords} from '../src/keywords.ts'

test('AP keyword hints use compounds and are editable with aliases', () => {
  const terms=defaultKeywords('一般業務端末から管理画面へのアクセスを防ぐため。')
  assert.deepEqual(terms,['一般業務端末','管理画面','アクセス'])
  assert.deepEqual(checkKeywords('不正なアクセスを防ぐため。',terms).map(t=>t.found),[false,false,true])
  assert.deepEqual(checkKeywords('業務端末で ｈｔｔｐｓを使う',['一般業務端末｜業務端末','TLS|HTTPS','   ']).map(t=>t.found),[true,true])
  assert.equal(checkKeywords('1443',['443'])[0].found,false)
  assert.equal(checkKeywords('192.168.1.30',['192.168.1.3'])[0].found,false)
  assert.equal(checkKeywords('ポート４４３を使う',['443'])[0].found,true)
})

test('character counts exclude line breaks and combine marks', () => {
  assert.equal(charCount('が\n形\r\n𠮷'),3)
})
