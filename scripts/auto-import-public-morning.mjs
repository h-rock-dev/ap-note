// Import newly published, official AP morning papers when the answer PDF is
// machine-readable. CBT questions are intentionally absent from IPA archives.
import {createHash, randomUUID} from 'node:crypto'
import {access, mkdir, readFile, rename, rm, writeFile} from 'node:fs/promises'
import {join, resolve} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs'

export const PAST_INDEX_URL = 'https://www.ipa.go.jp/shiken/mondai-kaiotu/index.html'
export const AUTO_PDF_ROOT = new URL('../public/ipa/auto/', import.meta.url)
export const EXTRA_INDEX_URL = new URL('../public/morning-extra.json', import.meta.url)
export const STATUS_URL = new URL('../public/ipa/update-status.json', import.meta.url)
const OFFICIAL_HOST = 'www.ipa.go.jp'
const maxPdfBytes = 128 * 1024 * 1024
const timeoutMs = 12_000
const indexCacheMs = 6 * 60 * 60 * 1000

const hrefs = html => Array.from(html.matchAll(/\bhref\s*=\s*(["'])(.*?)\1/gi), match => decodeHtml(match[2]))

function decodeHtml(value) {
  return value.replaceAll('&amp;', '&').replaceAll('&#x2F;', '/').replaceAll('&#39;', "'")
}

function officialUrl(value, base) {
  const url = new URL(value, base)
  if (url.protocol !== 'https:' || url.host !== OFFICIAL_HOST || url.username || url.password)
    throw new Error('IPA以外のURLは読み込めません。')
  return url
}

export function findAnnualPages(html, baseUrl = PAST_INDEX_URL) {
  const found = new Map()
  for (const href of hrefs(html)) {
    let url
    try { url = officialUrl(href, baseUrl) } catch { continue }
    if (!/^\/shiken\/mondai-kaiotu\/20\d{2}[hr]\d{2}\.html$/.test(url.pathname)) continue
    found.set(url.href, url)
  }
  return [...found.values()]
}

export function findMorningPairs(html, pageUrl) {
  const pairs = new Map()
  for (const href of hrefs(html)) {
    let url
    try { url = officialUrl(href, pageUrl) } catch { continue }
    const match = /\/(20\d{2}[hr]\d{2}[a-z]+)_ap_am_(qs|ans)\.pdf$/i.exec(url.pathname)
    if (!match) continue
    const period = match[1].toLowerCase()
    const item = pairs.get(period) ?? {period, pageUrl, qs:undefined, ans:undefined}
    item[match[2].toLowerCase()] = url.href
    pairs.set(period, item)
  }
  return [...pairs.values()]
}

export function missingMorningPairs(pairs, existingIds) {
  const ids = existingIds instanceof Set ? existingIds : new Set(existingIds)
  return pairs.filter(pair => !ids.has(pair.period + '-am-1'))
}

export function extractAnswerLetters(text) {
  const normalized = text.normalize('NFKC').replace(/[\s\u3000]/g, '')
  const answers = new Map()
  for (const [, rawNumber, answer] of normalized.matchAll(/問(\d{1,2})([アイウエ])/g)) {
    const number = Number(rawNumber)
    if (number < 1 || number > 80 || answers.has(number)) throw new Error('午前の正答番号が重複しているか範囲外です。')
    answers.set(number, answer)
  }
  if (answers.size !== 80 || Array.from({length:80},(_,i)=>i+1).some(n=>!answers.has(n)))
    throw new Error('午前の正答80問を一意に読み取れません。')
  return Array.from({length:80},(_,i)=>answers.get(i+1))
}

export function periodLabel(period) {
  const match = /^(\d{4})([hr])(\d{2})([a-z]+)$/i.exec(period)
  if (!match) throw new Error('試験回の識別子を確認できません。')
  const [, year, eraCode,, seasonCode] = match
  const era = eraCode.toLowerCase() === 'h' ? '平成' : '令和'
  const eraYear = Number(year) - (era === '平成' ? 1988 : 2018)
  const eraText = eraYear === 1 && era === '令和' ? '元' : String(eraYear)
  const season = ({h:'春期',a:'秋期',o:'10月',tokubetsu:'特別'})[seasonCode.toLowerCase()] ?? '公開回'
  return `${era}${eraText}年 ${season}`
}

export function makeMorningQuestions({period, answers, pdf, answerPdf, source, pageMap}) {
  if (!Array.isArray(answers) || answers.length !== 80 || answers.some(a=>!['ア','イ','ウ','エ'].includes(a)))
    throw new Error('午前の正答データを確認できません。')
  if (!Array.isArray(pageMap) || pageMap.length !== 80 || pageMap.some(v=>!Number.isInteger(v?.page)||!Array.isArray(v?.crop)||v.crop.length!==4))
    throw new Error('問ごとのページ位置を確認できません。')
  const term = periodLabel(period)
  return answers.map((answer, index) => {
    const number = index + 1
    const {page,crop} = pageMap[index]
    return {
      id:`${period}-am-${number}`, mode:'choice', title:`${term}　午前 問${number}`,
      field:'分野未分類（自動追加）', term, year:Number(period.slice(0,4)), number,
      pdf, page, endPage:page, crop, answerPdf, source,
      parts:[{label:`問${number}`, answer}],
    }
  })
}

export async function fetchOfficial(url, type = 'text') {
  const allowed = officialUrl(url, PAST_INDEX_URL)
  const response = await fetch(allowed, {redirect:'error', signal:AbortSignal.timeout(timeoutMs)})
  if (!response.ok) throw new Error(`IPAへの接続に失敗しました（HTTP ${response.status}）。`)
  const final = officialUrl(response.url || allowed.href, allowed.href)
  if (final.origin !== allowed.origin) throw new Error('IPA以外へ転送されたため取得を中止しました。')
  if (type === 'pdf') {
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (bytes.byteLength > maxPdfBytes || new TextDecoder().decode(bytes.subarray(0,5)) !== '%PDF-')
      throw new Error('IPAのPDFを確認できません。')
    return bytes
  }
  return response.text()
}

async function textFromPdf(bytes) {
  const task = getDocument({data:new Uint8Array(bytes), useSystemFonts:true})
  let document
  try {
    document = await task.promise
    let text = ''
    for (let pageNo=1; pageNo<=document.numPages; pageNo++) {
      const page = await document.getPage(pageNo)
      const content = await page.getTextContent()
      text += content.items.map(item => item.str ?? '').join('') + '\n'
      page.cleanup()
    }
    return {text, pageCount:document.numPages}
  } finally {
    await task.destroy().catch(()=>{})
  }
}

export async function readAnswerPdf(bytes) {
  const document=await textFromPdf(bytes)
  return {...document,answers:extractAnswerLetters(document.text)}
}

async function pixelsForPage(document,pageNumber) {
  const page = await document.getPage(pageNumber)
  const width = 1032
  const base = page.getViewport({scale:1})
  const viewport = page.getViewport({scale:width/base.width})
  const canvas = document.canvasFactory.create(Math.ceil(viewport.width),Math.ceil(viewport.height))
  try {
    await page.render({canvasContext:canvas.context,viewport}).promise
    const data = canvas.context.getImageData(0,0,canvas.canvas.width,canvas.canvas.height).data
    const gray = new Uint8Array(canvas.canvas.width*canvas.canvas.height)
    for(let i=0,j=0;i<data.length;i+=4,j++) gray[j]=data[i]
    return {gray,width:canvas.canvas.width,height:canvas.canvas.height}
  } finally {
    document.canvasFactory.destroy(canvas)
    page.cleanup()
  }
}

function templateValues(image) {
  const {gray,width,height} = image
  const values=[]
  for(let y=154;y<175;y++) for(let x=112;x<132;x++) values.push(gray[y*width+x])
  const mean=values.reduce((a,b)=>a+b,0)/values.length
  const centered=values.map(value=>value-mean)
  const deviation=Math.sqrt(centered.reduce((a,b)=>a+b*b,0))
  if(!deviation)throw new Error('問題番号の見本を読み取れません。')
  return {centered,deviation}
}

function matchAt(image,template,x,y) {
  const {gray,width,height}=image
  let total=0,count=0
  for(let dy=0;dy<21;dy++) for(let dx=0;dx<20;dx++){total+=gray[(y+dy)*width+x+dx];count++}
  const mean=total/count
  let dot=0,variance=0,index=0
  for(let dy=0;dy<21;dy++) for(let dx=0;dx<20;dx++){
    const value=gray[(y+dy)*width+x+dx]-mean
    dot+=value*template.centered[index++]
    variance+=value*value
  }
  const denominator=Math.sqrt(variance)*template.deviation
  return denominator?dot/denominator:0
}

function detectMarkers(image,template) {
  const {height}=image
  const samples=[]
  for(let y=55;y<=Math.min(1379,height-22);y++){
    let best={score:-1,x:92}
    // As in morning.py, stop before the boxed section heading and body text.
    for(let x=75;x<139;x++){
      const score=matchAt(image,template,x,y)
      if(score>best.score)best={score,x}
    }
    samples.push({y,...best})
  }
  const peaks=samples.filter((p,i)=>p.score>=.65&&
    (i===0||p.score>=samples[i-1].score)&&
    (i===samples.length-1||p.score>=samples[i+1].score))
  const selected=[]
  for(const peak of [...peaks].sort((a,b)=>b.score-a.score))
    if(selected.every(other=>Math.abs(other.y-peak.y)>=45))selected.push(peak)
  return selected.sort((a,b)=>a.y-b.y)
}

export async function locateQuestionPages(questionBytes,period) {
  const questionTask=getDocument({data:new Uint8Array(questionBytes),useSystemFonts:true})
  const templateTask=getDocument({data:new Uint8Array(await readFile(new URL('../public/ipa/2025r07a_ap_am_qs.pdf',import.meta.url))),useSystemFonts:true})
  let questionDocument,templateDocument
  try {
    ;[questionDocument,templateDocument]=await Promise.all([questionTask.promise,templateTask.promise])
    if(questionDocument.numPages<4||questionDocument.numPages>500)throw new Error('問題冊子のページ数を確認できません。')
    const sample=await pixelsForPage(templateDocument,4)
    const template=templateValues(sample)
    const markers=[]
    for(let pageNumber=3;pageNumber<=questionDocument.numPages;pageNumber++){
      const image=await pixelsForPage(questionDocument,pageNumber)
      for(const marker of detectMarkers(image,template))markers.push({...marker,pageNumber,image})
    }
    if(markers.length!==80)throw new Error(`問番号を80個検出できませんでした（${markers.length}個）。`)
    const pageMap=[]
    for(let index=0;index<markers.length;index++){
      const marker=markers[index],next=markers[index+1]
      if(index&&marker.pageNumber===markers[index-1].pageNumber&&marker.y-markers[index-1].y<45)
        throw new Error('問番号の位置が重複しています。')
      const footer=Number(period.slice(0,4))>=2022?1368:1352
      let bottom=Math.min(footer,marker.image.height)
      if(next?.pageNumber===marker.pageNumber)bottom=next.y-27
      const {gray,width}=marker.image
      let last=-1
      for(let y=Math.max(0,marker.y);y<bottom;y++){
        let ink=0
        for(let x=75;x<969&&x<width;x++) if(gray[y*width+x]<180)ink++
        if(ink>4)last=y
      }
      if(last<marker.y)throw new Error(`問${index+1}の掲載範囲を確認できません。`)
      pageMap.push({page:marker.pageNumber,crop:[.064,Math.max(0,marker.y-25)/marker.image.height,.954,Math.min(bottom,last+30)/marker.image.height]})
    }
    return pageMap
  } finally {
    await Promise.all([questionTask.destroy().catch(()=>{}),templateTask.destroy().catch(()=>{})])
  }
}

async function savePair(period, questionBytes, answerBytes, source, answerSource, directory) {
  const root = fileURLToPath(directory)
  const destination = join(root, period)
  try {
    await access(destination)
    const manifest=JSON.parse(await readFile(join(destination,'manifest.json'),'utf8'))
    const qHash=createHash('sha256').update(questionBytes).digest('hex')
    const aHash=createHash('sha256').update(answerBytes).digest('hex')
    if(manifest.source!==source||manifest.answerSource!==answerSource||manifest.questionSha256!==qHash||manifest.answerSha256!==aHash)
      throw new Error(`既存の自動追加PDFが公式資料と異なります（${period}）。上書きせず確認を保留しました。`)
    return {pdf:`/ipa/auto/${period}/am_qs.pdf`,answerPdf:`/ipa/auto/${period}/am_ans.pdf`}
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  await mkdir(root, {recursive:true})
  const temporary = join(root, `.import-${period}-${randomUUID()}`)
  await mkdir(temporary, {recursive:false})
  try {
    await Promise.all([
      writeFile(join(temporary,'am_qs.pdf'), questionBytes, {flag:'wx'}),
      writeFile(join(temporary,'am_ans.pdf'), answerBytes, {flag:'wx'}),
      writeFile(join(temporary,'manifest.json'),JSON.stringify({
        source,answerSource,
        questionSha256:createHash('sha256').update(questionBytes).digest('hex'),
        answerSha256:createHash('sha256').update(answerBytes).digest('hex'),
      },null,2)+'\n',{flag:'wx'}),
    ])
    await rename(temporary, destination)
  } catch (error) {
    await rm(temporary, {recursive:true, force:true})
    throw error
  }
  return {pdf:`/ipa/auto/${period}/am_qs.pdf`, answerPdf:`/ipa/auto/${period}/am_ans.pdf`}
}

async function readArray(url) {
  try {
    const value = JSON.parse(await readFile(fileURLToPath(url),'utf8'))
    if (!Array.isArray(value)) throw new Error('自動追加索引が配列ではありません。')
    return value
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

export async function writeJson(url, value) {
  const path = fileURLToPath(url)
  await mkdir(new URL('.',url), {recursive:true})
  const temporary = path + '.tmp-' + randomUUID()
  await writeFile(temporary, JSON.stringify(value,null,2)+'\n', {flag:'wx'})
  await rename(temporary,path)
}

async function tryScheduleNotice(fetchText) {
  const year = new Date().getFullYear()
  const url = `https://www.ipa.go.jp/shiken/${year}/ap_koudo_sc_kikan.html`
  try {
    const html = await fetchText(url)
    const text = html.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ')
    if (text.includes('試験問題は非公開')) return {mode:'CBT', noticeUrl:url}
  } catch {}
  return {mode:'筆記試験の公開資料', noticeUrl:undefined}
}

export async function updatePublicMorning({fetchText=fetchOfficial,fetchPdf=(url)=>fetchOfficial(url,'pdf'),existingQuestions,previousExtra=[],directory=AUTO_PDF_ROOT,index=EXTRA_INDEX_URL}={}) {
  const existing = existingQuestions ?? JSON.parse(await readFile(new URL('../public/morning.json',import.meta.url),'utf8'))
  const known = new Set([...existing,...previousExtra].map(q=>q.id))
  const indexHtml = await fetchText(PAST_INDEX_URL)
  // Earlier years are complete in the bundled index. Keep the final year
  // because IPA may still add a second sitting or post the written paper later.
  const latestYear = Math.max(0,...existing.map(q=>q.year??0))
  const annualPages = findAnnualPages(indexHtml).filter(page=>Number(page.pathname.split('/').at(-1).slice(0,4))>=latestYear)
  if (!annualPages.length) throw new Error('IPAの過去問題一覧から年度ページを見つけられません。')
  const pages = await mapLimit(annualPages,4,async page=>({url:page.href,html:await fetchText(page.href)}))
  const allPairs = pages.flatMap(({url,html})=>findMorningPairs(html,url))
  const uniquePairs = [...new Map(allPairs.map(item=>[item.period,item])).values()]
  const missing = missingMorningPairs(uniquePairs,known)
  const compatible = []
  const needsReview = []
  const extra = [...previousExtra]

  for (const candidate of missing) {
    if (!candidate.qs || !candidate.ans) {
      needsReview.push(candidate.period)
      continue
    }
    try {
      const [questionBytes,answerBytes] = await Promise.all([fetchPdf(candidate.qs),fetchPdf(candidate.ans)])
      const {answers} = await readAnswerPdf(answerBytes)
      const pageMap = await locateQuestionPages(questionBytes,candidate.period)
      const paths = await savePair(candidate.period,questionBytes,answerBytes,candidate.qs,candidate.ans,directory)
      const questions = makeMorningQuestions({
        period:candidate.period,answers,...paths,source:candidate.qs,pageMap,
      })
      extra.push(...questions)
      compatible.push(candidate.period)
    } catch {
      needsReview.push(candidate.period)
    }
  }

  const uniqueExtra = [...new Map(extra.map(q=>[q.id,q])).values()]
  if (compatible.length) await writeJson(index,uniqueExtra)
  const schedule = missing.length===0 ? await tryScheduleNotice(fetchText) : {mode:'公開資料を確認'}
  const status = {
    checkedAt:new Date().toISOString(), source:PAST_INDEX_URL,
    status:compatible.length?'updated':needsReview.length?'needs-review':schedule.noticeUrl?'unpublished':'current',
    mode:schedule.mode,
    latestOfficialPeriod:uniquePairs.map(p=>p.period).sort((a,b)=>Number(a.slice(0,4))-Number(b.slice(0,4))||Number(a.endsWith('a'))-Number(b.endsWith('a'))).at(-1) ?? null,
    importedPeriods:compatible,
    reviewPeriods:needsReview,
    importedChoiceQuestions:compatible.length*80,
    message:compatible.length
      ? `公開済みの午前問題を${compatible.length}回分、自動追加しました。「分野未分類（自動追加）」からも選べます。`
      : needsReview.length
        ? `新しい公開回（${needsReview.join('、')}）は見つかりましたが、正答を安全に確認できず追加を保留しました。`
        : schedule.noticeUrl
          ? 'IPAは今年度のCBT試験問題を非公開としています。新たな公開問題はありません。'
          : '新しく公開された問題はありません。',
    noticeUrl:schedule.noticeUrl,
  }
  return {status,questions:uniqueExtra,pages}
}

async function mapLimit(values,limit,operation) {
  const output=new Array(values.length)
  let next=0
  async function worker(){
    while(next<values.length){
      const index=next++
      output[index]=await operation(values[index])
    }
  }
  await Promise.all(Array.from({length:Math.min(limit,values.length)},worker))
  return output
}

async function readStatus() {
  try{return JSON.parse(await readFile(fileURLToPath(STATUS_URL),'utf8'))}
  catch(error){if(error.code==='ENOENT')return undefined;throw error}
}

function statusIsFresh(status,now=Date.now()) {
  const checked=Date.parse(status?.checkedAt)
  if(!Number.isFinite(checked)||now<checked)return false
  const ttl=status.status==='check-failed'?15*60*1000:indexCacheMs
  return now-checked<ttl
}

async function main() {
  const force=process.argv.includes('--force')
  const previousStatus=await readStatus()
  if(!force&&statusIsFresh(previousStatus)){
    console.log(previousStatus.message||'最近の公開状況を確認済みです。')
    return
  }
  const previousExtra = await readArray(EXTRA_INDEX_URL)
  const {status,pages} = await updatePublicMorning({previousExtra})
  const {importWritten}=await import('./import-written.mjs')
  await importWritten(pages,status)
  await writeJson(STATUS_URL,status)
  if (status.status==='needs-review') console.warn(status.message)
  else console.log(status.message)
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(async error=>{
    const status = {
      checkedAt:new Date().toISOString(), source:PAST_INDEX_URL, status:'check-failed',
      message:'IPAの公開問題を確認できませんでした。保存済みの問題はそのまま利用できます。',
      detail:error instanceof Error?error.message:String(error),
    }
    try { await writeJson(STATUS_URL,status) } catch {}
    console.warn(status.message + ' ' + status.detail)
    // Update checking is advisory and must not prevent offline use.
  })
}
