import {chromium} from '@playwright/test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {existsSync} from 'node:fs'
const base=process.env.BASE_URL??'http://127.0.0.1:5173/'
const out=process.env.QA_DIR||'test-results/ui'
await fs.mkdir(out,{recursive:true})
const executablePath=process.env.CHROME||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined)
const browser=await chromium.launch({executablePath,headless:true})
const page=await browser.newPage({viewport:{width:1440,height:900},locale:'ja-JP'})
const errors=[]
page.setDefaultTimeout(20000)
page.on('pageerror',e=>{console.log(e);errors.push(e.message)})
page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.log(m.text().slice(0,300))})
const btn=s=>page.getByRole('button',{name:s,exact:true}).first()
const click=async s=>btn(s).click()
const shot=async s=>{await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(220);await page.screenshot({path:out+'/'+s+'.png'});console.log(s,await page.title())}
const text=s=>page.getByText(s,{exact:true}).first()
const goto=async r=>{await page.goto(base+'#'+r);await page.waitForTimeout(280)}
try{
  await page.goto(base)
  await btn('分野から選ぶ').waitFor()
  await shot('first')
  await click('分野から選ぶ')
  await shot('fields')
  await page.locator('.field-card').filter({hasText:'ネットワーク'}).first().click()
  await shot('setup')
  await click('演習を開始')
  await page.locator('canvas').first().waitFor({timeout:30000})
  await page.locator('#response-0').fill('L3SW0')
  await page.locator('#response-1').fill('社外のメールサーバから送信されたメールを中継する処理')
  await shot('written')
  await page.waitForTimeout(350)
  await page.reload()
  await page.locator('canvas').waitFor()
  assert.equal(await page.locator('textarea').first().inputValue(),'L3SW0')
  const book=page.locator('.booklet').first()
  const pageMode=book.getByRole('button',{name:'ページ切り替え',exact:true})
  const scrollMode=book.getByRole('button',{name:'連続スクロール',exact:true})
  const waitForPdfPosition=expected=>page.waitForFunction(
    value=>document.querySelector('.booklet .pdf-position')?.textContent?.trim()===value,
    expected
  )
  await page.waitForFunction(()=>/^1\s*\/\s*\d+$/.test(document.querySelector('.booklet .pdf-position')?.textContent?.trim()??''))
  const initialPosition=(await book.locator('.pdf-position').textContent()??'').trim()
  assert.match(initialPosition,/^1\s*\/\s*\d+$/)
  const pageCount=Number(initialPosition.split('/')[1].trim())
  assert.ok(pageCount>=3)
  await waitForPdfPosition(`1 / ${pageCount}`)
  assert.equal(await pageMode.getAttribute('aria-pressed'),'true')
  assert.equal(await scrollMode.getAttribute('aria-pressed'),'false')
  const firstPageValue=await book.locator('.pdf-pages .sheet[data-page]').first().getAttribute('data-page')
  const firstPageNumber=Number(firstPageValue)
  assert.ok(firstPageValue&&Number.isInteger(firstPageNumber)&&firstPageNumber>=1)
  await book.getByRole('button',{name:'次のページ',exact:true}).click()
  await waitForPdfPosition(`2 / ${pageCount}`)
  assert.equal(
    await book.locator('.pdf-pages .sheet[data-page]').first().getAttribute('data-page'),
    String(firstPageNumber+1)
  )
  await scrollMode.click()
  assert.equal(await scrollMode.getAttribute('aria-pressed'),'true')
  assert.equal(await pageMode.getAttribute('aria-pressed'),'false')
  await waitForPdfPosition(`2 / ${pageCount}`)
  const thirdPageNumber=firstPageNumber+2
  const thirdPage=book.locator(`.pdf-pages .sheet[data-page="${thirdPageNumber}"]`)
  await thirdPage.waitFor()
  await book.locator('.pdf-pages').evaluate((pane,pageNumber)=>{
    const sheet=pane.querySelector(`.sheet[data-page="${pageNumber}"]`)
    if(!sheet)throw new Error('連続スクロールの対象ページがありません。')
    pane.scrollTop+=sheet.getBoundingClientRect().top-pane.getBoundingClientRect().top
  },thirdPageNumber)
  await waitForPdfPosition(`3 / ${pageCount}`)
  await pageMode.click()
  assert.equal(await pageMode.getAttribute('aria-pressed'),'true')
  assert.equal(await scrollMode.getAttribute('aria-pressed'),'false')
  await waitForPdfPosition(`3 / ${pageCount}`)
  await page.waitForFunction(pageNumber=>{
    const pane=document.querySelector('.booklet .pdf-pages')
    const sheet=pane?.querySelector(`.sheet[data-page="${pageNumber}"]`)
    if(!pane||!sheet)return false
    return Math.abs(sheet.getBoundingClientRect().top-pane.getBoundingClientRect().top)<3
  },thirdPageNumber)
  await click('次のページ')
  await click('拡大')
  await click('中断する')
  await shot('pause')
  await click('保存して中断')
  await shot('home')
  await click('続きから解く')
  await click('答え合わせ')
  await click('提出して確認')
  await click('○ 正解')
  await click('次の未採点へ')
  await page.locator('.ex-check .part').waitFor()
  await shot('check')
  await click('＋ 注釈を追加')
  await page.getByLabel('注釈の内容').fill('送信元だけでなく、宛先も社外であることを明記する。')
  await click('注釈を保存')
  await click('△ 部分正解')
  await shot('note')
  const n=await page.locator('.ex-tab').count()
  for(let i=2;i<n;i++){await click('次の未採点へ');await click('○ 正解')}
  await click('採点を保存')
  await shot('result')
  await click('復習一覧へ')
  await shot('review')
  await click('間違いノート')
  await shot('notes')
  await goto('fields/choice')
  await page.locator('.field-card').filter({hasText:'ネットワーク'}).first().click()
  await click('演習を開始')
  await page.locator('canvas').first().waitFor({timeout:30000})
  await shot('choice')
  await click('ア')
  await shot('feedback')
  await click('結果を見る')
  await goto('manage')
  await shot('manage')
  await goto('backup')
  await shot('backup')
  await goto('stats')
  await shot('stats')
  assert.deepEqual(errors,[])
} catch(e){
  console.log((await page.locator('body').innerText()).slice(-950))
  await shot('failure')
  throw e
} finally{await browser.close()}
