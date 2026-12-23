import type {Question} from '../types.ts'
import {truncate} from '../keywords.ts'

export type TextField={type:'line'|'paragraph';limit?:number;accept?:'integer'|'alphanumeric'}
export type Selection={type:'buttons'|'multi'|'dropdown';options:string[]}
export type Control=TextField|Selection
type Row=Record<number,Control>

const kana='アイウエオカキクケコサシスセソタチツテトナニヌネノ'
const one=(n:number):Selection=>({type:n>4?'dropdown':'buttons',options:[...kana.slice(0,n)]})
const startingAt=(ch:string,n:number):Selection=>({type:'buttons',options:[...kana.slice(kana.indexOf(ch),kana.indexOf(ch)+n)]})
const multi=(n:number):Selection=>({type:'multi',options:[...kana.slice(0,n)]})
const integer:TextField={type:'line',accept:'integer'}
const symbols=(options:string[]):Selection=>({type:options.length>4?'dropdown':'buttons',options})
const yesNo=symbols(['○','×'])
const math=symbols(['＋','－','×','÷'])
const circled=(n:number)=>symbols([...'①②③④⑤⑥⑦⑧⑨⑩'].slice(0,n))
const numbered=(n:number)=>symbols(Array.from({length:n},(_,i)=>'('+(i+1)+')'))
const tableLetters=symbols([...'アイウエオカキ'].map(v=>'('+v+')'))
const chartLetters=symbols([...kana.slice(0,19)].map(v=>'（'+v+'）'))

// One-based question and part numbers from each booklet. Never derive available
// options, allowed characters or lengths from the correct answer at runtime.
export const forms:Record<string,Record<number,Row>>={
  '2025r07a':{
    1:{1:one(11),2:one(11),3:one(11),4:one(11),6:one(4)},
    2:{4:one(4),7:one(3)},
    3:{1:integer,2:integer,3:integer},
    4:{1:one(5),2:one(5),3:integer,4:one(6),5:one(6),6:one(4),8:integer},
    7:{4:integer,5:integer,6:integer},
    8:{1:one(8),2:one(8),3:one(8),4:one(8),5:one(4),10:one(4)},
    9:{2:one(9),3:one(9),6:integer},
    10:{3:integer},
    11:{2:one(6)},
  },
  '2025r07h':{
    1:{2:one(8),3:one(8),8:one(4)},
    2:{3:one(4),4:one(4),6:one(4)},
    4:{2:one(4),3:one(4),4:one(8),5:one(8),6:one(4),7:integer,8:integer,9:one(4)},
    5:{3:one(4),4:one(4),6:one(4),10:one(4)},
    7:{1:one(4),7:one(5),8:one(5),9:one(5)},
    8:{5:one(5),6:one(5)},
    9:{5:one(4),6:one(4)},
  },
  '2024r06a':{
    1:{3:one(7),4:one(7),5:one(5)},
    4:{1:multi(6),9:one(4),10:one(4)},
    5:{4:one(5)},
    6:{9:multi(7)},
    7:{3:one(5),4:one(6)},
    8:{5:one(6),6:one(6)},
    9:{3:one(4)},
    11:{5:one(4)},
  },
  '2024r06h':{
    1:{1:one(4),6:multi(3),7:one(4)},
    2:{4:one(4),7:one(4)},
    3:{7:one(3)},
    4:{1:multi(5),2:one(4)},
    5:{8:one(6),9:one(6),10:one(4)},
    7:{5:one(19),6:one(19)},
    9:{7:one(4)},
    10:{1:one(4)},
  },
  '2023r05a':{
    1:{4:one(6),5:one(6),6:one(6),7:one(6),9:one(3)},
    2:{5:one(4)},
    5:{1:one(6),2:one(6),7:one(4)},
    7:{2:one(4),6:one(4)},
    8:{1:one(4),2:one(4),3:one(4),4:one(4),5:one(4),7:one(4)},
    9:{5:one(4)},
    10:{1:one(4),2:one(4)},
    11:{1:one(6),2:one(6),3:one(6)},
  },
  '2023r05h':{
    1:{1:one(4),4:one(4),5:one(4),9:multi(4),10:one(4)},
    2:{1:one(4),3:one(4),4:one(4)},
    4:{1:one(4)},
    8:{6:one(4),7:one(4)},
    9:{2:one(4),7:one(5),8:one(5)},
    10:{1:one(4),6:multi(5),8:one(5)},
    11:{2:one(6),3:one(4),4:one(4)},
  },
  '2022r04a':{
    1:{1:one(9),2:one(9),3:one(9),4:one(3),6:one(4),7:one(4)},
    2:{3:one(4),5:one(4),6:one(6),7:one(6)},
    4:{1:one(5),2:one(5),3:one(5),4:one(4),8:one(4)},
    5:{1:one(6),2:one(6),3:one(6),7:one(5)},
    6:{7:one(6)},
    7:{6:one(8),7:one(8)},
    8:{1:one(4),2:one(4),7:one(5)},
    9:{3:one(4)},
  },
  '2022r04h':{
    1:{3:multi(4),5:one(4),6:one(4)},
    2:{1:one(4),4:one(5),5:one(5)},
    8:{6:multi(4),7:one(4)},
    9:{3:one(4)},
    10:{1:one(6),2:one(6),7:one(4)},
    11:{6:one(9),7:one(9),8:one(9),9:one(9)},
  },
  '2021r03a':{
    1:{1:one(9),2:one(9),3:one(9)},
    2:{5:one(6),6:one(6),7:one(4)},
    3:{6:one(3)},
    5:{3:multi(4)},
    7:{7:one(8),8:one(8),9:one(8),10:one(8)},
    8:{4:one(3),5:one(3),6:one(4)},
    9:{1:one(4),4:one(8),5:one(8)},
    10:{2:one(4),5:one(4),7:one(4)},
    11:{1:one(4)},
  },
  '2021r03h':{
    1:{1:multi(4),2:one(4),4:one(4),5:one(4),6:one(4),7:one(4)},
    2:{1:one(7),2:one(7),7:one(4)},
    3:{7:one(2)},
    4:{1:one(4),2:one(4),5:one(6)},
    5:{4:multi(9),6:one(4)},
    6:{2:one(6)},
    8:{3:one(4)},
    9:{1:one(8),2:one(8),3:one(8)},
    10:{1:one(4),3:one(4)},
    11:{6:one(5)},
  },
  '2020r02o':{
    1:{1:one(5),2:one(5),4:one(4)},
    2:{2:one(4),3:one(4),4:one(4)},
    4:{5:one(4),6:one(4)},
    8:{2:one(4),3:one(5),4:numbered(7),5:numbered(7),6:one(4)},
    9:{3:one(4)},
    10:{1:one(4),4:multi(4),5:multi(4),6:one(5)},
    11:{6:one(4)},
  },
  '2019r01a':{
    1:{4:one(4),7:one(4),8:one(4),9:one(4)},
    2:{1:one(4),2:one(4),3:one(4),4:one(4),5:one(4)},
    3:{1:one(4)},
    4:{1:one(4)},
    5:{1:one(4),3:one(9),4:one(9),5:one(9),6:one(9),7:one(4)},
    7:{2:one(4)},
    8:{6:one(4),7:one(5),8:one(5)},
    9:{2:one(9),3:one(9),4:one(9),9:one(5),10:one(5)},
    10:{1:one(4),6:one(5),7:one(5),8:one(4)},
    11:{1:one(4)},
  },
  '2019h31h':{
    1:{1:one(6),2:one(6),3:one(4),8:one(4)},
    2:{1:multi(5),4:startingAt('イ',4),8:one(4)},
    3:{9:multi(4)},
    4:{4:one(4),5:one(6),6:one(3),7:one(3)},
    5:{1:one(11),2:one(11),3:one(11),4:one(11),5:one(11),7:one(3)},
    6:{1:one(8),2:one(8)},
    7:{5:chartLetters,6:chartLetters},
    8:{3:one(8),4:one(8)},
    10:{1:one(7),2:one(7),4:one(8),5:one(8)},
    11:{4:one(4)},
  },
  '2018h30a':{
    1:{1:one(8),2:one(8),4:one(8),5:one(8),9:one(5),10:one(5)},
    2:{6:one(4),9:one(3)},
    4:{6:multi(5)},
    5:{6:one(4)},
    7:{4:one(6),5:one(6)},
    8:{1:one(8),2:one(8),3:one(8),5:one(4),7:one(4)},
    9:{1:one(4),8:one(6)},
    10:{1:one(4),3:one(4)},
    11:{5:one(4)},
  },
  '2018h30h':{
    1:{1:one(11),2:one(11),3:one(11),4:one(11),7:one(4),8:one(4)},
    2:{5:one(6),8:one(5),9:one(5)},
    4:{1:multi(5),2:yesNo,3:yesNo,4:yesNo,5:yesNo},
    5:{4:one(9),5:one(9),6:one(9)},
    8:{7:one(6)},
    9:{2:one(4),5:one(4)},
    10:{1:one(4),5:one(4)},
    11:{1:multi(4),2:one(4),5:one(4)},
  },
  '2017h29a':{
    1:{2:one(4),3:one(4),6:one(4)},
    2:{4:one(3),5:one(4),6:one(4),8:one(4)},
    4:{5:one(4),6:one(4)},
    9:{1:one(4),2:one(4),7:one(4)},
    10:{1:one(6),2:one(6),6:one(4)},
  },
  '2017h29h':{
    1:{1:one(9),2:one(9),3:one(9),4:one(9),5:one(4),10:multi(5)},
    2:{9:one(5)},
    3:{9:one(5)},
    4:{8:multi(5)},
    5:{1:one(11),2:one(11),3:one(11),4:one(11),5:one(11)},
    7:{1:one(5)},
    8:{1:one(8),2:one(8),3:one(8)},
    9:{1:multi(5),3:one(6),4:one(6)},
    10:{1:one(4),2:one(6),3:one(6),5:one(4),9:multi(4)},
  },
  '2016h28a':{
    1:{1:one(4),2:multi(4),3:one(4)},
    2:{2:one(4),5:one(4)},
    4:{5:one(4)},
    6:{1:one(4)},
    7:{5:one(4)},
    8:{1:one(6),2:one(6),3:one(6),8:one(6),9:circled(4)},
    9:{2:one(5),6:one(4)},
    10:{3:one(9),4:one(9),5:one(9)},
    11:{2:one(4),6:one(4)},
  },
  '2016h28h':{
    1:{4:one(5),5:one(5),10:multi(5)},
    2:{1:one(4),2:one(4),4:one(10),5:one(10)},
    3:{1:yesNo,2:yesNo,3:yesNo,4:yesNo},
    4:{5:multi(8)},
    5:{1:one(8),2:one(8),3:one(8),4:one(8),10:multi(4)},
    7:{2:one(4),3:one(4)},
    8:{5:one(6),6:one(6)},
    10:{1:multi(5),3:one(6),4:one(6),5:multi(4)},
    11:{1:one(5),2:one(5)},
  },
  '2015h27a':{
    1:{1:one(4),2:one(4),4:one(4)},
    2:{1:one(4),2:one(4),3:one(4),4:one(4),5:one(4),6:one(4)},
    4:{1:one(4),2:one(4),3:one(4)},
    5:{10:one(4)},
    9:{4:one(9),5:one(9),6:one(9)},
    10:{5:multi(5)},
    11:{3:one(4)},
  },
  '2015h27h':{
    1:{1:one(6),2:one(6),7:multi(4)},
    2:{1:one(4),2:one(4),4:one(4),6:one(4)},
    5:{1:one(7),2:one(7),3:one(7),4:multi(4)},
    6:{7:one(3)},
    7:{7:one(4),8:one(4),10:one(3)},
    9:{2:one(5)},
    10:{6:one(5)},
  },
  '2014h26a':{
    1:{1:multi(5),2:one(6),3:one(6),4:one(6),5:one(5),6:one(5)},
    2:{1:one(4),2:one(10),3:one(10),4:one(10),8:one(4),9:one(4)},
    4:{1:one(6),2:one(6),3:one(6),4:one(4)},
    5:{1:one(6),2:one(6),3:one(6),9:one(4)},
    6:{1:one(6),2:one(6),8:multi(4),10:one(4)},
    8:{1:multi(5),2:multi(5),3:multi(5)},
    9:{1:one(7),2:one(7),4:one(7),5:one(7)},
    10:{2:one(9),3:one(9),4:one(9)},
    11:{1:one(4),4:one(4)},
  },
  '2014h26h':{
    2:{11:one(4)},
    4:{1:one(6),2:one(6),10:multi(4)},
    5:{2:one(4),10:one(4)},
    9:{3:one(4),6:one(4)},
    10:{5:one(5)},
  },
  '2013h25a':{
    1:{7:one(3),8:one(3)},
    3:{1:one(6),2:one(6),3:one(6)},
    4:{5:one(6),6:one(6)},
    8:{3:one(7),4:one(7),5:one(7),6:one(6),7:one(6),8:one(6)},
    9:{9:one(4)},
    10:{3:one(8),5:one(8)},
    11:{1:one(4)},
  },
  '2013h25h':{
    1:{1:one(5),4:one(5)},
    2:{2:math,3:math,4:math,5:math},
    4:{1:one(4),6:one(4)},
    5:{1:one(6),2:one(6),3:one(6)},
    7:{4:one(3)},
    9:{3:one(7),4:one(7),5:one(4),6:one(4)},
    10:{5:one(3),6:one(3),7:one(3),8:one(3)},
    12:{6:one(5)},
  },
  '2012h24a':{
    1:{1:one(5),4:one(4),5:one(5)},
    3:{3:one(4),5:one(4)},
    4:{5:one(5),6:one(5),8:multi(5)},
    5:{5:one(8),6:one(8),9:one(6)},
    7:{1:one(7),2:one(4)},
    8:{4:one(7),5:one(7),6:one(7)},
    9:{2:one(10),3:one(10),4:multi(5)},
    10:{2:one(5),4:one(5),6:circled(3)},
  },
  '2012h24h':{
    1:{1:one(4),2:one(4),3:one(4),4:one(4)},
    3:{5:one(5)},
    4:{1:multi(4),3:multi(5),7:multi(5)},
    5:{4:one(3),6:one(6)},
    6:{9:one(4)},
    8:{6:multi(5)},
    9:{1:one(8),2:one(8),3:one(8),4:one(8),7:one(4)},
    10:{3:one(3),4:one(4)},
    12:{1:one(4),2:one(8),3:one(8),4:one(8)},
  },
  '2011h23a':{
    1:{4:circled(4),8:one(3),9:one(5)},
    2:{6:multi(6)},
    3:{1:one(10),2:one(10),3:one(10),4:one(10),6:multi(5)},
    4:{1:one(6),2:one(6)},
    5:{6:one(4)},
    7:{2:one(3),3:one(3),4:one(3),8:one(4)},
    8:{2:one(12),3:one(12),4:one(12),5:one(12),6:multi(7)},
    9:{1:one(6),2:one(6),4:one(6),5:one(4)},
    10:{3:multi(4),5:one(4)},
    11:{1:multi(5),3:multi(5)},
    12:{4:one(4),5:one(7),7:one(4),8:one(4),9:one(7)},
  },
  '2011h23tokubetsu':{
    1:{1:one(9),2:one(9),3:one(9),4:one(9),5:multi(5)},
    3:{3:one(5),4:one(4),5:one(4),7:multi(6)},
    4:{2:one(4),4:one(4),8:multi(4)},
    8:{6:one(5)},
    9:{1:one(6),2:one(6),3:one(6),4:one(6)},
    10:{1:one(6),2:one(6),5:multi(5)},
    11:{1:one(6),2:one(6),3:multi(4),6:multi(5),7:one(6),8:one(6),9:one(6),10:one(6)},
    12:{1:one(8),2:one(8),3:one(8),4:one(8),5:numbered(7),8:one(9),9:one(9),10:one(9)},
  },
  '2010h22a':{
    1:{3:one(4),6:one(3)},
    3:{1:one(10),2:one(10),3:one(6),4:one(6)},
    4:{9:one(5)},
    5:{1:one(5),2:one(5),3:one(5),5:one(5)},
    7:{4:one(12),5:one(12),6:one(12),7:one(12)},
    8:{2:one(10),3:one(10),4:one(10),7:multi(4),8:one(4)},
    9:{1:one(11),2:one(11),3:one(11),4:one(11),5:one(11),6:one(11)},
    10:{1:one(4),5:one(4)},
    11:{3:one(7),5:one(3),6:one(3),7:one(2),8:one(2)},
    12:{3:multi(5)},
  },
  '2010h22h':{
    1:{1:one(10),2:one(10),3:one(10),4:one(10),10:multi(5)},
    3:{1:one(4),3:one(8),4:one(8)},
    4:{7:multi(5),8:one(5)},
    5:{1:one(6),2:one(6),5:one(6),6:one(6),7:multi(5)},
    6:{6:one(5)},
    7:{5:circled(7)},
    9:{1:one(5),4:one(5),5:one(6),6:one(6)},
    11:{1:one(10),2:one(10),3:one(10),4:one(10)},
    12:{1:multi(6),6:one(7),7:one(7)},
  },
  '2009h21a':{
    1:{2:tableLetters,3:tableLetters,4:tableLetters,6:one(3)},
    3:{1:circled(10),2:circled(10),3:circled(10),4:one(5),6:one(5)},
    4:{1:one(6),2:one(6),5:one(6),6:one(4)},
    5:{1:one(9),2:one(9),3:one(9),4:one(9),5:one(5),6:one(5),7:one(5),10:one(5)},
    6:{1:one(12),2:one(12),3:one(12),4:one(12),5:one(12)},
    7:{1:one(11),2:one(11),3:one(11),4:one(11)},
    8:{1:numbered(14),2:numbered(14),3:numbered(14),4:numbered(14),6:one(5),7:one(5)},
    9:{1:one(12),2:one(12),3:one(12),4:one(12),5:one(3),6:one(3),7:one(3),8:multi(6)},
    10:{1:yesNo,2:yesNo,3:yesNo,7:one(4)},
    11:{2:one(4),8:multi(5)},
    12:{1:one(9),2:one(9),4:one(5)},
  },
  '2009h21h':{
    1:{1:one(4),2:one(4),3:one(4),5:one(7),6:one(7),7:one(7),8:one(7),9:one(4)},
    3:{5:one(8),6:one(8),7:one(4),8:one(4)},
    4:{4:one(3),5:one(3),10:one(4)},
    5:{1:one(5),2:one(5),3:one(5),4:one(10),5:one(10)},
    8:{1:one(9),2:one(9),3:one(9),6:one(9)},
    9:{1:one(3),2:one(3),3:one(3),4:one(3),10:one(5),11:one(5)},
    10:{1:one(4),3:one(4),7:one(4),8:one(4)},
    11:{1:multi(5),5:one(4),6:one(4),7:multi(5)},
    12:{5:one(5),6:one(5),7:one(5),10:one(6),11:one(6),12:one(6)},
  },
}

const tutorialControls:Control[]=[
  one(4),multi(4),{type:'dropdown',options:['1','2','3','4']},
  {type:'line',accept:'integer',limit:10},{type:'paragraph',limit:100},
]

export function control(q:Question,index:number,saved=''):Control {
  if(q.id==='tutorial-b-8')return tutorialControls[index]
  const [term]=q.id.split('-')
  const {limit}=q.parts[index]
  const field=forms[term]?.[q.number!]?.[index+1]
  // A draft made before this field acquired options may contain free text.
  // Keep it editable until cleared, even when it's not a menu item.
  if(field&&saved&&'options' in field){
    const values=field.type==='multi'?saved.split('，'):[saved]
    if(values.some(v=>!field.options.includes(v)))return {type:'line',limit}
  }
  return field??{type:limit&&limit>10?'paragraph':'line',limit}
}

export function normalize(text:string,field:TextField){
  let value=field.type==='line'?text.replace(/[\r\n]/g,''):text
  if(field.accept){
    value=value.replace(/[Ａ-Ｚａ-ｚ０-９]/g,v=>String.fromCharCode(v.charCodeAt(0)-0xfee0))
    value=field.accept==='integer'?value.replace(/\D/g,''):value.replace(/[^0-9a-zA-Z]/g,'')
  }
  return field.limit?truncate(value,field.limit):value
}

export function toggle(options:string[],value:string,option:string){
  const selected=new Set(value.split('，'))
  selected.has(option)?selected.delete(option):selected.add(option)
  return options.filter(v=>selected.has(v)).join('，')
}
