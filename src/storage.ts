import {createStore, getMany, type UseStore} from 'idb-keyval'
import type {StudyData} from './types'
import {emptyStudy} from './model'

const collections=['attempts','custom','deleted'] as const
type Collections=Pick<StudyData,typeof collections[number]>
type Saved={revision:number;data:Omit<StudyData,keyof Collections>;split?:boolean}
let db:UseStore
let revision=0
let stored:Collections|undefined
let pending=Promise.resolve()
let busy=0

export async function loadStudy():Promise<StudyData>{
  db=createStore('ap-study-v1','study')
  const [saved,attempts,custom,deleted]=await getMany(['state',...collections],db) as
    [Saved|undefined,StudyData['attempts'],StudyData['custom'],StudyData['deleted']]
  if(!saved)return emptyStudy()
  // Read the original single-record format and split it on the next save.
  const data=saved.split?{...saved.data,attempts,custom,deleted}:saved.data as StudyData
  if(data.version!==1||collections.some(k=>!Array.isArray(data[k])))throw new Error('保存形式を確認してください。')
  revision=saved.revision
  stored=saved.split?{attempts,custom,deleted}:undefined
  return data
}

// Keep timer ticks and draft keystrokes independent of uploaded PDF size.
// All changed records, including imports, commit in a single transaction.
async function write(data:StudyData){
  const {attempts,custom,deleted,...core}=data
  await db('readwrite',store=>new Promise<void>((resolve,reject)=>{
    const tx=store.transaction
    tx.oncomplete=()=>resolve()
    tx.onabort=()=>reject(tx.error??new Error('書き込みが中断されました。'))
    const read=store.get('state')
    read.onsuccess=()=>{
      try{
        if((read.result?.revision??0)!==revision)throw new Error('別のタブで変更されました。再読み込みしてください。')
        for(const name of collections){
          if(stored?.[name]!==data[name])store.put(data[name],name)
        }
        store.put({revision:revision+1,split:true,data:core},'state')
      }catch(e){
        reject(e)
        tx.abort()
      }
    }
  }))
  stored={attempts,custom,deleted}
  revision++
}

export function saveStudy(data:StudyData){
  busy++
  const task=pending.then(()=>write(data)).finally(()=>{busy--})
  pending=task.catch(()=>{})
  return task
}
export function saving(){return busy>0}
