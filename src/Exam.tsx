import { useEffect, useState, useRef, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Bookmark, CheckCircle2, ChevronRight, Clock, Edit3, ExternalLink, Pause, Pencil, Star, X } from 'lucide-react'
import { key, grades, short, type AppProps, type Annotation, type Attempt, type Grade, type Part, type Question, type ResponseItem, type Session, type StudyData } from './types'
import { makeAttempt } from './model'
import { checkKeywords, charCount, defaultKeywords, mistakeTags } from './keywords'
import Pdf from './Pdf'
import {ChoiceHelp,useAssessment} from './Tutor'
import './exam.css'

type ExamProps = AppProps & { session:Session; q:Question }
type SetItem = (part: Partial<ResponseItem>) => void
type Controls = ExamProps & {
  changeItem:(item:ResponseItem, changes:Partial<ResponseItem>)=>void
  onPause:()=>void
  finish:(toReview?:boolean)=>void
  setEditingNote:(v:boolean)=>void
  canLeave:()=>boolean
}

const gradeIds = Object.keys(grades) as Grade[]
const kana = ['ア','イ','ウ','エ']
const answered = (i:ResponseItem) => !!i.value.trim()
const previous = (a:Attempt[], current:Attempt, index:number) =>
  a.find(t=>t.id!==current.id && t.qid===current.qid && t.items.some(i=>i.index===index))?.items.find(i=>i.index===index)

function withChange(a:Attempt, item:ResponseItem, changes:Partial<ResponseItem>):Attempt {
  return {...a,items:a.items.map(i=>i.index===item.index ? {...i,...changes} : i)}
}

function reviewed(existing:string[], attempt:Attempt) {
  const next = new Set(existing)
  for (const item of attempt.items) {
    const k = key(attempt.qid,item.index)
    if (item.grade==='ok') next.delete(k)
    else if (item.grade) next.add(k)
  }
  return [...next]
}

function clock(s:number) {
  return [Math.floor(s/3600), Math.floor(s/60)%60, s%60].map(x=>String(x).padStart(2,'0')).join(':')
}

function Modal({title,close,children,wide=false}:{title:string;close:()=>void;children:ReactNode;wide?:boolean}) {
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const el=ref.current!
    el.showModal()
    return ()=>el.close()
  },[])
  return <dialog className={'ex-modal'+(wide?' is-wide':'')} aria-label={title} ref={ref} onCancel={close}>
    <header><h2>{title}</h2><button aria-label="閉じる" className="ex-icon" onClick={close}><X size={20}/></button></header>
    {children}
  </dialog>
}

function Sources({q,answers=false}:{q:Question;answers?:boolean}) {
  const list=[
    [q.source,'出典：IPA'],
    [q.custom||!q.pdf?null:q.pdf+'#page='+(q.page||1),'問題冊子'],
    [answers&&q.answerPdf?q.answerPdf+'#page='+(q.answerPage||1):null,'公式解答例'],
    [answers?q.commentPdf:null,'採点講評'],
  ]
  return list.some(([url])=>!!url) ? <div className="ex-sources">
    {list.map(([url,label])=>url&&<a className="ex-link" href={url} key={label} target="_blank" rel="noopener noreferrer">{label} <ExternalLink size={14}/></a>)}
  </div> : null
}

function CurrentPaper({q,zoom}:{q:Question;zoom:number}) {
  if (q.pdf&&!q.text&&!q.image) return <Pdf q={q} zoom={zoom}/>
  return <div className="ex-paper-scroll">
    <article className="ex-paper">
      <h2>{q.title}</h2>
      {q.text&&<p>{q.text}</p>}
      {q.image&&<img src={q.image} alt="問題の添付画像"/>}
      {!q.text&&!q.image&&q.parts.map((p,i)=><p key={i}><b>{p.label}</b>　{p.prompt}</p>)}
      <Sources q={q}/>
    </article>
    {q.pdf&&<div className="ex-embedded"><Pdf q={q} zoom={zoom}/></div>}
  </div>
}

export default function Exam(app:AppProps) {
  const session=app.data.session
  const q=session&&app.byId.get(session.current.qid)
  if (!session||!q) return <div className="ex-root"><div className="card ex-missing">進行中の演習がありません。<button className="btn primary" onClick={()=>app.go('home')}>ホームへ</button></div></div>
  // A graded choice can be edited in the notebook before the learner resumes.
  const stored=q.mode==='choice'&&session.stage==='check'&&app.data.attempts.find(a=>a.id===session.current.id)
  return <ExamPage key={session.current.id} {...app} session={stored?{...session,current:stored}:session} q={q}/>
}

function ExamPage(props:ExamProps) {
  const {session:s,q,go,update,data,byId}=props
  const [pause,setPause]=useState(false)
  const [editingNote,setEditingNote]=useState(false)
  const canLeave=()=>{
    if (!editingNote) return true
    props.notify('編集中の注釈を保存するか、キャンセルしてください。')
    return false
  }
  useEffect(()=>{
    if(!editingNote)return
    function warn(e:BeforeUnloadEvent){e.preventDefault();e.returnValue=true}
    window.addEventListener('beforeunload',warn)
    return ()=>window.removeEventListener('beforeunload',warn)
  },[editingNote])
  const a=s.current, choice=q.mode==='choice', finished=s.stage==='finished'
  const timed=s.stage==='answer'&&!pause
  const tick=useRef(()=>{})
  tick.current=()=>{if (timed&&!document.hidden) update({session:{...s,current:{...a,seconds:a.seconds+1}}})}
  useEffect(()=>{
    if (!timed) return
    const id=window.setInterval(()=>tick.current(),1000)
    return ()=>window.clearInterval(id)
  },[timed])

  const favorite=data.favorites.includes(q.id)
  const toggleFav=()=>update({favorites:favorite?data.favorites.filter(id=>id!==q.id):[...data.favorites,q.id]})
  const leave=()=>{if(canLeave())finished?go('home'):setPause(true)}
  function changeItem(item:ResponseItem,changes:Partial<ResponseItem>) {
    const current=withChange(a,item,changes)
    const patch:Partial<StudyData>={session:{...s,current}}
    // Choice attempts are recorded when selected. Keep later note edits on that same record.
    if (choice && s.stage==='check') patch.attempts=data.attempts.map(r=>r.id===a.id?current:r)
    update(patch)
  }
  function finish(toReview=false) {
    const done=choice?a:{...a,time:Date.now()}
    const attempts=[done,...data.attempts.filter(t=>t.id!==a.id)]
    const completed=[...s.completed,a.id]
    const next=s.tasks[s.position+1]
    const nextQuestion=next&&byId.get(next.qid)
    const session:Session=nextQuestion
      ? {...s,completed,position:s.position+1,current:makeAttempt(next,nextQuestion),activePart:0,stage:'answer'}
      : {...s,current:done,completed,stage:'finished'}
    update({attempts,review:choice?data.review:reviewed(data.review,done),session})
    if (toReview) go('review')
    else if (!nextQuestion) go('results')
  }
  const heading=finished?(s.review?'復習結果':'演習結果'):s.stage==='check'&&!choice?(s.review?'解き直し比較':'答え合わせ'):s.review?'解き直し':choice?'四択演習':'記述式演習'
  const context=q.field+'　/　'+(q.number?'問 '+q.number:q.title)
  const controls:Controls={...props,changeItem,onPause:leave,finish,setEditingNote,canLeave}
  return <div className="ex-root">
    <header className="ex-header">
      <button className="ex-icon" aria-label="戻る" onClick={leave}><ArrowLeft size={21}/></button>
      <h1>{heading}</h1>
      <div className="ex-context" title={context}>{context}</div>
      <span className="ex-chip">{q.term||(q.custom?'自作問題':'サンプル')}</span>
      {s.tasks.length>1&&<span className="ex-number">{s.position+1} / {s.tasks.length}</span>}
      <div className="ex-spacer"/>
      {!finished&&<button className={'ex-icon'+(favorite?' favored':'')} onClick={toggleFav} aria-pressed={favorite} aria-label={favorite?'お気に入りを解除':'お気に入りに追加'} title="お気に入り"><Star size={18} fill={favorite?'currentColor':'none'}/></button>}
      {s.stage==='answer'?<>
        <span className="ex-saved"><CheckCircle2 size={16}/>自動保存</span>
        {data.settings.timer&&<span className="ex-time"><Clock size={19}/>{clock(a.seconds)}</span>}
        <button className="ex-icon" aria-label="中断" onClick={leave}><Pause size={18}/></button>
      </>:<>
        <button className="ex-notes-link" onClick={()=>{if(canLeave())go('notes')}}><Bookmark size={17}/>間違いノート</button>
        <button className="ex-icon" aria-label="閉じる" onClick={leave}><X size={18}/></button>
      </>}
    </header>
    {finished?<Results {...props}/>:choice?<Choice {...controls}/>:s.stage==='answer'?<Written {...controls}/>:<Compare {...controls}/>}
    {pause&&<Modal title="演習を中断しますか？" close={()=>setPause(false)}>
      <p>ここまでの解答と経過時間を保存します。ホームの「前回の続き」から再開できます。</p>
      <footer><button className="btn" onClick={()=>setPause(false)}>続ける</button><button className="btn primary" onClick={()=>go('home')}>保存して中断</button></footer>
    </Modal>}
  </div>
}

function Written({q,session:s,data,update,changeItem,onPause}:Controls) {
  const [submit,setSubmit]=useState(false)
  const [ratio,setRatio]=useState(55.2)
  const [openDraft,setOpenDraft]=useState(-1)
  const inputs=useRef<(HTMLTextAreaElement|null)[]>([])
  const navButton=useRef<HTMLButtonElement>(null)
  useEffect(()=>{
    if(s.activePart) inputs.current[s.activePart]?.closest('section')?.scrollIntoView({block:'nearest'})
  },[])
  useEffect(()=>{
    navButton.current?.scrollIntoView({block:'nearest',inline:'nearest'})
  },[s.activePart])
  const {items}=s.current
  const count=items.filter(answered).length
  const exceeded=items.filter(i=>charCount(i.value)>(q.parts[i.index].limit??Infinity)).length
  const select=(pos:number)=>{
    const el=inputs.current[pos]
    if (el) {
      el.focus({preventScroll:true})
      el.closest('section')?.scrollIntoView({block:'nearest'})
    }
  }
  const move=(pct:number)=>setRatio(Math.max(35,Math.min(70,pct)))
  return <>
    <div className="ex-split">
      <div className="ex-left" style={{width:ratio+'%'}}><CurrentPaper q={q} zoom={data.settings.zoom}/></div>
      <div className="ex-drag" role="separator" aria-label="問題冊子の幅" aria-valuenow={Math.round(ratio)} aria-valuemin={35} aria-valuemax={70} aria-orientation="vertical" tabIndex={0}
        onDoubleClick={()=>setRatio(55.2)}
        onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight') move(ratio+(e.key==='ArrowLeft'?-2:2))}}
        onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId)) move(100*e.clientX/window.innerWidth)}}/>
      <div className="ex-sheet">
        <div className="ex-sheet-head"><h2>解答用紙</h2><span>解答済み　{count} / {items.length}</span><progress max={items.length} value={count}/></div>
        <div className="ex-items">
          {s.review&&<div className="ex-band">前回の解答と注釈は、提出後に表示します。</div>}
          {items.map((r,pos)=>{
            const part=q.parts[r.index]
            const n=charCount(r.value),limit=part.limit
            const over=!!limit&&n>limit
            const draft=pos===openDraft
            return <section key={r.index}>
              <div className="ex-row"><label htmlFor={'response-'+pos}>{part.label}</label>{limit&&<span className="ex-chip">{limit} 字以内</span>}
                <div className="ex-spacer"/>{answered(r)&&<CheckCircle2 size={18} color="#15803D"/>}</div>
              {part.prompt&&<p className="ex-prompt">{part.prompt}</p>}
              <div className={'ex-box'+(over?' over':'')}>
                <textarea rows={limit?(limit>50?5:4):1} ref={el=>{inputs.current[pos]=el}}
                  id={'response-'+pos} placeholder="解答を入力" value={r.value} aria-invalid={over}
                  onFocus={()=>{if(s.activePart!==pos)update({session:{...s,activePart:pos}})}}
                  onChange={e=>changeItem(r,{value:e.target.value})}/>
                <span>{over?'字数超過　':''}{n}{limit?' / '+limit:''} 字</span>
              </div>
              <button className="ex-draft" aria-expanded={draft} onClick={()=>setOpenDraft(draft?-1:pos)}>{draft?'−':r.memo?'✓':'＋'}　下書きメモ</button>
              {draft&&<textarea aria-label={part.label+'の下書きメモ'} rows={2} value={r.memo} onChange={e=>changeItem(r,{memo:e.target.value})} placeholder="考え方や迷った点を記入"/>}
            </section>
          })}
          <Sources q={q}/>
        </div>
      </div>
    </div>
    <footer className="ex-bottom">
      <button className="btn" onClick={onPause}>中断する</button>
      <div className="ex-nav">
        {items.map((r,pos)=><button key={r.index} title={q.parts[r.index].label} aria-label={q.parts[r.index].label+'に移動'} aria-current={s.activePart===pos?'step':undefined} ref={s.activePart===pos?navButton:undefined} className={'btn'+(answered(r)?' subtle':'')+(s.activePart===pos?' selected':'')} onClick={()=>select(pos)}>{pos+1}</button>)}
      </div>
      <span className="ex-hint">{exceeded?exceeded+' 問が字数制限を超えています':'入力内容は自動で保存されます'}</span>
      <button className="btn primary" onClick={()=>setSubmit(true)}>答え合わせ <ArrowRight size={17}/></button>
    </footer>
    {submit&&<Modal title="解答を提出しますか？" close={()=>setSubmit(false)}>
      <p>{count===items.length?'全 '+count+' 問の入力が完了しています。':'全 '+items.length+' 問のうち '+(items.length-count)+' 問が未回答です。'}提出すると解答例と比較できます。提出後は解答を変更できません。</p>
      {!!exceeded&&<p className="ex-band warn">{exceeded} 問が字数制限を超えています。</p>}
      <footer><button className="btn" onClick={()=>setSubmit(false)}>解答に戻る</button><button className="btn primary" onClick={()=>update({session:{...s,stage:'check',activePart:0}})}>提出して確認</button></footer>
    </Modal>}
  </>
}

function Memo({item,set}:{item:ResponseItem;set:SetItem}) {
  const [tag,setTag]=useState('')
  const toggle=(s:string)=>{if(s.trim())set({tags:item.tags.includes(s)?item.tags.filter(t=>t!==s):[...item.tags,s]})}
  const add=()=>{if(!item.tags.includes(tag.trim()))toggle(tag.trim());setTag('')}
  return <div className="ex-memo">
    <label>メモ<textarea rows={3} placeholder="間違えた理由や気付いたことを記入" value={item.memo} onChange={e=>set({memo:e.target.value})}/></label>
    <details open={item.tags.length>0||!!item.next||undefined}>
      <summary>間違えた理由・次回気を付けること</summary>
      <div className="ex-tags">{[...new Set([...mistakeTags,...item.tags])].map(s=><button key={s} className={'btn'+(item.tags.includes(s)?' subtle':'')} aria-pressed={item.tags.includes(s)} onClick={()=>toggle(s)}>{s}</button>)}</div>
      <form onSubmit={e=>{e.preventDefault();add()}}><input aria-label="自由タグ" placeholder="自由タグ" value={tag} onChange={e=>setTag(e.target.value)}/><button className="btn" disabled={!tag.trim()}>追加</button></form>
      <label>次回気を付けること<textarea rows={2} value={item.next} onChange={e=>set({next:e.target.value})}/></label>
    </details>
  </div>
}

type Side = Annotation['side']
type Anchor = Pick<Annotation,'side'|'start'|'end'>

function markedText(value:string, notes:Annotation[], missing:string[]) {
  const ranges=notes.map(({start,end})=>({start,end,note:true}))
  for (const keyword of missing) {
    if (!keyword) continue
    for (let pos=value.indexOf(keyword);pos>=0;pos=value.indexOf(keyword,pos+keyword.length)) {
      ranges.push({start:pos,end:pos+keyword.length,note:false})
    }
  }
  const points=[...new Set([0,value.length,...ranges.flatMap(r=>[r.start,r.end])])].sort((a,b)=>a-b)
  return points.slice(0,-1).map((start,i)=>{
    const fragment=value.slice(start,points[i+1])
    const hits=ranges.filter(r=>r.start<=start&&r.end>start)
    return hits.length?<mark key={start} className={hits.some(r=>r.note)?'ex-noted':''}>{fragment}</mark>:fragment
  })
}

function AnswerText({label,item,part,side,missing=[],pick}:{label:string;item:ResponseItem;part:Part;side:Side;missing?:string[];pick?:(anchor:Anchor)=>void}) {
  const value=side==='model'?part.answer:item.value
  const notes=item.annotations.filter(a=>a.side===side)
  const length=charCount(value)
  const over=part.limit!==undefined && length>part.limit
  const read=(el:HTMLParagraphElement)=>{
    const s=window.getSelection()
    if (!pick||!value||!s||!s.rangeCount||s.isCollapsed) return
    const r=s.getRangeAt(0)
    if (!el.contains(r.startContainer)||!el.contains(r.endContainer)) return
    // DOM ranges and String.slice both count UTF-16 code units. Never count
    // graphemes here: annotations must survive overlapping <mark> elements.
    const before=r.cloneRange()
    before.selectNodeContents(el)
    before.setEnd(r.startContainer,r.startOffset)
    const start=before.toString().length
    const end=start+r.toString().length
    if (end>start && end<=value.length && value.slice(start,end).trim()) pick({side,start,end})
  }
  return <section className="ex-answer">
    <div className="ex-row"><h3>{label}</h3><div className="ex-spacer"/><span className={over?'ex-over':''}>{over?'字数超過　':''}{length}{part.limit?' / '+part.limit:''} 字</span></div>
    <p tabIndex={pick?0:undefined} onMouseUp={e=>read(e.currentTarget)} onKeyUp={e=>read(e.currentTarget)} onTouchEnd={e=>read(e.currentTarget)}>
      {value?markedText(value,notes,missing):side==='answer'?'（未回答）':'公式解答例を参照してください。'}
    </p>
  </section>
}

function KeywordEditor({initial,inferred,close,save}:{initial:string[];inferred:string[];close:()=>void;save:(k:string[])=>void}) {
  const [value,setValue]=useState(initial.join('\n'))
  return <Modal title="重要語句の編集" close={close}>
    <p>1 行に 1 語句を入力します。同じ意味の表現は「|」で区切ります。</p>
    <label>重要語句<textarea rows={6} autoFocus value={value} onChange={e=>setValue(e.target.value)} placeholder="一般業務端末|一般端末"/></label>
    <button className="ex-link" onClick={()=>setValue(inferred.join('\n'))}>初期の語句に戻す</button>
    <footer>
      <button className="btn" onClick={close}>キャンセル</button>
      <button className="btn primary" onClick={()=>save([...new Set(value.split('\n').map(v=>v.trim()).filter(v=>/[^｜|\s]/.test(v)))])}>変更を保存</button>
    </footer>
  </Modal>
}

function ComparisonPanel({q,item,part,set,prev,data,update,notify,setEditingNote,tutor}:AppProps&{q:Question;item:ResponseItem;part:Part;set:SetItem;prev?:ResponseItem;setEditingNote:(v:boolean)=>void;tutor:ReactNode}) {
  const [selected,setSelected]=useState<Anchor>()
  const [editor,changeEditor]=useState<{note:Annotation;index:number}>()
  const setEditor=(next:typeof editor)=>{
    changeEditor(next)
    setEditingNote(!!next)
  }
  const [keywords,setKeywords]=useState(false)
  const section=useRef<HTMLElement>(null)
  const k=key(q.id,item.index)
  const initial=part.keywords?.length?part.keywords:defaultKeywords(part.answer)
  const words=data.keywords[k]??initial
  const checks=data.settings.keywords?checkKeywords(item.value,words):[]
  const missing=checks.filter(w=>!w.found).map(w=>w.keyword)
  const priorChecks=prev&&checks.length?checkKeywords(prev.value,words):[]
  const gained=checks.filter((w,i)=>w.found&&priorChecks[i]&&!priorChecks[i].found)
  const source=(note:Anchor)=>note.side==='answer'?item.value:part.answer
  const excerpt=(note:Anchor)=>source(note).slice(note.start,note.end)
  const whole=(side:Side)=>({side,start:0,end:(side==='answer'?item.value:part.answer).length})
  function edit(index=-1) {
    const note=index<0?{...(selected??whole(item.value?'answer':'model')),text:''}:item.annotations[index]
    if(!note.end) {notify('注釈を付ける解答文がありません。'); return}
    setEditor({note,index})
    requestAnimationFrame(()=>section.current?.scrollIntoView({block:'nearest'}))
  }
  const saveNote=()=>{
    if (!editor||!editor.note.text.trim()) return
    const annotations=item.annotations.slice()
    annotations[editor.index<0?annotations.length:editor.index]={...editor.note,text:editor.note.text.trim()}
    set({annotations})
    setSelected(undefined)
    setEditor(undefined)
    window.getSelection()?.removeAllRanges()
  }
  const pick=(anchor:Anchor)=>{
    setSelected(anchor)
    if(editor)setEditor({...editor,note:{...editor.note,...anchor}})
  }
  return <div className="ex-compare">
    <div className="card ex-comparison">
      <header>
        <div className="ex-row"><h2>{part.label}</h2>{part.limit&&<span className="ex-chip">{part.limit} 字以内</span>}</div>
        <p>{part.prompt||q.title}</p>
      </header>
      {prev&&<AnswerText label={'前回の解答　'+(prev.grade?grades[prev.grade]:'')} item={prev} part={part} side="answer"/>}
      <AnswerText label={prev?'今回の解答':'自分の解答'} item={item} part={part} side="answer" pick={pick}/>
      <AnswerText label="解答例" item={item} part={part} side="model" pick={pick} missing={missing}/>
      {gained.length>0&&<p className="ex-band ok ex-improvement">前回不足していた「{gained.map(w=>w.keyword).join('」「')}」が今回の解答に含まれています。</p>}
      <div className="ex-annotate"><Edit3 size={19}/>
        <span>{selected?'選択範囲　「'+excerpt(selected)+'」':'解答文の気になる箇所を選択して注釈を残せます。'}</span>
        <button className="btn" disabled={!!editor} onClick={()=>edit()}>＋ 注釈を追加</button>
      </div>
      {part.explanation&&<div className="ex-explanation"><h3>解説</h3><p>{part.explanation}</p></div>}
      {q.needsCheck&&<p className="ex-over">解答と字数制限は公式資料でも確認してください。</p>}
      <Sources q={q} answers/>
    </div>
    <aside className="card ex-sidebar">
      {tutor}
      {data.settings.keywords&&<section>
        <div className="ex-row"><h2>重要語句チェック</h2><div className="ex-spacer"/><button className="ex-link" onClick={()=>setKeywords(true)}>語句を編集</button></div>
        <p>一致状況は自己採点の参考にしてください。</p>
        {checks.length?checks.map(({found,keyword,aliases},i)=><div key={i} className="ex-check">
          <span>{keyword}{aliases.length>1&&<small>（{aliases.slice(1).join('、')}）</small>}</span>
          <span className={'badge '+(found?'ok':'part')}>{found?'✓  一致':'!  要確認'}</span>
        </div>):<p>重要語句は未設定です。</p>}
      </section>}
      {prev&&<section className="ex-prev">
        <h2>前回の注釈とメモ</h2>
        {prev.annotations.map((n,i)=><div key={i}><blockquote>「{(n.side==='answer'?prev.value:part.answer).slice(n.start,n.end)}」</blockquote><p>{n.text}</p></div>)}
        {prev.memo&&<p>{prev.memo}</p>}{prev.next&&<p>次回　{prev.next}</p>}
        {prev.tags.length>0&&<p>{prev.tags.join(' ・ ')}</p>}
        {!prev.annotations.length&&!prev.memo&&!prev.next&&!prev.tags.length&&<p>前回の記録はありません。</p>}
      </section>}
      <section ref={section}>
        <div className="ex-row"><h2>注釈</h2><small>{item.annotations.length} 件</small></div>
        {!item.annotations.length&&!editor&&<p>まだ注釈はありません。</p>}
        {item.annotations.map((n,i)=>editor?.index!==i&&<div className="ex-note" key={i}>
          <div className="ex-row"><blockquote>{n.side==='model'?'解答例':'解答'}「{excerpt(n)}」</blockquote>
            <div className="ex-spacer"/><button className="ex-link" disabled={!!editor} onClick={()=>edit(i)}>編集</button>
          </div>
          <p>{n.text}</p>
        </div>)}
        {editor&&<div className="ex-note-edit">
          <div className="ex-row">
            <button className="ex-link" disabled={!item.value} onClick={()=>pick(whole('answer'))}>自分の解答全体</button>
            <button className="ex-link" disabled={!part.answer} onClick={()=>pick(whole('model'))}>解答例全体</button>
          </div>
          <blockquote>「{excerpt(editor.note)}」</blockquote>
          <textarea rows={3} aria-label="注釈の内容" autoFocus placeholder="気付いたことを入力" value={editor.note.text} onChange={e=>setEditor({...editor,note:{...editor.note,text:e.target.value}})}/>
          <div className="ex-row">{editor.index>=0&&<button className="ex-link ex-over" onClick={()=>{set({annotations:item.annotations.filter((_,j)=>j!==editor.index)});setEditor(undefined);setSelected(undefined)}}>削除</button>}
            <div className="ex-spacer"/>
            <button className="btn" onClick={()=>setEditor(undefined)}>キャンセル</button>
            <button className="btn primary" disabled={!editor.note.text.trim()} onClick={saveNote}>注釈を保存</button>
          </div>
        </div>}
      </section>
      <section><Memo item={item} set={set}/></section>
    </aside>
    {keywords&&<KeywordEditor initial={words} inferred={initial} close={()=>setKeywords(false)} save={v=>{update({keywords:{...data.keywords,[k]:v}});setKeywords(false)}}/>}
  </div>
}

function Compare(props:Controls) {
  const {session:s,q,changeItem,finish,update,data,notify}=props
  const tutor=useAssessment(props)
  const [showPaper,setShowPaper]=useState(false)
  const currentTab=useRef<HTMLButtonElement>(null)
  const pos=s.activePart
  const items=s.current.items
  const item=items[pos]
  const part=q.parts[item.index]
  const prev=previous(data.attempts,s.current,item.index)
  const select=(index:number)=>{if(props.canLeave())update({session:{...s,activePart:index}})}
  const ungraded=items.filter(i=>!i.grade).length
  const next=()=>{
    if(!props.canLeave())return
    if(!ungraded) return finish()
    if(!item.grade) return notify('○・△・× から自己採点を選んでください。')
    const after=items.findIndex((i,j)=>j>pos&&!i.grade)
    select(after>=0?after:items.findIndex(i=>!i.grade))
  }
  useEffect(()=>{currentTab.current?.scrollIntoView({block:'nearest',inline:'nearest'})},[pos])
  return <>
    <div className="ex-tabs">
      <strong>{q.number?'問 '+q.number:'設問'}</strong>
      <div className="ex-tablist">
        {items.map((r,i)=><button key={r.index} className={'ex-tab'+(i===pos?' current':'')} ref={i===pos?currentTab:undefined} aria-pressed={i===pos} onClick={()=>select(i)}>
          <span className={r.grade?'badge '+r.grade:''}>{r.grade?grades[r.grade].split(' ')[0]+' ':''}{q.parts[r.index].label}</span>
        </button>)}
      </div>
      <button className="ex-link" onClick={()=>setShowPaper(true)}>問題文を確認する <ArrowRight size={15}/></button>
    </div>
    <ComparisonPanel tutor={tutor} key={item.index} {...props} prev={prev} item={item} part={part} set={patch=>changeItem(item,patch)}/>
    <footer className="ex-bottom ex-gradebar">
      <strong>自己採点</strong>
      {gradeIds.map(g=><button key={g} aria-pressed={item.grade===g} className={'btn ex-grade '+(item.grade===g?g:'')} onClick={()=>changeItem(item,{grade:g})}>{grades[g]}</button>)}
      <div className="ex-spacer"/>
      <span className="ex-hint">{ungraded?'未採点 '+ungraded+' / '+items.length:item.grade!=='ok'?'復習一覧に自動で追加されます':''}</span>
      <button className="btn primary" onClick={next}>{ungraded?'次の未採点へ':s.tasks.length>s.position+1?'保存して次の問題':s.review?'復習を完了する':'採点を保存'}<ArrowRight size={17}/></button>
    </footer>
    {showPaper&&<Modal title="問題文" wide close={()=>setShowPaper(false)}><div className="ex-modal-paper"><CurrentPaper q={q} zoom={data.settings.zoom}/></div></Modal>}
  </>
}

function Choice({q,session:s,data,update,changeItem,finish,onPause}:Controls) {
  const item=s.current.items[0]
  const part=q.parts[item.index]
  const k=key(q.id,item.index)
  const done=s.stage==='check'
  const ok=item.grade==='ok'
  const prev=previous(data.attempts,s.current,item.index)
  const inReview=data.review.includes(k)
  const nextTask=s.position+1<s.tasks.length
  const grade=(value:string)=>{
    if (done) return
    const current=withChange(s.current,item,{value,grade:value===part.answer?'ok':'no'})
    current.time=Date.now()
    update({
      session:{...s,current,stage:'check'},
      attempts:[current,...data.attempts],
      review:reviewed(data.review,current)
    })
  }
  return <>
    <div className="ex-choice">
      <article className="card ex-choice-card">
        <header><h2>{q.term?part.label:q.title}</h2><small>全 {s.tasks.length} 問</small><span className="ex-chip">四択</span></header>
        <div className="ex-choice-body">
          {q.pdf&&<div className={!q.crop?'ex-embedded':''}><Pdf q={q} zoom={data.settings.zoom}/></div>}
          {q.text&&<p>{q.text}</p>}
          {q.image&&<img src={q.image} alt="問題の添付画像"/>}
          {part.prompt&&part.prompt!==q.text&&<p>{part.prompt}</p>}
          <div className="ex-select-info">選択肢を一つ選んでください。</div>
          <div className={'ex-options'+(part.choices?.length?'':' compact')}>
            {kana.map((v,i)=>{
              const correct=done&&part.answer===v
              const selected=done&&item.value===v
              return <button key={v} type="button" className={correct?'right':selected?'wrong':''} disabled={done} onClick={()=>grade(v)}>
                <b>{v}</b>{part.choices?.[i]}{correct?<small>○ 正答</small>:selected?<small>× 選択した解答</small>:null}
              </button>
            })}
          </div>
          <Sources q={q} answers={done}/>
        </div>
      </article>
      <aside className="card ex-choice-side">
        <header><h2>解答とメモ</h2></header>
        {done?<div className="ex-feedback">
          <div className={'ex-band '+(ok?'ok':'no')} role="status">
            {ok?'○　正解です':'×　不正解です'}　 正答　{part.answer}　{part.choices?.[kana.indexOf(part.answer)]}
          </div>
          {part.explanation&&<div className="ex-explanation"><h3>解説</h3><p>{part.explanation}</p></div>}
          <ChoiceHelp q={q} data={data} update={update}/>
          {prev&&<p className="ex-prior-choice">前回の解答　{prev.value}　{prev.grade&&grades[prev.grade]}{prev.memo&&<><br/>{prev.memo}</>}</p>}
          <Memo item={item} set={patch=>changeItem(item,patch)}/>
          {!ok?<button className="btn" onClick={()=>finish(true)}>メモを保存して復習へ</button>:
            <button className="btn" onClick={()=>update({review:inReview?data.review.filter(t=>t!==k):[...data.review,k]})}>{inReview?'✓ 復習一覧から外す':'＋ 復習に追加'}</button>}
        </div>:<div className="ex-choice-empty"><Pencil size={45}/><h3>解答を選ぶと正誤が表示されます</h3><p>その場でメモを残せます。</p></div>}
      </aside>
    </div>
    <footer className="ex-bottom ex-choice-bottom">
      <button className="btn" onClick={onPause}>中断する</button><div className="ex-spacer"/>
      {done&&!ok&&<span className="ex-hint">この問題は復習一覧に追加されました</span>}
      <button className="btn primary" disabled={!done} onClick={()=>finish()}>{nextTask?'次の問題':'結果を見る'} <ArrowRight size={17}/></button>
    </footer>
  </>
}

function Results({session:s,byId,data,go,start}:ExamProps) {
  const records=s.completed.map(id=>data.attempts.find(a=>a.id===id)).filter((a):a is Attempt=>!!a)
  const rows=records.flatMap(a=>{
    const q=byId.get(a.qid)
    return q?a.items.map(item=>({item,q,a})):[]
  })
  const todo=rows.filter(r=>data.review.includes(key(r.q.id,r.item.index)))
  const note=rows.find(({item})=>item.annotations.length||item.memo||item.tags.length||item.next)||todo[0]||rows[0]
  return <div className="ex-result-wrap">
    <article className="card ex-result">
      <CheckCircle2 color={s.review?'#15803D':'#1D4ED8'} size={48}/>
      <h1>{s.review?'復習':'演習'}が完了しました</h1>
      <p>{todo.length?todo.length+' 件が復習一覧に入っています。':s.review?'正解した設問は復習一覧から外れます。記録と注釈は残ります。':'すべての設問に正解しました。'}</p>
      <div className="ex-counts">{gradeIds.map(g=><div key={g}>{grades[g]}<b>{rows.filter(r=>r.item.grade===g).length} 問</b></div>)}</div>
      <div className="ex-result-row heading"><span>設問</span><span>自分の解答</span><span>結果</span></div>
      {rows.map(({q,item,a})=><button key={a.id+'-'+item.index} className="ex-result-row" onClick={()=>go('detail',a.id+'#'+item.index)}>
        <b>{records.length>1?short(q)+' ':''}{q.mode==='written'||records.length===1?q.parts[item.index].label:''}</b>
        <span>{item.value||'（未回答）'}</span>
        {item.grade&&<span className={'badge '+item.grade}>{grades[item.grade]}</span>}
        <ChevronRight size={16}/>
      </button>)}
      <div className="ex-actions">
        <button className="btn" onClick={()=>go('home')}>ホームへ</button>
        <button className="btn" onClick={()=>start(s.tasks,s.review)}>もう一度解く</button>
        {note&&<button className="btn" onClick={()=>go(s.review?'history':'detail',note.a.id+'#'+note.item.index)}>{s.review?'回答履歴を見る':'メモ・注釈を見る'}</button>}
        <button className="btn primary" onClick={()=>go('review')}>復習一覧へ <ArrowRight size={17}/></button>
      </div>
    </article>
  </div>
}
