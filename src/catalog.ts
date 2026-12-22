import type {Question} from './types'

export interface UpdateStatus { status:string; checkedAt:string; message:string }
export async function optionalFile<T>(name:string):Promise<T|undefined>{
  try{
    const response=await fetch('/'+name+'.json',{cache:'no-store'})
    if(response.ok&&response.headers.get('content-type')?.includes('application/json'))return await response.json()
  }catch{ /* An offline or uninitialized catalog still has the bundled papers. */ }
}

export function mergeCatalog(base:Question[],extra:Question[]|undefined,explanations:Record<string,string>={}):Question[]{
  const ids=new Set(base.map(q=>q.id))
  const all=[...base]
  if(Array.isArray(extra))for(const q of extra){
    if(!q||ids.has(q.id)||q.mode!==base[0]?.mode||!Array.isArray(q.parts)||!q.parts.length||
        !Number.isInteger(q.year)||!Number.isInteger(q.number)||!q.term||!q.field||
        !q.parts.every(p=>typeof p?.answer==='string'&&typeof p?.label==='string')||
        !/^https:\/\/www\.ipa\.go\.jp\//.test(q.source??''))continue
    const match=/^(20\d\d[hr]\d\d[a-z]+)-(am|pm)-(\d+)$/.exec(q.id)
    const am=q.mode==='choice'
    if(!match||match[2]!== (am?'am':'pm')||Number(match[3])!==q.number)continue
    const prefix='/ipa/'+(am?'auto':'auto-written')+'/'+match[1]+'/'+match[2]+'_'
    if(q.pdf!==prefix+'qs.pdf'||q.answerPdf!==prefix+'ans.pdf'||(q.commentPdf&&q.commentPdf!==prefix+'cmnt.pdf'))continue
    ids.add(q.id)
    all.push(q)
  }
  const seasons=(q:Question)=>q.id.split('-')[0].endsWith('a')?2:1
  return all.sort((a,b)=>b.year!-a.year!||seasons(b)-seasons(a)||a.number!-b.number!).map(q=>{
    const body=explanations[q.id]
    return typeof body==='string'&&body.trim()?{...q,parts:[{...q.parts[0],explanation:body}]}:q
  })
}
