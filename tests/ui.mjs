import {chromium,expect} from '@playwright/test'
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
// Reload bypasses the pending-write dialog. Wait for the IndexedDB transaction
// as well as the React render before asserting that a setting survived.
async function reload(){
  await expect(page.locator('#root')).not.toHaveAttribute('aria-busy','true')
  await expect(page.locator('.write-error')).toHaveCount(0)
  await page.reload()
}
try{
  // These tests must never consume a real ChatGPT allowance.
  const calls=[]
  const selections=[]
  const checks=[]
  const catalogs=[]
  const setupActions=[]
  const aiSwitch=page.getByRole('switch',{name:'AI連携',exact:true})
  const model=page.getByRole('combobox',{name:'使用するモデル',exact:true})
  const effort=page.getByRole('combobox',{name:'推論強度',exact:true})
  const models=[
    {id:'model-one',name:'モデル 1',efforts:['low','medium','high'],defaultEffort:'medium',isDefault:true},
    {id:'model-two',name:'モデル 2',efforts:['medium','xhigh'],defaultEffort:'medium',isDefault:false}
  ]
  await page.route('**/api/ap-tutor/models',async route=>{
    catalogs.push(route.request().postDataJSON())
    if(catalogs.length===1)return route.fulfill({status:503,json:{error:'モデル一覧を取得できませんでした。'}})
    await route.fulfill({json:{models}})
  })
  await page.route('**/api/ap-tutor/setup',async route=>{
    const {action}=route.request().postDataJSON()
    setupActions.push(action)
    if(action==='inspect'&&setupActions.filter(value=>value==='inspect').length>1){
      await new Promise(resolve=>setTimeout(resolve,900))
    }
    const state=action==='inspect'?{installed:setupActions.includes('install'),loggedIn:setupActions.includes('login'),managed:setupActions.includes('install')}:
      action==='install'?{installed:true,loggedIn:false,managed:true}:
      {installed:true,loggedIn:true,managed:true}
    try{await route.fulfill({json:state})}catch{}
  })
  await page.route('**/api/ap-tutor/status',async route=>{
    checks.push(route.request().postDataJSON())
    await route.fulfill({json:{ready:true}})
  })
  await page.route('**/api/ap-tutor',async route=>{
    const body=route.request().postDataJSON()
    calls.push(body.qid)
    selections.push([body.model,body.effort])
    const json=body.items?{items:body.items.map(({index})=>({index,grade:'ok',reason:'採点テスト',correction:'解答例',tip:'ポイント'}))}:
      {reason:'解説テスト',options:'選択肢の比較',tip:'ポイント'}
    await route.fulfill({json})
  })
  await page.goto(base)
  await btn('分野から選ぶ').waitFor()
  await shot('first')
  await goto('settings')
  await click('AI連携')
  await page.getByText('Codex CLI が見つかりません',{exact:true}).waitFor()
  assert.equal(catalogs.length,0)
  await shot('codex-install')
  await click('Codex CLI をインストール')
  await page.getByText('ChatGPT へのログインが必要です',{exact:true}).waitFor()
  await shot('codex-login')
  await click('ChatGPT にログイン')
  await click('モデル一覧を再取得')
  await model.locator('option[value="model-one"]').waitFor({state:'attached'})
  assert.equal(await model.inputValue(),'')
  assert.equal(await effort.inputValue(),'low')
  await effort.selectOption('high')
  await model.selectOption('model-two')
  assert.equal(await effort.inputValue(),'medium')
  assert.equal(await effort.locator('option[value="high"]').count(),0)
  await page.getByText(/前の推論強度を使えない/).waitFor()
  await effort.selectOption('xhigh')
  await reload()
  await model.locator('option[value="model-one"]').waitFor({state:'attached'})
  assert.equal(await model.inputValue(),'model-two')
  assert.equal(await effort.inputValue(),'xhigh')
  assert.deepEqual(setupActions,['inspect','install','login','inspect'])
  assert.deepEqual(catalogs,[{},{},{}])
  await goto('home')
  await click('午前の解説')
  await page.getByRole('searchbox').fill('令和7年 秋期 午前 問4')
  await click('解説')
  await page.getByText(/CRCの送信側/).first().waitFor()
  await click('次の解説')
  await page.locator('.mg-preview-head').getByText(/問40$/).waitFor()
  await click('前の解説')
  await page.getByText(/CRCの送信側/).first().waitFor()
  await page.locator('.mg-preview canvas').first().waitFor()
  await shot('morning-explanation')
  await click('閉じる')
  await page.getByRole('searchbox').fill('令和6年 秋期 午前 問30')
  await click('解説')
  await btn('詳しい解説を読む').waitFor()
  assert.deepEqual(calls,[])
  await click('AI解説を作成して保存')
  await text('解説テスト').waitFor()
  assert.deepEqual(selections,[['model-two','xhigh']])
  await click('閉じる')
  await goto('settings')
  await click('AI連携')
  await aiSwitch.waitFor()
  assert.equal(await aiSwitch.isChecked(),true)
  assert.deepEqual(checks,[])
  await click('接続を確認')
  await page.getByText(/プラン内の利用枠を確認できました/).waitFor()
  assert.deepEqual(checks,[{}])
  await click('状態を再確認')
  await page.getByText('設定を確認しています…',{exact:true}).waitFor()
  await click('中止')
  await page.getByText(/処理を中止しました/).waitFor()
  assert.equal(setupActions.at(-1),'inspect')
  await shot('ai-on')
  await model.selectOption('model-one')
  await effort.selectOption('high')
  const catalogCount=catalogs.length
  const setupCount=setupActions.length
  await aiSwitch.click()
  await page.getByText(/AIへの送信を停止/).waitFor()
  await reload()
  await aiSwitch.waitFor()
  assert.equal(await aiSwitch.isChecked(),false)
  assert.equal(await btn('接続を確認').count(),0)
  assert.equal(await model.count(),0)
  assert.equal(catalogs.length,catalogCount)
  assert.equal(setupActions.length,setupCount)
  await shot('ai-off')
  await goto('manage/morning')
  await page.getByRole('searchbox').fill('令和6年 秋期 午前 問31')
  await click('解説')
  await btn('詳しい解説を読む').waitFor()
  assert.equal(await btn('AI解説を作成して保存').count(),0)
  await click('閉じる')
  await page.getByRole('searchbox').fill('令和6年 秋期 午前 問30')
  await click('解説')
  await text('解説テスト').waitFor()
  assert.deepEqual(calls,['2024r06a-am-30'])
  await click('閉じる')
  await goto('home')
  await text('最初の演習を始めましょう').waitFor()
  await goto('years')
  await shot('years')
  await goto('home')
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
  await reload()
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
  await btn('○ 正解').waitFor()
  assert.equal(await btn('この大問をAIで採点').count(),0)
  await click('○ 正解')
  await click('次の未採点へ')
  await page.locator('.ex-check .part').waitFor()
  await shot('check')
  await expect(page.getByRole('tab',{name:'採点補助'})).toHaveAttribute('aria-selected','true')
  await expect(page.locator('.ex-check .ok').first()).toBeHidden()
  await page.locator('.pr-words summary').click()
  await expect(page.locator('.ex-check .ok').first()).toBeVisible()
  await click('＋ 注釈を追加')
  await page.getByLabel('注釈の内容').fill('送信元だけでなく、宛先も社外であることを明記する。')
  await page.getByRole('tab',{name:'履歴'}).click()
  await page.getByRole('tab',{name:'メモ・注釈'}).click()
  await expect(page.getByLabel('注釈の内容')).toHaveValue('送信元だけでなく、宛先も社外であることを明記する。')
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
  await expect(btn('AIに質問する')).toHaveCount(0)
  await click('その他の操作')
  await click('資料')
  await expect(page.getByRole('link',{name:'解説（応用情報技術者試験.com）'})).toBeVisible()
  await click('閉じる')
  await click('結果を見る')
  await goto('manage')
  await shot('manage')
  await goto('backup')
  await shot('backup')
  await goto('stats')
  await shot('stats')
  assert.deepEqual(calls,['2024r06a-am-30'])
  assert.deepEqual(checks,[{}])
  await goto('ai')
  await aiSwitch.click()
  await btn('接続を確認').waitFor()
  await model.locator('option[value="model-two"]').waitFor({state:'attached'})
  assert.equal(await model.inputValue(),'model-one')
  assert.equal(await effort.inputValue(),'high')
  await goto('setup/'+encodeURIComponent(JSON.stringify({mode:'written',term:'令和7年 秋期',field:'',count:1,order:'新しい順',target:'すべて'})))
  await click('演習を開始')
  await page.getByLabel('設問1 aの解答',{exact:true}).selectOption('ク')
  await click('答え合わせ')
  await click('提出して確認')
  await click('△ 部分正解')
  await click('AIに添削してもらう')
  assert.deepEqual(calls,['2024r06a-am-30'])
  await click('この大問をAIで採点')
  await text('採点テスト').waitFor()
  assert.deepEqual(selections,[['model-two','xhigh'],['model-one','high']])
  await reload()
  await text('採点テスト').waitFor()
  assert.equal(await btn('△ 部分正解').getAttribute('aria-pressed'),'true')
  assert.deepEqual(calls,['2024r06a-am-30','2025r07a-pm-1'])
  await click('採点を保存')
  await goto('ai')
  await aiSwitch.click()
  await goto('notes')
  await page.locator('.nt-row-title').first().click()
  await text('採点テスト').waitFor()
  assert.deepEqual(calls,['2024r06a-am-30','2025r07a-pm-1'])
  assert.deepEqual(errors,[])

  const browserSettings=await browser.newPage({viewport:{width:1280,height:820},locale:'ja-JP'})
  await browserSettings.goto(base+'#settings')
  await browserSettings.getByRole('heading',{name:'表示設定',exact:true}).waitFor()
  assert.equal(await browserSettings.getByRole('heading',{name:'アプリの更新',exact:true}).count(),0)
  await browserSettings.close()

  const updatePage=await browser.newPage({viewport:{width:1280,height:820},locale:'ja-JP'})
  await updatePage.addInitScript(()=>{
    let value={version:'2.0.0',automatic:true,status:'current',checkedAt:Date.now()}
    let fail=true
    const listeners=new Set()
    const copy=()=>({...value})
    const publish=next=>{value=next;for(const listener of listeners)listener(copy())}
    window.apUpdates={
      state:async()=>copy(),
      setAutomatic:async enabled=>{
        publish({...value,automatic:enabled})
        return copy()
      },
      check:async()=>{
        publish({...value,status:'checking',error:undefined})
        setTimeout(()=>{
          if(fail){
            fail=false
            publish({...value,status:'error',error:'接続を確認できません。'})
          }else{
            publish({...value,status:'ready',latest:'2.1.0',progress:100})
          }
        },50)
        return copy()
      },
      restart:async()=>{window.__updateRestarts=(window.__updateRestarts||0)+1},
      subscribe:listener=>{listeners.add(listener);return()=>listeners.delete(listener)}
    }
  })
  const updateErrors=[]
  updatePage.on('pageerror',e=>updateErrors.push(e.message))
  await updatePage.goto(base+'#settings')
  const updateSwitch=updatePage.getByRole('switch',{name:'アプリを自動更新する'})
  await updateSwitch.waitFor()
  assert.equal(await updateSwitch.isChecked(),true)
  await updatePage.getByText('起動時と6時間ごとに確認します。',{exact:false}).waitFor()
  await updateSwitch.click()
  assert.equal(await updateSwitch.isChecked(),false)
  await updatePage.getByText('自動確認と終了時の自動適用を停止しています。',{exact:false}).waitFor()
  await updatePage.getByRole('button',{name:'更新を確認',exact:true}).click()
  await updatePage.getByRole('alert').getByText('接続を確認できません。').waitFor()
  await updatePage.getByRole('button',{name:'もう一度確認',exact:true}).click()
  await updatePage.getByText('バージョン 2.1.0 を適用できます。',{exact:true}).waitFor()
  updatePage.once('dialog',dialog=>dialog.dismiss())
  await updatePage.getByRole('button',{name:'更新して再起動',exact:true}).click()
  assert.equal(await updatePage.evaluate(()=>window.__updateRestarts||0),0)
  updatePage.once('dialog',dialog=>dialog.accept())
  await updatePage.getByRole('button',{name:'更新して再起動',exact:true}).click()
  await updatePage.waitForFunction(()=>window.__updateRestarts===1)
  assert.deepEqual(updateErrors,[])
  await updatePage.close()
} catch(e){
  console.log((await page.locator('body').innerText()).slice(-950))
  await shot('failure')
  throw e
} finally{await browser.close()}
