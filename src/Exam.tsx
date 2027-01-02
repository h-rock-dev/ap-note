import { useEffect, useState, useRef, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Bookmark, Check, CheckCircle2, ChevronRight, CircleX, Edit3, Ellipsis, ExternalLink, Star, TriangleAlert, X } from 'lucide-react'
import { key, grades, short, type PracticeState, type AppProps, type Annotation, type Attempt, type Grade, type Part, type Question, type ResponseItem, type Session, type StudyData } from './types'
import { makeAttempt, reviewed } from './model'
import { checkKeywords, charCount, defaultKeywords, mistakeTags } from './keywords'
import Calculator from './cbt/Calculator'
import {EditorContext} from './cbt/Editor'
import {ExtraPaper,Paper,Scratch,Split} from './PracticeTools'
import PracticeWritten from './PracticeWritten'
import {ChoiceHelp,useAssessment} from './Tutor'
import {AnswerHistory,PracticeMenu,PracticeTabs} from './PracticePanels'
import {explanationLinks} from './explanationLinks'
import './exam.css'

type ExamProps = AppProps & { session:Session; q:Question }
type SetItem = (part: Partial<ResponseItem>) => void
type Controls = ExamProps & {
  changeItem:(item:ResponseItem, changes:Partial<ResponseItem>)=>void
  paper:ReactNode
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

type SaveProps={latest:()=>StudyData;save:()=>Promise<boolean>;saveState:string}

function resume(data:StudyData,q:Question,s:Session){
  // The learner may have edited a graded choice in the notebook while away.
  if(q.mode!=='choice'||s.stage!=='check')return s
  const stored=data.attempts.find(a=>a.id===s.current.id)
  return stored?{...s,current:stored}:s
}

export default function Exam(app:AppProps&SaveProps) {
  const session=app.data.session
  const q=session&&app.byId.get(session.current.qid)
  if (!session||!q) return <div className="ex-root"><div className="card ex-missing">進行中の演習がありません。<button className="btn primary" onClick={()=>app.go('home')}>ホームへ</button></div></div>
  if(session.stage==='finished')return <div className="ex-root">
    <header className="ex-header">
      <button className="ex-icon" aria-label="戻る" onClick={()=>app.go('home')}><ArrowLeft size={21}/></button>
      <h1>{session.review?'復習結果':'演習結果'}</h1><div className="ex-spacer"/>
      <button className="ex-notes-link" onClick={()=>app.go('notes')}><Bookmark size={17}/>間違いノート</button>
    </header>
    <Results {...app} session={session} q={q}/>
  </div>
  return <ExamPage key={session.current.id} {...app} session={resume(app.data,q,session)} q={q}/>
}

function ExamPage(props:ExamProps&SaveProps) {
  const {session:s,q,go,update,data,byId,latest,notify}=props
  const [dialog,show]=useState<'pause'|'submit'|'guide'>()
  const [editingNote,setEditingNote]=useState(false)
  const [memo,write]=useState(false)
  const [extra,duplicate]=useState(false)
  const [calc,calculate]=useState(false)
  const [status,list]=useState(false)
  const [inverse,reverse]=useState(false)
  const clip=useRef('')
  const choice=q.mode==='choice',done=s.stage==='check',comparing=done&&!choice
  const a=s.current, flags=s.practice?.flags??[]
  const exceeded=a.items.filter(i=>charCount(i.value)>(q.parts[i.index].limit??Infinity))
  const missing=a.items.filter(i=>!answered(i)).length
  const favorite=data.favorites.includes(q.id)
  const toggleFav=()=>update({favorites:favorite?data.favorites.filter(id=>id!==q.id):[...data.favorites,q.id]})
  const canLeave=()=>{
    if(!editingNote)return true
    notify('編集中の注釈を保存するか、キャンセルしてください。')
    return false
  }
  useEffect(()=>{
    if(!editingNote)return
    function warn(e:BeforeUnloadEvent){e.preventDefault();e.returnValue=true}
    window.addEventListener('beforeunload',warn)
    return ()=>window.removeEventListener('beforeunload',warn)
  },[editingNote])

  // A scroll, focus change and keystroke can occur in one render. Merge each
  // update with the latest session and ignore late events from the old sheet.
  function edit(change:(cur:Session,d:StudyData)=>Partial<StudyData>){
    const d=latest(),cur=d.session
    if(!cur||cur.current.id!==a.id||cur.stage!==s.stage)return
    update(change(resume(d,q,cur),d))
  }
  function patchPractice(patch:Partial<PracticeState>){
    edit(cur=>{
      const p={...cur.practice,...patch}
      if(patch.ink)p.ink={...cur.practice?.ink,...patch.ink}
      if(patch.views)p.views={...cur.practice?.views,...patch.views}
      return {session:{...cur,practice:p}}
    })
  }
  const tick=useRef(()=>{})
  tick.current=()=>{if(!document.hidden)edit(cur=>({session:{...cur,current:{...cur.current,seconds:cur.current.seconds+1}}}))}
  const timed=!done&&dialog!=='pause'
  useEffect(()=>{
    if(!timed)return
    const id=window.setInterval(()=>tick.current(),1000)
    return ()=>window.clearInterval(id)
  },[timed])
  function changeItem(item:ResponseItem,changes:Partial<ResponseItem>){
    edit((cur,d)=>{
      const current=withChange(cur.current,item,changes)
      const patch:Partial<StudyData>={session:{...cur,current}}
      if(choice&&done)patch.attempts=d.attempts.map(r=>r.id===a.id?current:r)
      return patch
    })
  }
  function grade(value:string){
    if(done)return
    edit((cur,d)=>{
      const item=cur.current.items[0]
      const current=withChange(cur.current,item,{value,grade:value===q.parts[item.index].answer?'ok':'no'})
      current.time=Date.now()
      return {session:{...cur,current,stage:'check'},attempts:[current,...d.attempts],review:reviewed(d.review,current)}
    })
  }
  function finish(toReview=false){
    if(!done||a.items.some(i=>!i.grade))return
    const next=s.tasks[s.position+1]
    const nextQuestion=next&&byId.get(next.qid)
    edit((cur,d)=>{
      const record=choice?cur.current:{...cur.current,time:Date.now()}
      const attempts=[record,...d.attempts.filter(t=>t.id!==record.id)]
      const completed=[...cur.completed,record.id]
      const session:Session=nextQuestion
        ? {...cur,completed,position:cur.position+1,current:makeAttempt(next,nextQuestion),activePart:0,stage:'answer',
          practice:cur.practice?.strict?{strict:true}:undefined}
        : {...cur,completed,current:record,stage:'finished',practice:undefined}
      return {attempts,review:choice?d.review:reviewed(d.review,record),session}
    })
    if(toReview)go('review')
    else if(!nextQuestion)go('results')
  }

  const paper={q,zoom:data.settings.zoom,state:s.practice,patch:patchPractice}
  const controls:Controls={...props,changeItem,finish,setEditingNote,canLeave,paper:<Paper {...paper}/>}
  const next=s.position+1<s.tasks.length
  const checked=flags.length===a.items.length
  return <EditorContext.Provider value={{kana:false,clip}}>
    <div className={'ex-root practice'+(inverse?' pr-inverse':'')}>
      <header className="pr-head">
        <div className="pr-identity"><div className="pr-logo">AP<small>演習ノート</small></div>
          <div><b>{s.review?'解き直し':'問題演習'}</b><small>{q.term||(q.custom?'自作問題':'サンプル')}</small></div>
        </div>
        <div className="pr-title"><h1>科目{choice?'A':'B'}　{q.field}{comparing?'　答え合わせ':''}</h1>
          <span>{q.number?'問'+q.number+'　／　':''}{s.position+1} / {s.tasks.length} 問目</span>
        </div>
        <div className="pr-menu">
          <div className="pr-time"><small>{props.saveState}</small>
            {data.settings.timer&&<span>経過時間　<b>{clock(a.seconds)}</b></span>}
          </div>
          <div className="pr-actions">
            <button className="pr-favorite" aria-label={favorite?'お気に入りを解除':'お気に入りに追加'} title="お気に入り" aria-pressed={favorite} onClick={toggleFav}>
              <Star size={22} fill={favorite?'currentColor':'none'}/>
            </button>
            <button className="pr-button pr-outline" aria-expanded={memo} onClick={()=>write(!memo)}>一時メモ</button>
            <PracticeMenu label="その他の操作" icon={<Ellipsis size={22}/>}>
              <button className="pr-invert" role="switch" aria-checked={inverse} onClick={()=>reverse(!inverse)}>白黒反転<i/></button>
              <button onClick={()=>show('guide')}>資料</button>
              {done&&<button onClick={()=>{if(canLeave())go('notes')}}>間違いノート</button>}
            </PracticeMenu>
            <button className="pr-button" onClick={()=>{if(canLeave())show('pause')}}>中断する</button>
          </div>
        </div>
      </header>
      {comparing?<Compare {...controls}/>:<>
        <Split {...paper}>
          {choice?<Choice {...controls} grade={grade}/>:<PracticeWritten q={q} session={s} changeItem={changeItem}
            patchPractice={patchPractice} select={activePart=>edit(cur=>({session:{...cur,activePart}}))}
            notify={notify} status={status} closeStatus={()=>list(false)}/>}
        </Split>
        <footer className="pr-foot">
          {!choice&&<button className="pr-button" aria-expanded={status} onClick={()=>list(!status)}>解答状況</button>}
          <button className="pr-button gray" aria-expanded={calc} onClick={()=>calculate(!calc)}>電卓</button>
          {!choice&&<button className="pr-button" aria-expanded={extra} onClick={()=>duplicate(!extra)}>問題（別画面）</button>}
          <div className="ex-spacer"/>
          {choice?<button className="pr-button primary" disabled={!done} onClick={()=>finish()}>{next?'次の問題':'結果を見る'}{next&&<ArrowRight size={17}/>}</button>:<>
            <button className="pr-button gray" aria-pressed={checked}
              onClick={()=>patchPractice({flags:checked?[]:a.items.map(i=>i.index)})}>{checked?'✓ ':''}後で見直す</button>
            <button className="pr-button primary" onClick={()=>show('submit')}>答え合わせ</button>
          </>}
        </footer>
        <Calculator visible={calc}/>
        {!choice&&extra&&<ExtraPaper {...paper} close={()=>duplicate(false)}/>}
      </>}
      {memo&&<Scratch q={q} session={s} patch={patchPractice} notify={notify} close={()=>write(false)} append={(pos,text)=>{
        const item=a.items[pos]
        changeItem(item,{memo:item.memo?item.memo+'\n'+text:text})
        notify(q.parts[item.index].label+'のメモに追記しました。')
      }}/>}
      {dialog==='submit'&&<Modal title="解答を提出しますか？" close={()=>show(undefined)}>
        <p>未解答 {missing} 件　字数超過 {exceeded.length} 件　後で見直す {flags.length} 件</p>
        {exceeded.length>0&&<p className="ex-band warn">{exceeded.map(i=>q.parts[i.index].label).join('、')}の字数が上限を超えています。全文を残します。</p>}
        <p>提出すると解答例と比較できます。提出後は解答を変更できません。</p>
        <footer><button className="btn" onClick={()=>show(undefined)}>解答に戻る</button>
          <button className="btn primary" onClick={()=>{
            edit(cur=>({session:{...cur,stage:'check',activePart:0}}))
            show(undefined);write(false);duplicate(false);calculate(false);list(false)
          }}>提出して確認</button></footer>
      </Modal>}
      {dialog==='pause'&&<Modal title="演習を中断しますか？" close={()=>show(undefined)}>
        <p>ここまでの解答と経過時間を保存します。ホームの「前回の続き」から再開できます。</p>
        <footer><button className="btn" onClick={()=>show(undefined)}>続ける</button>
          <button className="btn primary" onClick={async()=>{if(await props.save())go('home');else show(undefined)}}>保存して中断</button></footer>
      </Modal>}
      {dialog==='guide'&&<Modal title="資料と操作方法" close={()=>show(undefined)}>
        <p>{choice?'ア〜エを選ぶとすぐに採点します。選び直しはできません。':'設問横の旗で印を付け、「解答状況」で今の大問の設問に戻れます。「答え合わせ」で提出してから自己採点します。'}</p>
        {!choice&&<p>解答欄の歯車から字数制限を選べます。「警告のみ」は全文を残します。「上限を適用」は字数指定のある欄で超過分の入力を制限します。問題を別画面で開くと、それぞれにマーカーを引けます。</p>}
        <p>一時メモは次の問題に進むと消えます。残したい内容は設問のメモに追記してください。</p>
        <Sources q={q} answers={done}/>
        {choice&&done&&!q.custom&&q.crop&&<div className="ex-sources">
          {explanationLinks(q.id).map(l=><a key={l.url} className="ex-link" href={l.url} target="_blank" rel="noopener noreferrer">{l.label}<ExternalLink size={14}/></a>)}
        </div>}
      </Modal>}
    </div>
  </EditorContext.Provider>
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

function ComparisonPanel({q,item,part,set,prev,data,update,notify,setEditingNote,tutor,session}:ExamProps&{q:Question;item:ResponseItem;part:Part;set:SetItem;prev?:ResponseItem;setEditingNote:(v:boolean)=>void;tutor:ReactNode}) {
  const [tab,setTab]=useState(0)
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
  const unmatched=checks.filter(w=>!w.found)
  const matched=checks.filter(w=>w.found)
  const missing=unmatched.map(w=>w.keyword)
  const renderWord=({found,keyword,aliases}:typeof checks[number],i:number)=><div key={i} className={'ex-check'+(found?'':' missing')}>
    {!found&&<TriangleAlert size={18}/>}
    <span>{keyword}{aliases.length>1&&<small>（{aliases.slice(1).join('、')}）</small>}</span>
    <span className={'badge '+(found?'ok':'part')}>{found?'✓ 一致':'要確認'}</span>
  </div>
  const priorChecks=prev&&checks.length?checkKeywords(prev.value,words):[]
  const gained=checks.filter((w,i)=>w.found&&priorChecks[i]&&!priorChecks[i].found)
  const source=(note:Anchor)=>note.side==='answer'?item.value:part.answer
  const excerpt=(note:Anchor)=>source(note).slice(note.start,note.end)
  const whole=(side:Side)=>({side,start:0,end:(side==='answer'?item.value:part.answer).length})
  function edit(index=-1) {
    const note=index<0?{...(selected??whole(item.value?'answer':'model')),text:''}:item.annotations[index]
    if(!note.end) {notify('注釈を付ける解答文がありません。'); return}
    setTab(1)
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
      <PracticeTabs labels={['採点補助','メモ・注釈','履歴']} active={tab} select={setTab}>
        <>
          {data.settings.keywords&&<section className="pr-words">
            <div className="ex-row"><h2>重要語句チェック</h2><div className="ex-spacer"/>
              {checks.length>0&&<strong>{matched.length} / {checks.length} 一致</strong>}
            </div>
            {unmatched.map(renderWord)}
            {matched.length>0&&<details>
              <summary><ChevronRight size={18}/>一致した語句（{matched.length}件）</summary>
              {matched.map(renderWord)}
            </details>}
            <div className="ex-row">
              <p>{checks.length?'一致状況は自己採点の参考にしてください。':'重要語句は未設定です。'}</p>
              <button className="ex-link" onClick={()=>setKeywords(true)}>語句を編集</button>
            </div>
          </section>}
          {tutor}
          {!data.settings.keywords&&!tutor&&<section><p>重要語句チェックはオフです。左の解答例と比べて自己採点してください。</p></section>}
        </>
        <>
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
        </>
        {tab===2&&<AnswerHistory attempts={data.attempts} current={session.current} index={item.index} part={part}/>}
      </PracticeTabs>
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
    {showPaper&&<Modal title="問題文" wide close={()=>setShowPaper(false)}><div className="ex-modal-paper">{props.paper}</div></Modal>}
  </>
}

function Choice({q,session:s,data,update,changeItem,finish,grade}:Controls&{grade:(value:string)=>void}){
  const item=s.current.items[0]
  const part=q.parts[item.index]
  const k=key(q.id,item.index)
  const done=s.stage==='check',ok=item.grade==='ok'
  const [tab,setTab]=useState(0)
  const inReview=data.review.includes(k)
  if(!done)return <div className="pr-choice">
    <div className="ex-row"><h2>{q.term?part.label:q.title}</h2><div className="ex-spacer"/><small>未解答</small></div>
    <div className="ex-options">
      {kana.map(v=><button key={v} onClick={()=>grade(v)}><b>{v}</b></button>)}
    </div>
    <p className="ex-band">選ぶとすぐに採点します。<br/>選択後は解答を変更できません。</p>
    <details><summary>下書きメモ{item.memo?'（記入済み）':''}</summary>
      <textarea rows={3} aria-label="下書きメモ" value={item.memo} onChange={e=>changeItem(item,{memo:e.target.value})}/>
    </details>
  </div>
  const answerText=part.choices?.[kana.indexOf(part.answer)]
  return <div key="graded" className="ex-feedback">
    <div className={'pr-verdict '+(ok?'ok':'no')} role="status">
      <div className="ex-row">
        {ok?<CheckCircle2/>:<CircleX/>}<strong>{ok?'正解':'不正解'}</strong>
        <div className="ex-spacer"/>
        {ok?<button aria-pressed={inReview} onClick={()=>update({review:inReview?data.review.filter(t=>t!==k):[...data.review,k]})}>
          {inReview?'✓ 復習一覧から外す':'＋ 復習に追加'}
        </button>:inReview&&<span><Check size={17}/>復習追加済み</span>}
      </div>
      <div className="pr-pair">
        <div>あなたの解答<b>{item.value}</b></div>
        <div>正答<b>{part.answer}</b></div>
      </div>
    </div>
    <PracticeTabs labels={['解説','メモ','解答履歴']} active={tab} select={setTab}>
      <>
        {answerText&&<p><b>正答　{part.answer}　</b>{answerText}</p>}
        {part.explanation&&<p>{part.explanation}</p>}
        {!answerText&&!part.explanation&&(q.custom||!q.crop)&&<p>この問題には解説がありません。</p>}
        <ChoiceHelp q={q} data={data} update={update} practice/>
      </>
      <>
        <Memo item={item} set={patch=>changeItem(item,patch)}/>
        {!ok&&<button className="btn" onClick={()=>finish(true)}>メモを保存して復習へ</button>}
      </>
      {tab===2&&<AnswerHistory attempts={data.attempts} current={s.current} index={item.index} part={part}/>}
    </PracticeTabs>
  </div>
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
