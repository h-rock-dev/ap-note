import {useEffect, useRef, useState} from 'react'
import {readAiSettings} from './storage'

type Endpoint='/api/ap-tutor'|'/api/ap-tutor/status'|'/api/ap-tutor/models'

export function useTutor<T>(enabled:boolean, payload:object, apply:(result:T)=>void, endpoint:Endpoint='/api/ap-tutor'){
  const pending=useRef<AbortController|null>(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  // Keep edits made while waiting for Codex, including notes and manually selected grades.
  const latest=useRef(apply)
  latest.current=apply
  useEffect(()=>()=>{pending.current?.abort();pending.current=null},[enabled])
  async function request(){
    if(!enabled||pending.current)return
    const controller=new AbortController()
    pending.current=controller
    setBusy(true)
    setError('')
    try{
      const settings=await readAiSettings()
      if(controller.signal.aborted)return
      if(!settings.enabled){
        setError('AI連携はオフです。設定を確認してください。')
        return
      }
      const body=endpoint==='/api/ap-tutor'?{...payload,model:settings.model,effort:settings.effort}:{}
      const response=await fetch(endpoint,{
        method:'POST',headers:{'Content-Type':'application/json','X-AP-Note':'study'},
        body:JSON.stringify(body),signal:controller.signal,redirect:'error'
      })
      if(!response.headers.get('content-type')?.includes('application/json'))throw Error()
      const result=await response.json()
      if(controller.signal.aborted)return
      if(!response.ok)setError(result.error||'AIの処理に失敗しました。')
      else latest.current(result)
    }catch{
      if(!controller.signal.aborted)setError('AIを利用できません。このMacの起動アプリから開いてください。')
    }finally{
      if(pending.current===controller){
        pending.current=null
        setBusy(false)
      }
    }
  }
  return {busy,error,request,cancel:()=>pending.current?.abort()}
}
