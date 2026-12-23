import {chromium,expect} from '@playwright/test'
import {mkdir} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import assert from 'node:assert/strict'

const base=process.env.BASE_URL??'http://127.0.0.1:5173/'
const out=process.env.QA_DIR||'test-results/ui'
await mkdir(out,{recursive:true})
const executablePath=process.env.CHROME||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined)
const browser=await chromium.launch({executablePath})
const desktop={width:1366,height:768}, phone={width:390,height:844}
const page=await browser.newPage({viewport:desktop,locale:'ja-JP'})
const errors=[],calls=[]
page.setDefaultTimeout(10000)
page.on('pageerror',err=>errors.push(err.message))
page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,250))})
await page.route('**/api/ap-tutor**',async route=>{
  calls.push(route.request().url())
  await route.fulfill({json:{}})
})
const role=(type,name)=>page.getByRole(type,{name,exact:typeof name==='string'})
const btn=name=>role('button',name)
const click=name=>btn(name).click()
const heading=name=>expect(role('heading',name)).toBeVisible()
const paper=()=>role('region','問題文').locator('canvas').first().waitFor()
const shot=async name=>{
  await expect(page.locator('vite-error-overlay')).toHaveCount(0)
  await page.evaluate(()=>document.fonts.ready)
  await page.screenshot({path:out+'/cbt-'+name+'.png'})
}
const start=async(practice=false)=>{
  await click(practice?'練習を開始':'本番模試を開始')
  await expect(role('dialog','開始の確認')).toBeVisible()
  await click('開始する')
  await expect(page.getByRole('timer')).toBeVisible()
}
async function choice(){
  await page.goto(base+'#cbt')
  await heading('CBT演習')
  await expect(page).toHaveTitle(/CBT演習｜AP 演習ノート/)
  await shot('lobby')
  await start()
  await paper()
  await heading('応用情報技術者試験 科目A試験')
  await expect(page.getByRole('timer')).toHaveText(/残り時間 (150:00|149:5\d)/)
  await expect(btn('一時停止')).toHaveCount(0)
  await expect(page.getByText(/正答|不正解|解説/)).toHaveCount(0)
  await click('イ')
  await click('イ')
  await expect(btn('イ')).toHaveAttribute('aria-pressed','false')
  await click('エ')
  await click('後で見直す')
  await shot('a')
  await click('次の問題')
  await click('解答状況')
  await expect(btn('問2 未解答 解答中')).toBeVisible()
  await shot('a-status')
  await click('問1 解答済み 後で見直す')
  await expect(btn('エ')).toHaveAttribute('aria-pressed','true')
  await page.reload()
  await paper()
  await expect(role('checkbox','この問題を後で見直す')).toBeChecked()
  await expect(btn('エ')).toHaveAttribute('aria-pressed','true')
  await click('試験終了')
  await expect(btn('いいえ')).toBeFocused()
  await page.keyboard.press('Escape')
  await page.clock.fastForward(150*60000)
  await heading('CBT演習結果')
  await expect(page.getByText(/時間切れで終了/).first()).toBeVisible()
  await page.reload()
  await click('結果・履歴へ')
  await expect(page.getByRole('row')).toHaveCount(2)
  await click('CBT練習')
  await page.getByLabel(/問題数/).fill('3')
  await page.getByLabel(/制限時間/).fill('5')
  await start(true)
  await click('ア')
  await click('一時停止')
  await click('保存して中断')
  await page.clock.fastForward(600000)
  await page.reload()
  await click('続きから解く')
  await expect(btn('ア')).toHaveAttribute('aria-pressed','true')
  await page.setViewportSize(phone)
  await paper()
  await shot('a-small')
  await click('次の問題')
  await click('試験終了')
  await click('はい')
  await heading('CBT演習結果')
  await page.setViewportSize(desktop)
  console.log('CBT A / mock deadline, persisted answers, status, practice pause and manual submission')
}

try{
  await page.clock.install()
  await choice()
  assert.deepEqual(calls,[])
  assert.deepEqual(errors,[])
} catch(e) {
  console.error(errors)
  await page.screenshot({path:out+'/cbt-failure.png'}).catch(()=>{})
  throw e
} finally {
  await browser.close()
}
