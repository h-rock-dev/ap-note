import {useEffect,useRef,useState,type ReactNode} from 'react'
import {Check} from 'lucide-react'
import type {AppProps,Question} from '../types'
import {change,choices,clock,finish,remaining,rules,saveResult,type Action,type CbtRun} from './model'
import Paper from './Paper'
import Modal from './Modal'
import './exam.css'

type Props=AppProps&{run:CbtRun}
type Panel='finish'|'pause'|'instructions'
type Dispatch=(action:Action)=>void

export function Dialog({title,children,actions,close}:{
  title:string;children:ReactNode;actions:ReactNode;close:()=>void
}){
  return <Modal title={title} className="cb-dialog" close={close}>
    <div className="cb-message"><h2>{title}</h2>{children}</div>
    <footer>{actions}</footer>
  </Modal>
}

function Countdown({run,expire}:{run:CbtRun;expire:()=>void}){
  const [now,setNow]=useState(Date.now)
  const expired=useRef(expire)
  expired.current=expire
  useEffect(()=>{
    function tick(){
      const time=Date.now()
      setNow(time)
      if(!remaining(run,time))expired.current()
    }
    tick()
    const id=window.setInterval(tick,250)
    document.addEventListener('visibilitychange',tick)
    window.addEventListener('pageshow',tick)
    return ()=>{
      clearInterval(id)
      document.removeEventListener('visibilitychange',tick)
      window.removeEventListener('pageshow',tick)
    }
  },[run.since===null,run.id])
  return <div className="cb-clock" role="timer">残り時間 {clock(remaining(run,now))}</div>
}

function Status({run,byId,jump}:{run:CbtRun;byId:Map<string,Question>;jump:(n:number,index:number)=>void}){
  return <section className="cb-status" aria-label="解答状況一覧">
    <div className="cb-grid">
      {run.sheets.map((s,i)=>s.answers.map((a,j)=>{
        const label=run.mode==='choice'?String(i+1):byId.get(s.qid)!.parts[j].label
        const answered=!!a.value.trim(),current=run.position===i
        return <button key={s.qid+':'+j} onClick={()=>jump(i,j)}
          className={'cb-tile'+(a.flag?' flagged':'')+(answered?' answered':'')}
          aria-current={current?'step':undefined}
          aria-label={'問'+(i+1)+(run.mode==='choice'?'':' '+label)+' '+(answered?'解答済み':'未解答')+(a.flag?' 後で見直す':'')+(current?' 解答中':'')}>
          {label}{a.flag&&<Check size={14} strokeWidth={3}/>}</button>
      }))}
    </div>
    <div className="cb-legend">
      <div><span className="cb-tile"/>未解答</div>
      <div><span className="cb-tile answered"/>解答済み</div>
      <div><span className="cb-tile flagged"><Check size={13} strokeWidth={3}/></span>後で見直すもの</div>
      <div><span className="cb-tile current"/>解答中</div>
    </div>
  </section>
}

function Choice({run,send}:{run:CbtRun;send:Dispatch}){
  const a=run.sheets[run.position].answers[0]
  return <div className="cb-choice">
    <label><input type="checkbox" aria-label="この問題を後で見直す" checked={a.flag} onChange={()=>send({type:'flag'})}/>
      問{run.position+1}</label>
    <div className="cb-options">{choices.map(v=><button key={v} aria-pressed={v===a.value}
      onClick={()=>send({type:'answer',index:0,value:v===a.value?'':v})}>{v}</button>)}</div>
  </div>
}

export default function CbtExam({run,data,byId,update,go}:Props){
  const [panel,open]=useState<Panel|undefined>(run.since===null?'pause':undefined)
  const [status,show]=useState(false)
  const [invert,reverse]=useState(false)
  const [ratio,split]=useState(run.mode==='choice'?74:64)
  const pos=run.position, sheet=run.sheets[pos], q=byId.get(sheet.qid)!
  const busy=useRef(false)
  const latest=useRef(run)
  const all=sheet.answers.every(a=>a.flag)
  const resize=(pct:number)=>split(Math.min(80,Math.max(32,pct)))

  function end(){
    if(busy.current)return
    busy.current=true
    const record=finish(latest.current,byId,Date.now())
    update(saveResult(data,record))
    go('cbt-result',record.id)
  }
  function send(action:Action){
    const now=Date.now()
    if(busy.current)return
    if(remaining(latest.current,now)===0){end();return}
    const next=change(latest.current,action,now)
    latest.current=next
    update({cbt:next})
  }
  function jump(position:number){
    send({type:'move',position})
    show(false)
  }
  return <div className={'cb-exam'+(invert?' cb-inverse':'')}
    onCopy={e=>e.preventDefault()} onCut={e=>e.preventDefault()} onPaste={e=>e.preventDefault()}
    onContextMenu={e=>e.preventDefault()} onDragOver={e=>e.preventDefault()} onDrop={e=>e.preventDefault()}>
    <header className="cb-head">
      <div className="cb-brand">AP<small>演習ノート</small></div>
      <div className="cb-title"><h1>応用情報技術者試験 {rules[run.mode].label}試験</h1>
        <div>{run.sheets.length}問中{pos+1}問目</div></div>
      <div className="cb-head-end">
        <Countdown run={run} expire={end}/>
        <div className="cb-row">
          <button className="cb-invert" role="switch" aria-checked={invert} onClick={()=>reverse(!invert)}>白黒反転<span/></button>
          {run.kind==='practice'&&<button className="cb-btn" onClick={()=>{send({type:'pause'});open('pause')}}>一時停止</button>}
          <button className="cb-btn cb-guide" onClick={()=>open('instructions')}>注意事項</button>
          <button className="cb-btn" onClick={()=>open('finish')}>試験終了</button>
        </div>
      </div>
    </header>
    <div className="cb-body">
      <div className="cb-split" inert={status} aria-hidden={status}>
        <section aria-label="問題文" className="cb-left" style={{width:ratio+'%'}}>
          <Paper q={q}/>
        </section>
        <div className="cb-resize" role="separator" aria-label="左右の表示割合" aria-orientation="vertical"
          tabIndex={0} aria-valuemin={32} aria-valuemax={80} aria-valuenow={Math.round(ratio)}
          onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();resize(ratio+(e.key==='ArrowLeft'?-2:2))}}}
          onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={e=>{
            if(!e.currentTarget.hasPointerCapture(e.pointerId))return
            const b=e.currentTarget.parentElement!.getBoundingClientRect()
            resize(100*(e.clientX-b.left)/b.width)
          }}/>
        <section aria-label="解答欄" className="cb-right" key={q.id}>
          <Choice run={run} send={send}/>
        </section>
      </div>
      {status&&<Status run={run} byId={byId} jump={jump}/>}
    </div>
    <footer className="cb-foot">
      <div className="cb-row"><button className="cb-btn" aria-expanded={status} onClick={()=>show(!status)}>解答状況</button></div>
      <div className="cb-row">
        <button className="cb-btn cb-gray" aria-pressed={all} onClick={()=>send({type:'flag'})}>後で見直す</button>
        <button className="cb-btn" disabled={pos===0} onClick={()=>jump(pos-1)}>前の問題</button>
        <button className="cb-btn" disabled={pos===run.sheets.length-1} onClick={()=>jump(pos+1)}>次の問題</button>
      </div>
    </footer>
    {panel==='finish'&&<Dialog title="確認" close={()=>open(undefined)} actions={<>
      <button className="cb-btn" onClick={end}>はい</button>
      <button className="cb-btn" data-initial onClick={()=>open(undefined)}>いいえ</button></>}>
      <p>試験を終了します。終了後は解答を変更できません。</p>
    </Dialog>}
    {panel==='instructions'&&<Dialog title="注意事項" close={()=>open(undefined)}
      actions={<button className="cb-btn" onClick={()=>open(undefined)}>閉じる</button>}>
      <p>左の問題文を読み、右の解答欄で選んでください。同じ選択肢をもう一度押すと未解答に戻ります。</p>
      <p>「後で見直す」で印を付け、「解答状況」で問題番号を押すと、その問題に移動できます。</p>
      <p>残り時間が0になると自動的に終了します。</p>
    </Dialog>}
    {panel==='pause'&&<Dialog title="一時停止中" close={()=>{send({type:'resume'});open(undefined)}} actions={<>
      <button className="cb-btn" onClick={()=>{send({type:'resume'});open(undefined)}}>練習に戻る</button>
      <button className="cb-btn" onClick={()=>go('cbt')}>保存して中断</button></>}>
      <p>中断した練習は「CBT演習」から再開できます。</p>
    </Dialog>}
  </div>
}
