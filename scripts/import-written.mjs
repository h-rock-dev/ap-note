// For future public papers in the 2014–2025 format. Preserve IPA's answer
// grouping, since smaller blanks, diagrams and word limits can vary by year.
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs'
import {mkdir,readFile,writeFile} from 'node:fs/promises'

import {dataRoot,publicRoot} from '../server/paths.mjs'
const known=JSON.parse(await readFile(new URL('written.json',publicRoot),'utf8'))
const reference=known.filter(q=>q.id.startsWith('2025r07a-'))
const official='https://www.ipa.go.jp'
export function findWrittenPapers(pages){
  const papers=new Map()
  for(const {url,html} of pages){
    for(const match of html.matchAll(/\bhref\s*=\s*["']([^"']+_ap_pm_(?:qs|ans|cmnt)\.pdf)["']/gi)){
      let link
      try{link=new URL(match[1],url)}catch{continue}
      const m=/\/(20\d\d[hr]\d\d(?:h|a|o|tokubetsu))_ap_pm_(qs|ans|cmnt)\.pdf$/.exec(link.pathname)
      if(!m||link.origin!==official||link.username||link.password)continue
      const [,period,kind]=m
      if(!papers.has(period))papers.set(period,{period})
      papers.get(period)[kind]=link.href
    }
  }
  return [...papers.values()]
}

async function withPdf(bytes,fn){
  const task=getDocument({data:new Uint8Array(bytes)})
  try{return await fn(await task.promise)}finally{await task.destroy()}
}

async function readAnswers(doc){
  const questions=[]
  let question,part,previousY
  if(doc.numPages>25)throw Error('解答冊子が想定外の形式です。')
  for(let p=1;p<=doc.numPages;p++){
    const page=await doc.getPage(p)
    const {items}=await page.getTextContent()
    for(const item of items){
      if(!item.str?.trim())continue
      const [x,y]=item.transform.slice(4)
      if(y<60)continue
      const value=item.str.trim()
      const label=value.normalize('NFKC').replace(/\s/g,'')
      if(x<85&&/^問\d{1,2}$/.test(label)){
        if(Number(label.slice(1))!==questions.length+1)throw Error('大問番号が連続していません。')
        question={answerPage:p,parts:[]}
        questions.push(question)
        part=null
      }else if(question&&x<100&&/^設問\d+$/.test(label)){
        if(Number(label.slice(2))!==question.parts.length+1)throw Error('設問番号が連続していません。')
        part={label,answer:'',prompt:'記号や枝番が複数ある場合は、この欄にまとめて記入してください。'}
        question.parts.push(part)
      }else if(part&&x>=85&&x<488){
        part.answer+=(part.answer?Math.abs(y-previousY)>6?'\n':' ':'')+value
        previousY=y
      }
    }
  }
  if(questions.length!==11||questions.some(q=>!q.parts.length||q.parts.some(p=>!p.answer.trim()))) {
    throw Error('11大問の解答例を確認できません。')
  }
  return questions
}

// Match the printed 問 in the left margin of scanned question pages.
// Render only the header strip. A page is accepted once, regardless of peaks.
const width=167,height=209
async function margin(doc,n){
  const page=await doc.getPage(n)
  const viewport=page.getViewport({scale:1032/page.getViewport({scale:1}).width})
  const obj=doc.canvasFactory.create(width,height)
  try{
    await page.render({canvasContext:obj.context,viewport,transform:[1,0,0,1,-60,-62]}).promise
    const rgba=obj.context.getImageData(0,0,width,height).data
    const values=new Uint8Array(width*height)
    for(let i=0;i<values.length;i++)values[i]=255-rgba[i*4]
    return values
  }finally{doc.canvasFactory.destroy(obj);page.cleanup()}
}

function glyph(pixels){
  const sample=[]
  for(let j=0;j<20;j++)for(let i=0;i<19;i++){
    const offset=j*width+i
    sample.push([offset,pixels[(147-62)*width+149-60+offset]])
  }
  const mean=sample.reduce((v,[,x])=>v+x,0)/sample.length
  const norm=Math.sqrt(sample.reduce((v,[,x])=>v+(x-mean)**2,0))
  return sample.map(([i,x])=>[i,(x-mean)/norm])
}

function score(pixels,pattern){
  let best=0
  for(let y=0;y<height-20;y++)for(let x=19;x<width-55;x++){
    const start=y*width+x
    if(pixels[start+2*width+2]<50&&pixels[start+3*width+2]<50)continue
    // Exclude 設問 and running text. A heading has blank paper on both
    // sides of the printed number block (問1 through 問11).
    let ink=0
    for(let row=2;row<18;row++){
      for(let col=1;col<=17;col++)ink+=pixels[start+row*width-col]
      for(let col=48;col<54;col++)ink+=pixels[start+row*width+col]
    }
    if(ink>2200)continue
    let sum=0,sq=0,cross=0
    for(let j=0;j<pattern.length;j++){
      const [offset,k]=pattern[j],v=pixels[start+offset]
      sum+=v
      sq+=v*v
      cross+=v*k
    }
    best=Math.max(best,cross/Math.sqrt(1+sq-sum*sum/pattern.length))
  }
  return best
}

export async function writtenPages(doc){
  if(doc.numPages<30||doc.numPages>100)throw Error('問題冊子が想定外の形式です。')
  const template=await withPdf(await readFile(new URL('ipa/2025r07a_ap_pm_qs.pdf',dataRoot)),async d=>glyph(await margin(d,6)))
  const starts=[]
  for(let n=4;n<doc.numPages;n++){
    const confidence=score(await margin(doc,n),template)
    if(confidence>=0.65)starts.push(n)
  }
  starts.push(doc.numPages)
  if(starts.length!==12||starts.slice(1).some((n,i)=>n-starts[i]<2||n-starts[i]>9)){
    throw Error('午後の11大問の開始ページを確認できません。')
  }
  return starts
}

export async function indexWritten(period,term,source,bytes){
  const rows=await withPdf(bytes.ans,readAnswers)
  const starts=await withPdf(bytes.qs,writtenPages)
  const prefix='/ipa/auto-written/'+period+'/pm_'
  return rows.map((row,i)=>({
    ...row,id:period+'-pm-'+(i+1),mode:'written',term,year:Number(period.slice(0,4)),number:i+1,
    title:term+'　午後 問'+(i+1),field:reference[i].field,needsCheck:true,source,
    page:starts[i],endPage:starts[i+1]-1,pdf:prefix+'qs.pdf',answerPdf:prefix+'ans.pdf',
    ...(bytes.cmnt?{commentPdf:prefix+'cmnt.pdf'}:{})
  }))
}

export async function importWritten(pages,status,options={}){
  const {fetchOfficial,periodLabel,writeJson}=await import('./auto-import-public-morning.mjs')
  const get=options.get??(url=>fetchOfficial(url,'pdf'))
  const base=options.base??dataRoot
  const index=new URL('written-extra.json',base)
  let extra=[]
  try{extra=JSON.parse(await readFile(index,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}
  if(!Array.isArray(extra))throw Error('追加の午後問題を確認できません。')
  const existing=new Set([...(options.known??known),...extra].map(q=>q.id.split('-')[0]))
  const added=[],pending=[]
  for(const paper of findWrittenPapers(pages)){
    const {period,qs,ans,cmnt}=paper
    if(existing.has(period))continue
    if(!qs||!ans){pending.push(period);continue}
    try{
      const bytes={qs:await get(qs),ans:await get(ans)}
      if(cmnt)bytes.cmnt=await get(cmnt)
      const rows=await indexWritten(period,periodLabel(period),qs,bytes)
      const dir=new URL('ipa/auto-written/'+period+'/',base)
      await mkdir(dir,{recursive:true})
      for(const [key,content] of Object.entries(bytes)){
        const url=new URL('pm_'+key+'.pdf',dir)
        try{await writeFile(url,content,{flag:'wx'})}
        catch(e){
          if(e.code!=='EEXIST'||!(await readFile(url)).equals(content))throw e
        }
      }
      await writeJson(index,[...extra,...rows])
      extra.push(...rows)
      added.push(period)
    }catch{
      pending.push(period)
    }
  }
  if(added.length||pending.length){
    if(status.status==='current'||status.status==='unpublished')status.message=''
    status.importedWrittenPeriods=added
    status.reviewWrittenPeriods=pending
    if(added.length){
      status.status='updated'
      status.message+=' 午後の公開問題を'+added.length+'回分追加しました。'
    }
    if(pending.length){
      if(status.status!=='updated')status.status='needs-review'
      status.message+=' 午後の'+pending.join('、')+'は冊子や解答の形式を確認できず、追加を保留しました。'
    }
    status.message=status.message.trim()
  }
  return extra
}
