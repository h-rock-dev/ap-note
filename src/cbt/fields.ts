import type {Question} from '../types.ts'
import {truncate} from '../keywords.ts'

export type TextField={type:'line'|'paragraph';limit?:number;accept?:'integer'|'alphanumeric'}
export type Selection={type:'buttons'|'multi'|'dropdown';options:string[]}
export type Control=TextField|Selection
type Row=Record<number,Control>

const kana='アイウエオカキクケコサシスセソタチツテトナニヌネノ'
const one=(n:number):Selection=>({type:n>4?'dropdown':'buttons',options:[...kana.slice(0,n)]})
const multi=(n:number):Selection=>({type:'multi',options:[...kana.slice(0,n)]})
const integer:TextField={type:'line',accept:'integer'}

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
    7:{3:one(5),4:one(5)},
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
    9:{7:one(4)},
    10:{1:one(4)},
  },
}

export function control(q:Question,index:number):Control {
  const [term]=q.id.split('-')
  const {limit}=q.parts[index]
  return forms[term]?.[q.number!]?.[index+1]??{type:limit&&limit>10?'paragraph':'line',limit}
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
