import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Bookmark, CheckCircle2, ChevronLeft, ChevronRight, MessageSquareText, Search, Trash2, X } from 'lucide-react'
import { grades, key, modeLabel, short } from './types'
import type { Annotation, AppProps, Attempt, Question, ResponseItem, Task } from './types'
import { checkKeywords, defaultKeywords, mistakeTags } from './keywords'
import Pdf from './Pdf'
import {AssessmentText,ChoiceHelp} from './Tutor'
import './notes.css'

type RecordItem = { q: Question; a: Attempt; item: ResponseItem }
type Row = { q: Question; record?: RecordItem; index?: number }
type Side = Annotation['side']

const date = (ms: number) => new Date(ms).toLocaleString('ja-JP', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
})
const shortDate = (ms: number) => new Date(ms).toLocaleDateString('ja-JP', { month:'2-digit', day:'2-digit' })
const anchor = ({a, item}: RecordItem) => a.id + '#' + item.index
const normalize = (str: string) => str.normalize('NFKC').toLowerCase()
const unique = (a: string[]) => [...new Set(a)]
const summary = (item:ResponseItem) => [item.memo, ...item.annotations.map(n=>n.text), item.next].filter(Boolean).join(' ・ ')
const switchMember = (list: string[], value: string) => list.includes(value)
  ? list.filter(v=>v!==value)
  : [...list, value]
const titleFor = ({q, index}: Row) => [
  short(q), q.mode==='written' && index!==undefined ? q.parts[index]?.label : ''
].filter(Boolean).join('　')

function GradeBadge({ item }: { item?: ResponseItem }) {
  return <span className={'badge '+(item?.grade || '')}>{item?.grade ? grades[item.grade] : '未演習'}</span>
}

function Tags({tags}: {tags: string[]}) {
  return <div className="nt-tags">{tags.map(tag=><span className="badge" key={tag}>{tag}</span>)}</div>
}

function task(row: Row): Task {
  return {qid:row.q.id, indexes: row.index===undefined ? undefined : [row.index]}
}

// Reviewed small questions are grouped into one exercise per original booklet question.
function groupTasks(rows: Row[]): Task[] {
  const groups = new Map<string, Task>()
  for (const row of rows) {
    const prev = groups.get(row.q.id)
    if (!prev) groups.set(row.q.id, task(row))
    else if (row.index !== undefined) prev.indexes?.push(row.index)
  }
  return [...groups.values()]
}

function entries({data, byId}: AppProps) {
  return data.attempts.flatMap(a => {
    const q = byId.get(a.qid)
    if (!q) return []
    return a.items.filter(item=>q.parts[item.index]).map(item=>({a, item, q}))
  })
}

function collectRows(records: RecordItem[], app: AppProps, tab: string) {
  const {data, byId} = app
  const archived = new Set(data.deleted.map(q=>q.id))
  const pending = new Set(data.review)
  const latest = new Map<string, RecordItem>()
  const reviewed = new Set<string>()
  const latestByQuestion = new Map<string, RecordItem>()
  const notes:Row[]=[]
  for (const r of records) {
    const {item,q} = r
    const k = key(q.id, item.index)
    if (!latest.has(k)) latest.set(k,r)
    if (!latestByQuestion.has(q.id)) latestByQuestion.set(q.id,r)
    const mistake = item.grade === 'no' || item.grade === 'part'
    if (mistake || latest.get(k)!==r) reviewed.add(k)
    if (mistake || item.assessment || item.tags.length || item.annotations.length || item.memo || item.next) {
      notes.push({q, index:item.index, record:r})
    }
  }
  if (tab==='notes') return notes
  const rows: Row[] = []
  if (tab==='favorites') {
    for (const id of data.favorites) {
      const q=byId.get(id)
      if (q && !archived.has(id)) rows.push({q, record:latestByQuestion.get(id)})
    }
  } else if (tab==='done') {
    for (const [k,r] of latest) {
      if (!archived.has(r.q.id) && !pending.has(k) && reviewed.has(k)) rows.push({q:r.q, index:r.item.index, record:r})
    }
  } else {
    for (const k of pending) {
      const split = k.lastIndexOf(':')
      const index = Number(k.slice(split+1))
      const q = byId.get(k.slice(0,split))
      if (q && q.parts[index] && !archived.has(q.id)) rows.push({q,index,record:latest.get(k)})
    }
  }
  return rows
}

function List({ app, records }: { app: AppProps; records:RecordItem[] }) {
  const { route, arg, data, go, start, update, notify } = app
  const book = route === 'notes'
  const tab = book ? 'notes' : arg==='favorites' || arg==='done' ? arg : 'waiting'
  const [field,setField] = useState('')
  const [mode,setMode] = useState('')
  const [tag,setTag] = useState('')
  const [query,setQuery] = useState('')
  const [sort,setSort] = useState('desc')
  const [page,setPage] = useState(0)
  const rows = useMemo(()=>collectRows(records,app,tab),[records,tab,app.byId,data.favorites,data.review,data.deleted])
  const fields = unique(rows.map(r=>r.q.field))
  const tags = unique(rows.flatMap(r=>r.record?.item.tags || []))
  const terms = normalize(query).split(/\s+/).filter(Boolean)
  const filtered = rows.filter(row=>{
    const {q,record}=row
    if (field && q.field!==field || mode && q.mode!==mode) return false
    if (tag && !record?.item.tags.includes(tag)) return false
    if (!terms.length) return true
    const item=record?.item
    const part=item && q.parts[item.index]
    const corpus=normalize([titleFor(row),q.title,q.field,q.text,item?.value,item && summary(item),
      item?.tags.join(' '),part?.prompt,part?.answer,part?.explanation,
      item?.assessment?.reason,item?.assessment?.correction,item?.assessment?.tip,
      data.explanations?.[q.id]?.reason].join(' '))
    return terms.every(t=>corpus.includes(t))
  }).sort((l,r)=>((r.record?.a.time||0)-(l.record?.a.time||0))*(sort==='desc'?1:-1))
  const max = Math.max(0,Math.ceil(filtered.length/7)-1)
  const current = Math.min(page,max)
  const offset = current*7
  const reset = () => {
    setField(''); setMode(''); setTag(''); setQuery(''); setSort('desc'); setPage(0)
  }
  const removeFavorite = (q:Question) => {
    update({favorites:switchMember(data.favorites,q.id)})
    notify('お気に入りから外しました')
  }
  const reviewEmpty = tab==='waiting' && rows.length===0
  const emptyTitle = !rows.length ? ({
    notes:'間違いノートはまだありません', waiting:'復習待ちの問題はありません',
    favorites:'お気に入りはまだありません', done:'復習済みの問題はありません'
  })[tab] : '条件に一致する問題がありません'
  const emptyMessage = ({
    notes:'演習中に残したメモと注釈、間違えた問題がここに表示されます。',
    waiting:'△ 部分正解・× 不正解の問題が自動で追加されます。',
    favorites:'演習中にブックマークした問題がここに表示されます。',
    done:'復習待ちの問題に正解すると、ここから見返せます。'
  })[tab]

  return <>
    <div className="page-title">
      <h1>{book?'間違いノート':'復習'}</h1>
      {!book && !!rows.length && <button className="btn primary" disabled={!filtered.length}
        onClick={()=>start(groupTasks(filtered),true)}>解き直しを始める <ArrowRight size={17}/></button>}
    </div>
    <div className={'nt-tools '+(book?'nt-tools-book':'')}>
      {book ? <label className="nt-search"><Search size={18}/><input type="search" placeholder="メモ・注釈・問題名を検索" aria-label="ノートを検索" value={query}
        onChange={e=>{setQuery(e.target.value);setPage(0)}}/></label>
      : <div className="tabs">
          <button className={tab==='waiting'?'active':''} onClick={()=>go('review')}>復習待ち　{data.review.length}</button>
          <button className={tab==='done'?'active':''} onClick={()=>go('review','done')}>復習済み</button>
          <button className={tab==='favorites'?'active':''} onClick={()=>go('review','favorites')}>お気に入り</button>
        </div>}
      <select aria-label="分野" value={field} onChange={e=>{setField(e.target.value);setPage(0)}}>
        <option value="">すべての分野</option>{fields.map(s=><option key={s}>{s}</option>)}
      </select>
      {book ? <select aria-label="タグ" value={tag} onChange={e=>{setTag(e.target.value);setPage(0)}}>
        <option value="">すべてのタグ</option>{tags.map(s=><option key={s}>{s}</option>)}
      </select> : <select aria-label="形式" value={mode} onChange={e=>{setMode(e.target.value);setPage(0)}}>
        <option value="">すべての形式</option><option value="written">記述式</option><option value="choice">四択</option>
      </select>}
      <select aria-label="表示順" value={sort} onChange={e=>{setSort(e.target.value);setPage(0)}}>
        <option value="desc">新しい順</option><option value="asc">古い順</option>
      </select>
    </div>
    {filtered.length ? <section className="card nt-list">
      <div className="nt-scroll"><table className={book?'nt-book-table':'nt-review-table'}>
        <colgroup>{(book?[22,16,32,15,10,5]:[22,16,10,15,16,11,10]).map((width,i)=>
          <col key={i} style={{width:width+'%'}}/>)}</colgroup>
        <thead><tr>
          <th>問題</th><th>分野</th>
          {book ? <><th>メモ・注釈</th><th>タグ</th></> : <><th>形式</th><th>前回の結果</th><th>間違えた理由</th></>}
          <th>最終演習</th><th aria-label="操作"/>
        </tr></thead>
        <tbody>{filtered.slice(offset,offset+7).map(row=>{
          const {q,record} = row
          const open = () => book && record ? go('detail',anchor(record)) : start([task(row)],true)
          const preview = record && summary(record.item)
          return <tr key={book && record?anchor(record):key(q.id,row.index??-1)} onClick={open}>
            <td><button className="nt-row-title" onClick={e=>{e.stopPropagation();open()}}>{titleFor(row)}</button></td>
            <td>{q.field}</td>
            {book ? <td>{preview ? <span className="nt-clip" title={preview}>{preview}</span>:<GradeBadge item={record?.item}/>}</td>
              : <><td>{modeLabel(q)}</td><td><GradeBadge item={record?.item}/></td></>}
            <td>{record?.item.tags.length?<Tags tags={record.item.tags}/>: '—'}</td>
            <td>{record?<time title={date(record.a.time)}>{shortDate(record.a.time)}</time>:'—'}</td>
            <td><div className="nt-inline">
              {!book && record && <button className="nt-icon" title="ノート詳細" aria-label={'ノート詳細 '+titleFor(row)} onClick={e=>{e.stopPropagation();go('detail',anchor(record))}}><MessageSquareText size={17}/></button>}
              {tab==='favorites' && <button className="nt-icon" title="お気に入りを外す" aria-label={'お気に入りを外す '+titleFor(row)} onClick={e=>{e.stopPropagation();removeFavorite(q)}}><Bookmark size={16} fill="currentColor"/></button>}
              <ChevronRight size={16} aria-hidden/>
            </div></td>
          </tr>
        })}</tbody>
      </table></div>
      <div className="nt-pagination">
        <span aria-live="polite">全 {filtered.length} 件中　{offset+1} – {Math.min(offset+7,filtered.length)} 件</span>
        {max>0 && <nav aria-label="ページ切り替え">
          {max>4 && <button className="btn" aria-label="前のページ" disabled={!current} onClick={()=>setPage(current-1)}><ChevronLeft size={15}/></button>}
          {Array.from({length:Math.min(max+1,5)},(_,i)=>i+Math.max(0,Math.min(current-2,max-4))).map(i=>
            <button key={i} className={'btn '+(current===i?'subtle':'')} aria-current={current===i?'page':undefined} onClick={()=>setPage(i)}>{i+1}</button>)}
          {max>4 && <button className="btn" aria-label="次のページ" disabled={current===max} onClick={()=>setPage(current+1)}><ChevronRight size={15}/></button>}
        </nav>}
      </div>
    </section> : <section className="card nt-empty">
      {reviewEmpty ? <CheckCircle2 size={52} color="#15803d"/> : <Search size={38}/>}
      <h2>{emptyTitle}</h2>
      {!rows.length ? <><p>{emptyMessage}</p>
        <button className="btn primary" onClick={()=>go(tab==='done'?'review':'fields')}>{tab==='done'?'復習待ちを見る':'新しい問題を解く'} <ArrowRight size={16}/></button>
      </> : <button className="btn" onClick={reset}>検索条件をクリア</button>}
    </section>}
  </>
}

function modelAnswer(record: RecordItem) {
  return record.q.parts[record.item.index].answer
}
function annotationQuote(record: RecordItem, annotation: Annotation) {
  const value = annotation.side==='model' ? modelAnswer(record):record.item.value
  return value.slice(annotation.start,annotation.end)
}

// Split by all boundaries to retain highlights even if annotations overlap.
function MarkedAnswer({record, side, onSelectRange}: {
  record: RecordItem; side: Side; onSelectRange?:(annotation: Annotation|null)=>void
}) {
  const {item}=record
  const value=side==='answer'?item.value:modelAnswer(record)
  const marks=item.annotations.filter(n=>n.side===side)
  const stops=[...new Set([0,value.length,...marks.flatMap(n=>[n.start,n.end])])].sort((a,b)=>a-b)
  function selectText(el: HTMLElement) {
    if (!onSelectRange) return
    const selection=window.getSelection()
    if (!selection?.rangeCount || selection.isCollapsed) return onSelectRange(null)
    const range=selection.getRangeAt(0)
    if (!el.contains(range.commonAncestorContainer)) return onSelectRange(null)
    const before=range.cloneRange()
    before.selectNodeContents(el)
    before.setEnd(range.startContainer,range.startOffset)
    const start=before.toString().length
    const end=start+range.toString().length
    if (end>start && end<=value.length) onSelectRange({side,start,end,text:''})
  }
  if (!value) return <p className="nt-answer nt-muted">{side==='answer'?'未解答':'解答例は原本を参照してください。'}</p>
  return <p className="nt-answer" onMouseUp={e=>selectText(e.currentTarget)} onKeyUp={e=>selectText(e.currentTarget)}>
    {stops.slice(1).map((end,i)=>{
      const start=stops[i]
      const titles=marks.filter(n=>n.start<=start && n.end>=end).map(n=>n.text)
      const text=value.slice(start,end)
      return titles.length ? <mark key={start} title={titles.join('\n')}>{text}</mark> : text
    })}
  </p>
}

function KeywordList({app,record}: {app:AppProps;record:RecordItem}) {
  const {data}=app
  const {item,q}=record
  if (q.mode!=='written'||!data.settings.keywords) return null
  const part=q.parts[item.index]
  const keywords=checkKeywords(item.value,data.keywords[key(q.id,item.index)]??(part.keywords?.length?part.keywords:defaultKeywords(part.answer)))
  return keywords.length ? <div className="nt-section">
    <h2>重要語句</h2>
    <div className="nt-tags">
      {keywords.map(({keyword,aliases,found},i)=><span className={'badge '+(found?'ok':'part')} key={i}
        title={(found?'一致':'要確認')+'　'+aliases.join(' / ')}>{found?'✓  ':'!  '}{keyword}</span>)}
    </div>
  </div> : null
}

function Editor({app,record,selection,close}: {
  app: AppProps; record:RecordItem; selection?:Annotation; close:()=>void
}) {
  const {item,a}=record
  const [draft,setDraft]=useState<ResponseItem>(()=>selection?{...item,annotations:[...item.annotations,selection]}:item)
  const [newTag,setNewTag]=useState('')
  const modal=useRef<HTMLDialogElement>(null)
  const choices=unique([...mistakeTags,...draft.tags])
  useEffect(()=>{
    const node=modal.current
    node?.showModal()
    if (selection) node?.querySelector<HTMLTextAreaElement>('.nt-annotation:last-of-type textarea')?.focus()
    return ()=>node?.close()
  },[selection])
  const addTag=()=>{
    const tag=newTag.trim()
    if(tag) setDraft({...draft,tags:unique([...draft.tags,tag])})
    setNewTag('')
  }
  const save=()=>{
    const tags=newTag.trim()?unique([...draft.tags,newTag.trim()]):draft.tags
    const changed={...draft,tags,annotations:draft.annotations.map(n=>({...n,text:n.text.trim()}))}
    app.update({attempts:app.data.attempts.map(attempt=>attempt.id===a.id?
      {...attempt,items:attempt.items.map(i=>i.index===item.index?changed:i)}:attempt)})
    app.notify('注釈とメモを保存しました')
    close()
  }
  return <dialog ref={modal} className="nt-editor" aria-labelledby="nt-edit-heading" onCancel={close}>
    <form onSubmit={e=>{e.preventDefault();save()}}>
      <header><h2 id="nt-edit-heading">注釈とメモを編集</h2>
        <button type="button" className="nt-icon" aria-label="閉じる" onClick={close}><X size={20}/></button></header>
      <div className="nt-edit-body">
        <div>
          {draft.annotations.map((n,i)=><div className="nt-annotation" key={i}>
            <div className="nt-between"><label htmlFor={'nt-annotation-'+i}>{n.side==='model'?'解答例':'自分の解答'}「{annotationQuote(record,n)}」</label>
              <button type="button" className="nt-icon" aria-label={'注釈 '+(i+1)+' を削除'} onClick={()=>setDraft({...draft,annotations:draft.annotations.filter((_,j)=>j!==i)})}><Trash2 size={16}/></button>
            </div>
            <textarea id={'nt-annotation-'+i} value={n.text} placeholder="注釈を入力" rows={2} required
              onChange={e=>setDraft({...draft,annotations:draft.annotations.map((v,j)=>j===i?{...v,text:e.target.value}:v)})}/>
          </div>)}
        </div>
        <label>メモ<textarea value={draft.memo} rows={3} placeholder="間違えた理由や気付いたこと"
          onChange={e=>setDraft({...draft,memo:e.target.value})}/></label>
        <label>次回気を付けること<textarea value={draft.next} rows={2} placeholder="解き直すときのポイント"
          onChange={e=>setDraft({...draft,next:e.target.value})}/></label>
        <fieldset>
          <legend>間違えた理由・タグ</legend>
          <div className="nt-tags">
            {choices.map(tag=><button type="button" key={tag} className="btn" aria-pressed={draft.tags.includes(tag)}
              onClick={()=>setDraft({...draft,tags:switchMember(draft.tags,tag)})}>{draft.tags.includes(tag)?'✓ ':''}{tag}</button>)}
          </div>
          <div className="nt-inline"><input type="text" value={newTag} onChange={e=>setNewTag(e.target.value)}
            placeholder="自由タグを入力" aria-label="自由タグ"
            onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();addTag()}}}/>
            <button type="button" className="btn" onClick={addTag} disabled={!newTag.trim()}>追加</button></div>
        </fieldset>
      </div>
      <footer>
        <button type="button" className="btn" onClick={close}>キャンセル</button>
        <button type="submit" className="btn primary" disabled={draft.annotations.some(n=>!n.text.trim())}>保存する</button>
      </footer>
    </form>
  </dialog>
}

function Problem({app,record,archived}: {app: AppProps; record: RecordItem; archived: boolean}) {
  const {item,q}=record
  const part=q.parts[item.index]
  const [show,setShow]=useState(false)
  const favorite=app.data.favorites.includes(q.id)
  const prompt=part.prompt || q.text || q.title
  const expandable=q.pdf||q.image||part.choices?.length||(part.prompt&&q.text)
  return <section className="card nt-problem">
    <div className="nt-between"><div className="nt-inline">
      <span className="badge">{modeLabel(q)}</span>
      <strong>{q.field}　/　{titleFor({q,index:item.index})}</strong>
      {archived && <span className="badge">アーカイブ</span>}
    </div>
    {!archived && <button className="nt-icon" aria-label="お気に入り" aria-pressed={favorite} title={favorite?'お気に入りから外す':'お気に入りに追加'}
      onClick={()=>app.update({favorites:switchMember(app.data.favorites,q.id)})}>
      <Bookmark size={19} fill={favorite?'currentColor':'none'}/></button>}
    </div>
    <div className="nt-between nt-prompt"><p>{prompt}</p>
      {!!expandable && <button className="nt-link" onClick={()=>setShow(!show)} aria-expanded={show}>
        {show?'閉じる':q.pdf?'問題冊子を見る →':'問題を見る →'}
      </button>}
    </div>
    {show && <div className="nt-expanded">
      {part.prompt&&q.text&&<p className="nt-wrap">{q.text}</p>}
      {q.image&&<img alt="添付された問題図" src={q.image}/>}
      {q.pdf&&<div className={q.mode==='choice'&&q.crop?'':'nt-pdf'}><Pdf q={q} zoom={app.data.settings.zoom}/></div>}
      {part.choices?.map((s,i)=><p key={i}>{'アイウエ'[i]}　{s}</p>)}
    </div>}
  </section>
}

function Detail({app,record,archived}: {app:AppProps;record:RecordItem;archived:boolean}) {
  const {item,q,a}=record
  const {data,update,notify}=app
  const part=q.parts[item.index]
  const k=key(q.id,item.index)
  const pending=data.review.includes(k)
  const [selection,setSelection]=useState<Annotation|null>(null)
  const [editing,setEditing]=useState<{selection?:Annotation}|null>(null)
  const toggleReview=()=>{
    update({review:switchMember(data.review,k)})
    notify(pending?'復習一覧から外しました':'復習一覧に追加しました')
  }
  return <div className="nt-columns">
    <section className="card nt-answers">
      <div className="nt-section">
        <div className="nt-between">
          <div className="nt-inline"><h2>自分の解答</h2><time>{date(a.time)}</time></div>
          <GradeBadge item={item}/>
        </div>
        <MarkedAnswer record={record} side="answer" onSelectRange={setSelection}/>
      </div>
      <div className="nt-section">
        <h2>{q.mode==='choice'?'正答':'解答例'}</h2>
        <MarkedAnswer record={record} side="model" onSelectRange={setSelection}/>
        {part.explanation&&<p className="nt-wrap">{part.explanation}</p>}
        {q.mode==='choice'&&<ChoiceHelp q={q} data={data} update={update}/>}
        {q.answerPdf&&<a className="nt-link" href={q.answerPdf+'#page='+(q.answerPage||1)} target="_blank" rel="noreferrer">IPA 解答例を開く ↗</a>}
      </div>
      {item.assessment&&<div className="nt-section"><AssessmentText value={item.assessment}/></div>}
      <KeywordList app={app} record={record}/>
      <div className="nt-bottom nt-between">
        {selection ? <button className="btn subtle" onClick={()=>setEditing({selection})}>＋ 選択範囲に注釈を追加</button>
          : <span className="nt-muted">解答の文字を選択して注釈を追加できます。</span>}
        {!archived && <button className="nt-link" onClick={toggleReview}>{pending?'復習から外す':'復習に追加'}</button>}
      </div>
    </section>
    <section className="card nt-notes">
      <div className="nt-section">
        <div className="nt-between"><h2>注釈とメモ</h2><button className="nt-link" onClick={()=>setEditing({})}>編集</button></div>
        {!!item.tags.length && <Tags tags={item.tags}/>}
        {item.annotations.map((n,i)=><div className="nt-note" key={i}>
          <h3>{n.side==='model'?'解答例の':''}「{annotationQuote(record,n)}」への注釈</h3>
          <p>{n.text}</p>
        </div>)}
        {item.memo&&<p className="nt-wrap">{item.memo}</p>}
        {!item.memo&&!item.annotations.length&&<p className="nt-muted">まだ注釈やメモはありません。</p>}
      </div>
      <div className="nt-section">
        <h3>次回気を付けること</h3>
        {item.next?<p className="nt-wrap">{item.next}</p>:<button className="nt-link" onClick={()=>setEditing({})}>＋ メモを残す</button>}
      </div>
      {!archived && q.mode==='written' && q.parts.length>1 && <button className="btn nt-bottom" onClick={()=>app.start([{qid:q.id}],true)}>大問全体を解き直す</button>}
    </section>
    {editing && <Editor app={app} record={record} selection={editing.selection} close={()=>{setEditing(null); setSelection(null)}}/>}
  </div>
}

function History({app,history}: {app: AppProps; history:RecordItem[]}) {
  const [comparing,compare]=useState(false)
  const [older,setOlder]=useState(1)
  const prior=history[older]||history[1]
  const current=history[0]
  return <div className="nt-history">
    {comparing && prior ? <section className="card nt-comparison">
      <div className="nt-between">
        <h2>解き直し比較</h2>
        <button className="nt-link" onClick={()=>compare(false)}>回答履歴に戻る</button>
      </div>
      {history.length>2 && <select value={older} onChange={e=>setOlder(Number(e.target.value))} aria-label="比較する回答">
        {history.slice(1).map(({a},i)=><option value={i+1} key={a.id}>{date(a.time)} の解答と比較</option>)}
      </select>}
      {[prior,current].map((r,i)=><div key={r.a.id} className="nt-section">
        <div className="nt-between">
          <div className="nt-inline"><h3>{i?'今回':older===1?'前回':'過去'}の解答</h3><time>{date(r.a.time)}</time></div>
          <GradeBadge item={r.item}/>
        </div>
        <MarkedAnswer record={r} side="answer"/>
        {summary(r.item)&&<p className="nt-callout">{summary(r.item)}</p>}
      </div>)}
      <div className="nt-section"><h3>解答例</h3><MarkedAnswer record={current} side="model"/></div>
      <KeywordList app={app} record={current}/>
    </section> : <>
      {history.slice(0,2).map(({a,item,q},i)=>{
        const record={a,item,q}
        return <section className="card nt-history-item" key={a.id}>
          <div className="nt-between"><div className="nt-inline">
            <h2>{i?'前回':'今回'}の回答</h2><time>{date(a.time)}</time></div>
            <GradeBadge item={item}/>
          </div>
          <MarkedAnswer record={record} side="answer"/>
          <div className={'nt-callout '+(item.grade||'')}>
            <span>{summary(item)||item.tags.join(' ・ ')||'メモはありません'}</span>
            <button className="nt-link" onClick={()=>app.go('detail',anchor(record))}>ノート詳細 →</button>
          </div>
        </section>
      })}
      {prior && <button className="btn primary nt-compare" onClick={()=>compare(true)}>前回・今回・解答例を並べて比較 <ArrowRight size={17}/></button>}
      {history.length>2 && <section className="card nt-earlier">
        <h2>過去の回答</h2>
        {history.slice(2).map(r=><button key={r.a.id} className="nt-between" onClick={()=>app.go('detail',anchor(r))}>
          <time>{date(r.a.time)}</time>
          <span className="nt-clip">{r.item.value||'未解答'}</span>
          <GradeBadge item={r.item}/><ChevronRight size={16}/>
        </button>)}
      </section>}
    </>}
  </div>
}

export default function Notes(app: AppProps) {
  const {route,arg,data,go,start}=app
  const records=useMemo(()=>entries(app),[app.byId,data.attempts])
  if (route==='notes' || route==='review') {
    return <div className="nt"><List app={app} records={records} key={route+arg}/></div>
  }
  const [id,idx]=arg.split('#')
  const record=records.find(({a,item})=>a.id===id&&(idx===undefined||item.index===Number(idx)))
  if (!record) return <div className="card nt-empty"><h2>回答が見つかりません</h2>
    <button className="btn" onClick={()=>go('notes')}>間違いノートへ</button>
  </div>
  const {q,item}=record
  const archived=data.deleted.some(row=>row.id===q.id)
  const history=records.filter(r=>r.q.id===q.id&&r.item.index===item.index)
  const viewingHistory=route==='history'
  return <div className="nt" key={anchor(record)}>
    <div className="page-title">
      <h1>{viewingHistory?'回答履歴':'ノート詳細'}</h1>
      <div className="nt-inline">
        <button className="btn" onClick={()=>go(viewingHistory?'detail':'history',anchor(record))}>
          {viewingHistory?'ノート詳細':'回答履歴'}
        </button>
        {!archived && <button className="btn primary" onClick={()=>start([{qid:q.id,indexes:[item.index]}],true)}>
          {q.mode==='written'?'小問を解き直す':'解き直す'} <ArrowRight size={17}/>
        </button>}
      </div>
    </div>
    <Problem app={app} record={record} archived={archived}/>
    {viewingHistory ? <History app={app} history={history}/> : <Detail app={app} record={record} archived={archived}/>}
  </div>
}
