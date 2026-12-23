import {charCount} from '../keywords.ts'

export const colors={red:'#ff0000',blue:'#0000ff',yellow:'#ffeb00'}
export type Color=keyof typeof colors
export type Range={start:number;end:number;color:Color}
export type Memo={text:string;marks:Range[]}
export const memoLimit=10000
export type Point=[number,number] // ten-thousandths of the page, independent of zoom and DPI
export type Stroke={page:number;color:Color;size:number;points:Point[]}
export type Ink={main?:Stroke[];extra?:Stroke[]}
export type PaperSide=keyof Ink

export function paint(marks:Range[],start:number,end:number,color?:Color):Range[]{
  if(end<=start)return marks
  const next:Range[]=[]
  for(const m of marks){
    if(m.end<=start||m.start>=end)next.push(m)
    else{
      if(m.start<start)next.push({...m,end:start})
      if(m.end>end)next.push({...m,start:end})
    }
  }
  if(color)next.push({start,end,color})
  return next.sort((a,b)=>a.start-b.start)
}

// Translate UTF-16 offsets (the unit used by setSelectionRange) through one
// edit. Keep unaffected text highlighted even when editing in the middle.
export function rewrite({text,marks}:Memo,next:string):Memo{
  if(!marks.length)return {text:next,marks:[]}
  const delta=next.length-text.length
  let a=0,b=text.length
  while(a<Math.min(text.length,next.length)&&text[a]===next[a])a++
  while(b>a&&b+delta>a&&text[b-1]===next[b+delta-1])b--
  const remaining=paint(marks,a,b)
  return {text:next,marks:remaining.map(m=>m.end<=a?m:
    m.start>=b?{...m,start:m.start+delta,end:m.end+delta}:{...m,end:m.end+delta})}
}

export function matches(text:string,query:string){
  const hits:number[]=[]
  if(query)for(let pos=text.indexOf(query);pos!==-1;pos=text.indexOf(query,pos+query.length))hits.push(pos)
  return hits
}

const jis:Record<string,string>={}
for(const [latin,hiragana] of [
  ['1234567890','ぬふあうえおやゆよわ'],['QWERTYUIOP','たていすかんなにらせ'],
  ['ASDFGHJKL','ちとしはきくまのり'],['ZXCVBNM','つさそひこみも'],
]){
  for(let i=0;i<latin.length;i++)jis[(latin==='1234567890'?'Digit':'Key')+latin[i]]=hiragana[i]
}
Object.assign(jis,{Minus:'ほ',Equal:'へ',IntlYen:'ー',BracketLeft:'\u3099',BracketRight:'\u309a',
  Semicolon:'れ',Quote:'け',Backslash:'む',Comma:'ね',Period:'る',Slash:'め',IntlRo:'ろ'})
const small:Record<string,string>={あ:'ぁ',い:'ぃ',う:'ぅ',え:'ぇ',お:'ぉ',や:'ゃ',ゆ:'ゅ',よ:'ょ',わ:'を',つ:'っ',ね:'、',る:'。',め:'・'}
export function kanaKey(code:string,shift:boolean){
  const ch=jis[code]
  return shift&&small[ch]||ch
}

function color(v:Color){return typeof v==='string'&&Object.hasOwn(colors,v)}
export function validMemo(memo:Memo){
  if(!memo||typeof memo.text!=='string'||charCount(memo.text)>memoLimit||!Array.isArray(memo.marks))return false
  let end=0
  for(const m of memo.marks){
    if(!m||!color(m.color)||!Number.isSafeInteger(m.start)||!Number.isSafeInteger(m.end)||
      m.start<end||m.start>=m.end||m.end>memo.text.length)return false
    end=m.end
  }
  return true
}
export function validInk(ink:Ink,first:number,last:number){
  if(!ink||typeof ink!=='object'||Array.isArray(ink))return false
  return Object.entries(ink).every(([key,strokes])=>(key==='main'||key==='extra')&&
    Array.isArray(strokes)&&strokes.every((s:Stroke)=>s&&color(s.color)&&Number.isInteger(s.page)&&
      s.page>=first&&s.page<=last&&Number.isFinite(s.size)&&s.size>=.5&&s.size<=3&&
      Array.isArray(s.points)&&s.points.length>0&&s.points.every(pt=>Array.isArray(pt)&&pt.length===2&&
        pt.every(c=>Number.isInteger(c)&&c>=0&&c<=10000))))
}
