import {charCount,truncate} from './keywords.ts'
import type {TextField} from './cbt/fields.ts'

// Limit only the newly entered text, preserving both sides of an edit.
export function practiceText(previous:string,next:string,field:TextField,strict:boolean,caret?:number):{
  value:string;clipped:boolean;invalid?:'line'|'characters'
}{
  let left=0,right=0
  // The inserted text may start with the same characters as the suffix.
  // Reserve the unchanged text after the caret before looking for the prefix.
  const exact=caret!==undefined&&caret>=0&&caret<=next.length&&previous.endsWith(next.slice(caret))
  if(exact)right=next.length-caret
  while(left<previous.length-right&&left<next.length-right&&previous[left]===next[left])left++
  // A shared UTF-16 high surrogate alone is not a complete character.
  if(left>0&&/[\uD800-\uDBFF]/.test(next[left-1]))left--
  while(!exact&&right<previous.length-left&&right<next.length-left&&
    previous[previous.length-1-right]===next[next.length-1-right])right++
  if(right>0&&/[\uDC00-\uDFFF]/.test(next[next.length-right]))right--
  const before=previous.slice(0,left),after=right?previous.slice(-right):''
  let insert=next.slice(left,next.length-right)
  // Reject an invalid replacement as a whole. Removing its characters could
  // erase the selected answer or turn a pasted number into a different one.
  if(field.type==='line'&&/[\r\n]/.test(insert))
    return {value:previous,clipped:false,invalid:'line'}
  if(field.accept){
    insert=insert.replace(/[Ａ-Ｚａ-ｚ０-９]/g,v=>String.fromCharCode(v.charCodeAt(0)-0xfee0))
    if(field.accept==='integer'?/\D/.test(insert):/[^0-9a-zA-Z]/.test(insert))
      return {value:previous,clipped:false,invalid:'characters'}
  }
  const normalized=before+insert+after
  // A restored answer may already exceed its limit. Let the learner edit it
  // without increasing its length or losing the unselected text.
  const limit=Math.max(field.limit||Infinity,charCount(previous))
  if(!strict||charCount(normalized)<=limit)
    return {value:normalized,clipped:false}
  const available=Math.max(0,limit-charCount(before+after))
  const value=before+truncate(insert,available)+after
  return {value,clipped:value!==normalized}
}
