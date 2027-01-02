import {chromium,expect} from '@playwright/test'
import {existsSync,readFileSync} from 'node:fs'
import {emptyStudy,makeAttempt} from '../src/model.ts'
import {control} from '../src/cbt/fields.ts'

const base=process.env.BASE_URL??'http://127.0.0.1:5173/'
const executablePath=process.env.CHROME||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined)
const browser=await chromium.launch({executablePath,headless:true})
const page=await browser.newPage({viewport:{width:1366,height:768},locale:'ja-JP'})
page.setDefaultTimeout(15000)
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
const q=JSON.parse(readFileSync(new URL('../public/written.json',import.meta.url))).find(q=>q.id==='2023r05h-pm-10')
const index=type=>q.parts.findIndex((_,i)=>control(q,i).type===type)
const role=(type,name)=>page.getByRole(type,{name,exact:true})
const button=name=>role('button',name)
const part=i=>page.locator('#pw-part-'+i)
const input=i=>page.locator('#response-'+i)
const save=async()=>{
  await expect(page.locator('#root')).not.toHaveAttribute('aria-busy','true')
  await expect(page.locator('.write-error')).toHaveCount(0)
}
try{
  await page.goto(base)
  await expect(button('分野から選ぶ')).toBeVisible()
  const task={qid:q.id}
  const data=emptyStudy()
  data.session={tasks:[task],position:0,stage:'answer',current:makeAttempt(task,q),completed:[],review:false,activePart:0}
  // Isolated browser profile and synthetic answers only.
  await page.evaluate(data=>new Promise((resolve,reject)=>{
    const open=indexedDB.open('ap-study-v1')
    open.onerror=()=>reject(open.error)
    open.onsuccess=()=>{
      const db=open.result,tx=db.transaction('study','readwrite')
      tx.objectStore('study').put({revision:0,split:false,data},'state')
      tx.oncomplete=()=>{db.close();resolve()}
      tx.onabort=()=>reject(tx.error)
    }
  }),data)
  await page.goto(base+'?practice-written-test=1#exam')
  await expect(role('heading','解答欄')).toBeVisible()
  const buttons=index('buttons'),multi=index('multi'),dropdown=index('dropdown'),line=index('line'),para=index('paragraph')
  for(const i of [buttons,multi,dropdown,line,para])if(i<0)throw Error('Missing field type')
  const opt=control(q,buttons).options[0]
  await part(buttons).getByRole('button',{name:opt,exact:true}).click()
  await expect(part(buttons).getByRole('button',{name:opt,exact:true})).toHaveAttribute('aria-pressed','true')
  await part(buttons).getByRole('button',{name:opt,exact:true}).click()
  await expect(part(buttons).getByRole('button',{name:opt,exact:true})).toHaveAttribute('aria-pressed','false')
  const checks=part(multi).getByRole('checkbox')
  await checks.nth(1).check()
  await checks.nth(2).check()
  const options=control(q,dropdown).options
  await part(dropdown).getByRole('combobox').selectOption(options[0])
  await input(line).fill('123')
  await input(para).fill('甲'.repeat(21))
  await expect(part(para).getByText('1字超過')).toBeVisible()
  await button('解答欄の設定').click()
  const limit=role('combobox','字数制限')
  await expect(limit).toHaveValue('warn')
  await limit.selectOption('strict')
  await expect(input(para)).toBeFocused()
  await expect(page.locator('.pw-head select')).toHaveValue('warn')
  await input(para).fill('甲'.repeat(18))
  await button('解答欄の設定').click()
  await limit.selectOption('strict')
  await expect(limit).toHaveValue('strict')
  // Exercise composition through Chromium's input API. The limit applies
  // after the Japanese input is committed.
  await input(para).focus()
  const ime=await page.context().newCDPSession(page)
  await ime.send('Input.imeSetComposition',{text:'あいう',selectionStart:3,selectionEnd:3})
  await ime.send('Input.insertText',{text:'あいう'})
  await expect(input(para)).toHaveValue('甲'.repeat(18)+'あい')
  await ime.detach()
  await input(para).fill('甲'.repeat(18))
  // Copy from another field, then paste into the middle of a nearly full answer.
  const other=q.parts.findIndex((p,i)=>i!==para&&control(q,i).type==='paragraph')
  await input(other).fill('乙'.repeat(5))
  await input(other).focus()
  await input(other).evaluate(el=>el.setSelectionRange(0,5))
  await part(other).getByRole('button',{name:'コピー'}).click()
  await input(para).evaluate(el=>{el.focus();el.setSelectionRange(9,9)})
  await part(para).getByRole('button',{name:'ペースト'}).click()
  await expect(input(para)).toHaveValue('甲'.repeat(9)+'乙'.repeat(2)+'甲'.repeat(9))
  await expect.poll(()=>input(para).evaluate(el=>el.selectionStart)).toBe(11)
  await part(para).getByRole('button',{name:/下書きメモ/}).click()
  await part(para).getByPlaceholder('考え方や迷った点を記入').fill('根拠を確認する')
  await part(para).getByRole('checkbox',{name:q.parts[para].label+'を後で見直す'}).check()
  await button('解答状況').click()
  await expect(role('region','解答状況一覧')).toBeVisible()
  await page.locator('.pw-tile').nth(para).click()
  await expect(input(para)).toBeFocused()
  await save()
  await page.reload()
  await expect(role('heading','解答欄')).toBeVisible()
  await button('解答欄の設定').click()
  await expect(limit).toHaveValue('strict')
  await expect(input(para)).toHaveValue('甲'.repeat(9)+'乙'.repeat(2)+'甲'.repeat(9))
  await expect(part(para).getByRole('checkbox',{name:q.parts[para].label+'を後で見直す'})).toBeChecked()
  await expect(part(dropdown).getByRole('combobox')).toHaveValue(options[0])
  await part(para).getByRole('button',{name:/下書きメモ/}).click()
  await expect(part(para).getByPlaceholder('考え方や迷った点を記入')).toHaveValue('根拠を確認する')
  await button('後で見直す').click()
  await button('解答状況').click()
  await expect(page.locator('.pw-tile.flagged')).toHaveCount(q.parts.length)
  await page.getByRole('button',{name:'閉じる',exact:true}).last().click()
  await button('答え合わせ').click()
  await button('提出して確認').click()
  await expect(page.getByRole('heading',{name:/答え合わせ/})).toBeVisible()
  if(errors.length)throw Error(errors.join('\n'))
  console.log('通常演習の5形式、字数制限、貼り付け、見直し、再開を確認しました。')
}finally{await browser.close()}
