import test from 'node:test'
import assert from 'node:assert/strict'
import {linkKind,origin} from '../scripts/gui/links.mjs'

test('The desktop window keeps local study pages and PDFs in the app',()=>{
  assert.equal(linkKind(origin+'/#ai'),'main')
  assert.equal(linkKind(origin+'/ipa/2025r07a_ap_am_qs.pdf#page=1'),'pdf')
  assert.equal(linkKind('blob:'+origin+'/abc'),'pdf')
  for(const url of ['https://www.ipa.go.jp/test','https://www.ap-siken.com/','https://pasuteku.com/sets/']){
    assert.equal(linkKind(url),'external')
  }
  for(const url of ['file:///tmp/test','javascript:void(0)','data:text/html,hi','https://pasuteku.com.invalid/',
    'http://127.0.0.1:3333/','https://user:pass@www.ipa.go.jp','blob:https://example.org/test',origin+'/api/ap-tutor/setup']){
    assert.equal(linkKind(url),'deny')
  }
})
