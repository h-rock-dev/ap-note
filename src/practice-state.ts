import type {Question, Session} from './types.ts'
import {validInk,validMemo} from './cbt/scratch.ts'

function check(value:unknown):asserts value {
  if(!value)throw new Error('通常演習の保存内容または参照先の問題を確認してください。')
}

const record=(value:unknown):value is Record<string,unknown>=>
  value!==null&&typeof value==='object'&&!Array.isArray(value)
const integer=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)

// Used both when restoring a ZIP and when opening the local database.
// A missing practice field is the original session format.
export function validatePractice(session:Session|undefined,bank:Map<string,Question>){
  if(session?.practice===undefined)return
  const p=session.practice
  check(record(p as unknown)&&Object.keys(p).every(k=>['strict','flags','memo','ink','views','ratio'].includes(k)))
  const q=bank.get(session.current?.qid)
  check(q&&Array.isArray(session.current.items)&&session.current.items.length)
  check(session.tasks?.[session.position]?.qid===q.id&&integer(session.activePart)&&
    session.activePart>=0&&session.activePart<session.current.items.length)
  const indexes=new Set(session.current.items.map(i=>i.index))
  check(indexes.size===session.current.items.length&&[...indexes].every(i=>integer(i)&&i>=0&&i<q.parts.length))
  check(p.strict===undefined||typeof p.strict==='boolean')
  if(p.flags!==undefined){
    check(Array.isArray(p.flags)&&new Set(p.flags).size===p.flags.length&&p.flags.every(i=>indexes.has(i)))
  }
  if(p.memo!==undefined)check(validMemo(p.memo))
  check(p.ratio===undefined||typeof p.ratio==='number'&&Number.isFinite(p.ratio)&&p.ratio>=30&&p.ratio<=80)
  const first=q.page??1
  // Uploaded PDFs have no known page count until PDF.js opens them.
  const last=q.endPage??q.page??(q.custom?Number.MAX_SAFE_INTEGER:first)
  if(p.ink!==undefined)check(q.mode==='written'&&!!q.pdf&&validInk(p.ink,first,last))
  if(p.views!==undefined){
    check(record(p.views))
    for(const [side,view] of Object.entries(p.views)){
      check((side==='main'||side==='extra'&&q.mode==='written')&&!!q.pdf&&record(view))
      check(integer(view.page)&&view.page>=first&&view.page<=last)
      check(typeof view.offset==='number'&&Number.isFinite(view.offset)&&view.offset>=0&&view.offset<=1)
      check(typeof view.zoom==='number'&&Number.isFinite(view.zoom)&&(view.zoom===0||view.zoom>=50&&view.zoom<=250))
    }
  }
}
