import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {explanationLinks} from '../src/explanationLinks.ts'
import {mergeCatalog} from '../src/catalog.ts'

const morning = JSON.parse(readFileSync(new URL('../public/morning.json', import.meta.url), 'utf8'))

test('Every bundled morning question has two links to its explanation', () => {
  assert.equal(morning.length, 2640)
  for (const question of morning) {
    const links = explanationLinks(question.id)
    assert.equal(links.length, 2, question.id)
    assert.equal(links[0].label, '解説（応用情報技術者試験.com）')
    assert.equal(links[1].label, '解説（ぱすてく）')

    const url = new URL(links[0].url)
    const [, eraYear, period, number] = question.id.match(/^\d{4}[rh](\d{2})(a|h|o|tokubetsu)-am-(\d{1,2})$/) ?? []
    const slug = period === 'a' || period === 'o' ? 'aki' : period === 'h' ? 'haru' : 'toku'
    assert.equal(url.origin, 'https://www.ap-siken.com')
    assert.equal(url.pathname, `/s/kakomon/${eraYear}_${slug}/q${number}.html`, question.id)

    const series = new URL(links[1].url)
    assert.equal(series.origin, 'https://pasuteku.com')
    assert.equal(series.pathname, `/sets/${question.id.split('-am-')[0]}-ap-am`, question.id)
    assert.equal(series.hash, `#q${number}`, question.id)
  }
})

test('The special session, October 2020, and recent seasonal IDs use the expected pages', () => {
  const examples = new Map([
    ['2011h23tokubetsu-am-80', 'https://www.ap-siken.com/s/kakomon/23_toku/q80.html'],
    ['2020r02o-am-1', 'https://www.ap-siken.com/s/kakomon/02_aki/q1.html'],
    ['2025r07a-am-40', 'https://www.ap-siken.com/s/kakomon/07_aki/q40.html'],
    ['2025r07h-am-1', 'https://www.ap-siken.com/s/kakomon/07_haru/q1.html'],
    ['2009h21h-am-80', 'https://www.ap-siken.com/s/kakomon/21_haru/q80.html'],
  ])
  for (const [id, expected] of examples) assert.equal(explanationLinks(id)[0]?.url, expected)
  assert.equal(explanationLinks('2011h23tokubetsu-am-80')[1]?.url, 'https://pasuteku.com/sets/2011h23tokubetsu-ap-am#q80')
  assert.equal(explanationLinks('2020r02o-am-1')[1]?.url, 'https://pasuteku.com/sets/2020r02o-ap-am#q1')
})

test('Unknown questions and invalid numbers do not create external links', () => {
  for (const id of [
    '', 'custom-example-am-1', '2025r07a-pm-1', '2025r07a-am-0', '2025r07a-am-81',
    '2025r07a-am-01', '2025r07a-am-1#fragment',
    '2026r08a-am-1', '2020r02h-am-10','2019h01a-am-1',
  ]) assert.deepEqual(explanationLinks(id), [], id)
})

test('The local explanations cover both 2025 sittings and align with the answer keys', () => {
  const explanations=JSON.parse(readFileSync(new URL('../public/explanations.json', import.meta.url),'utf8'))
  const expected = mergeCatalog(morning,[],explanations).filter(question => question.year===2025)
  assert.equal(expected.length,160)
  assert.equal(Object.keys(explanations).length,expected.length)
  for (const question of expected) {
    const {explanation,answer}=question.parts[0]
    assert.equal(typeof explanation, 'string', question.id)
    assert.ok([...explanation].length >= 120 && [...explanation].length <= 220, question.id)
    for(const [,letter] of explanation.matchAll(/正答は([アイウエ])/gu))assert.equal(letter,answer,question.id)
    for(const [,first,second] of explanation.matchAll(/(?:答えは|正解は|よって|したがって|選択肢)([アイウエ])です。|(?<![ァ-ヶ])([アイウエ])が正解です。/gu)){
      assert.equal(first??second,answer,question.id)
    }
  }
  assert.match(explanations['2025r07a-am-6'],/m\/2＋n\/\(2m\)/)
  assert.match(explanations['2025r07a-am-35'],/119\.3/)
})
