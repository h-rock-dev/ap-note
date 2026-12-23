import {useEffect,useRef,useState,type ReactNode} from 'react'
import {Check} from 'lucide-react'
import type {AppProps,Question} from '../types'
import {change,choices,clock,finish,remaining,required,rules,saveResult,selectable,type Action,type CbtRun} from './model'
import {Picker,Written} from './Written'
import Paper,{ExtraPaper} from './Paper'
import Modal from './Modal'
import Guide from './Guide'
import Calculator from './Calculator'
import Editor,{EditorContext} from './Editor'
import Floating from './Floating'
import {memoLimit,rewrite} from './scratch'
import './exam.css'

type Props=AppProps&{run:CbtRun}
type Panel='finish'|'shortage'|'pause'|'instructions'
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
    <div className={run.mode==='choice'?'cb-grid':'cb-groups'}>
      {run.sheets.map((s,i)=>{
        const tiles=s.answers.map((a,j)=>{
          const label=run.mode==='choice'?String(i+1):byId.get(s.qid)!.parts[j].label
          const answered=!!a.value.trim(),current=run.position===i
          return <button key={s.qid+':'+j} onClick={()=>jump(i,j)}
            className={'cb-tile'+(a.flag?' flagged':'')+(answered?' answered':'')}
            aria-current={current?'step':undefined}
            aria-label={'問'+(i+1)+(run.mode==='choice'?'':' '+label)+' '+(answered?'解答済み':'未解答')+(a.flag?' 後で見直す':'')+(current?' 解答中':'')}>
            {label}{a.flag&&<Check size={14} strokeWidth={3}/>}</button>
        })
        if(run.mode==='choice')return tiles
        return <div className="cb-group" key={s.qid}>
          <div>問{i+1}{selectable(run)&&<small>{run.selected.includes(i)?'選択済み':'未選択'}</small>}</div>
          <div>{tiles}</div>
        </div>
      })}
    </div>
    <div className="cb-legend">
      <div><span className="cb-tile"/>未解答</div>
      <div><span className="cb-tile answered"/>解答済み</div>
      <div><span className="cb-tile flagged"><Check size={13} strokeWidth={3}/></span>後で見直すもの</div>
      <div><span className="cb-tile current"/>解答中</div>
    </div>
  </section>
}

function Choice({run,q,send}:{run:CbtRun;q:Question;send:Dispatch}){
  const a=run.sheets[run.position].answers[0]
  const tutorial=run.kind==='tutorial'
  const label=tutorial?q.parts[0].label:'問'+(run.position+1)
  return <div className="cb-choice">
    <label><input type="checkbox" aria-label="この問題を後で見直す" checked={a.flag} onChange={()=>send({type:'flag'})}/>
      {label}</label>
    {tutorial&&!q.parts[0].choices?<p className="cb-guide-note">{q.parts[0].prompt}</p>:
      <div className="cb-options">{choices.map(v=><button key={v} aria-pressed={v===a.value}
        onClick={()=>send({type:'answer',index:0,value:v===a.value?'':v})}>{v}</button>)}</div>}
  </div>
}

export type ExamViewProps={
  run:CbtRun
  byId:Map<string,Question>
  onChange:(next:CbtRun)=>void
  onFinish:(run:CbtRun,timeout:boolean,inverted:boolean)=>void
  initialInvert?:boolean
  onPauseExit?:()=>void
}

export function CbtExamView({run,byId,onChange,onFinish,onPauseExit,initialInvert=false}:ExamViewProps){
  const [panel,open]=useState<Panel|undefined>(run.since===null?'pause':undefined)
  const [status,show]=useState(false)
  const [invert,reverse]=useState(initialInvert)
  const [calc,calculate]=useState(false)
  const [extra,duplicate]=useState(false)
  const [notepad,write]=useState(false)
  const clip=useRef('')
  const note=run.memo??{text:'',marks:[]}
  const written=run.mode==='written'
  const tutorial=run.kind==='tutorial'
  const [choosing,choose]=useState(selectable(run)&&!run.selectionConfirmed)
  const [example,selectExample]=useState([0])
  const [target,focus]=useState<{index:number}>()
  const [ratio,split]=useState(written?(tutorial?66:50):74)
  const pos=run.position, sheet=run.sheets[pos], q=byId.get(sheet.qid)!
  const busy=useRef(false)
  const latest=useRef(run)
  latest.current=run
  const all=sheet.answers.every(a=>a.flag)
  const resize=(pct:number)=>split(Math.min(80,Math.max(32,pct)))

  function end(timeout=false){
    if(busy.current)return
    busy.current=true
    onFinish(latest.current,timeout||remaining(latest.current,Date.now())===0,invert)
  }
  function send(action:Action){
    const now=Date.now()
    if(busy.current)return
    if(remaining(latest.current,now)===0){end(true);return}
    const next=change(latest.current,action,now)
    latest.current=next
    onChange(next)
  }
  function jump(position:number,index?:number){
    send({type:'move',position})
    focus(index===undefined?undefined:{index})
    show(false)
  }
  return <EditorContext.Provider value={{kana:!!run.kana,clip}}><div className={'cb-exam'+(invert?' cb-inverse':'')+(written?' cb-b':'')}
    onCopy={e=>e.preventDefault()} onCut={e=>e.preventDefault()} onPaste={e=>e.preventDefault()}
    onContextMenu={e=>e.preventDefault()} onDragOver={e=>e.preventDefault()} onDrop={e=>e.preventDefault()}>
    <header className="cb-head">
      <div className="cb-brand">AP<small>演習ノート</small></div>
      <div className="cb-title"><h1>{tutorial?'受験者向け チュートリアル':'応用情報技術者試験 '+rules[run.mode].label+'試験'}</h1>
        <div>{tutorial?run.sheets.length+'ページ中'+(pos+1)+'ページ目':run.sheets.length+'問中'+(pos+1)+'問目'}</div></div>
      <div className="cb-head-end">
        <Countdown run={run} expire={()=>end(true)}/>
        <div className="cb-row">
          <button className="cb-invert" role="switch" aria-checked={invert} onClick={()=>reverse(!invert)}>白黒反転<span/></button>
          {(selectable(run)||tutorial&&written&&pos===2)&&<button className="cb-btn" onClick={()=>choose(true)}>問題選択</button>}
          <button className="cb-btn" aria-expanded={notepad} onClick={()=>write(!notepad)}>メモ</button>
          {run.kind==='practice'&&<button className="cb-btn" onClick={()=>{send({type:'pause'});open('pause')}}>一時停止</button>}
          <button className="cb-btn cb-guide" onClick={()=>open('instructions')}>{tutorial?'参考資料':'注意事項'}</button>
          <button className="cb-btn" onClick={()=>open(!tutorial&&run.selected.length<required(run)?'shortage':'finish')}>{tutorial?'確認終了':'試験終了'}</button>
        </div>
      </div>
    </header>
    <div className="cb-body">
      <div className="cb-split" inert={status} aria-hidden={status}>
        <section aria-label="問題文" className="cb-left" style={{width:ratio+'%'}}>
          <Paper q={q} run={run} send={send}/>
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
          {written?<Written run={run} q={q} send={send} target={target}/>:<Choice run={run} q={q} send={send}/>}
        </section>
      </div>
      {status&&<Status run={run} byId={byId} jump={jump}/>}
    </div>
    <footer className="cb-foot">
      <div className="cb-row">
        <button className="cb-btn" aria-expanded={status} onClick={()=>show(!status)}>解答状況</button>
        <button className="cb-btn cb-gray" aria-expanded={calc} onClick={()=>calculate(!calc)}>電卓</button>
        {written&&<button className="cb-btn cb-green" aria-expanded={extra} onClick={()=>duplicate(!extra)}>問題（別画面）</button>}
      </div>
      <div className="cb-row">
        <button className="cb-btn cb-gray" aria-pressed={all} onClick={()=>send({type:'flag'})}>後で見直す</button>
        <button className="cb-btn" disabled={pos===0} onClick={()=>jump(pos-1)}>前の問題</button>
        <button className="cb-btn" disabled={pos===run.sheets.length-1} onClick={()=>jump(pos+1)}>次の問題</button>
      </div>
    </footer>
    <Calculator visible={calc}/>
    {extra&&<ExtraPaper q={q} run={run} send={send} close={()=>duplicate(false)}/>}
    {notepad&&<Floating name="メモ" kind="memo" resizable transparent close={()=>write(false)}
      bar={<div className="cb-changes">
        <button aria-pressed={!run.kana} onClick={()=>send({type:'kana',on:false})}>ローマ字</button>
        <button aria-pressed={!!run.kana} onClick={()=>send({type:'kana',on:true})}>かな</button>
      </div>} footer={<button className="cb-btn" onClick={()=>write(false)}>閉じる</button>}>
      <Editor label="メモ本文" field={{type:'paragraph',limit:memoLimit}} value={note.text}
        marks={note.marks} mark={marks=>send({type:'memo',memo:{...note,marks}})}
        change={value=>send({type:'memo',memo:rewrite(note,value)})}/>
    </Floating>}
    {choosing&&<Picker run={run} byId={byId} example={example} commit={positions=>{
      if(tutorial)selectExample(positions)
      else send({type:'select',positions})
      choose(false)
    }}/>}
    {(panel==='finish'||panel==='shortage')&&<Dialog key={panel} title="確認" close={()=>open(undefined)} actions={<>
      <button className="cb-btn" onClick={panel==='shortage'?()=>open('finish'):()=>end(false)}>はい</button>
      <button className="cb-btn" data-initial onClick={()=>open(undefined)}>いいえ</button></>}>
      {panel==='shortage'?<p>選択した問題数が不足しています（{run.selected.length} / {required(run)} 問）。<br/>
        選択していない問題は採点されません。よろしいですか？</p>:
        tutorial?<p>チュートリアルを終了します。</p>:
        <p>試験を終了します。終了後は解答を変更できません。</p>}
    </Dialog>}
    {panel==='instructions'&&<Guide run={run} bank={byId} close={()=>open(undefined)}/>}
    {panel==='pause'&&<Dialog title="一時停止中" close={()=>{send({type:'resume'});open(undefined)}} actions={<>
      <button className="cb-btn" onClick={()=>{send({type:'resume'});open(undefined)}}>練習に戻る</button>
      <button className="cb-btn" onClick={()=>onPauseExit?.()}>保存して中断</button></>}>
      <p>中断した練習は「CBT演習」から再開できます。</p>
    </Dialog>}
  </div></EditorContext.Provider>
}

export default function CbtExam({run,data,byId,update,go}:Props){
  return <CbtExamView run={run} byId={byId} onChange={next=>update({cbt:next})}
    onFinish={final=>{
      const record=finish(final,byId,Date.now())
      update(saveResult(data,record))
      go('cbt-result',record.id)
    }}
    onPauseExit={()=>go('cbt')}/>
}
