import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowLeft, CheckCircle, ChevronLeft, ChevronRight, MessageSquare, X } from 'lucide-react'
import { key, modeLabel, topics } from './types'
import { ChoiceHelp } from './Tutor'
import type { AppProps, Mode, Part, Question, StudyData } from './types'
import './manage.css'

const Pdf = lazy(() => import('./Pdf'))
const kana = ['ア','イ','ウ','エ']
const pageSize = 7
const fields = (questions: Question[]) => [...new Set([...topics, ...questions.map(q=>q.field)])]
const normalized = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s年度]/g,'')
const newId = () => 'custom-' + crypto.getRandomValues(new Uint32Array(4)).join('-')
const writtenPart = (): Part => ({ label:'設問 1', answer:'', keywords:[], limit:30 })
const choicePart = (): Part => ({ label:'問 1', answer:'', choices:['','','',''] })

export default function Manage(props: AppProps) {
  if (props.route==='manage') return <ProblemList key={props.arg} {...props} />
  const existing=props.data.custom.find(q=>q.id===props.arg)
  if(!existing && !['written','choice'].includes(props.arg)) {
    return <div className="card mg-empty">この問題は見つかりません。<button className="btn" onClick={()=>props.go('manage')}>問題管理へ</button></div>
  }
  return <Editor key={props.arg} {...props} existing={existing}/>
}

function ProblemList({questions,go,start,data,update,arg}:AppProps) {
  const [source,setSource]=useState(arg==='morning'?3:0)
  const [search,setSearch]=useState('')
  const [field,setField]=useState('')
  const [page,setPage]=useState(0)
  const [preview,setPreview]=useState<Question>()
  const query=search.trim().split(/\s+/).map(normalized).filter(Boolean)
  const results=[...data.custom,...questions.filter(q=>!q.custom)].filter(q=>{
    if (source===1 && (q.custom||q.sample)) return false
    if (source===2 && !q.custom) return false
    if (source===3 && (q.custom||q.mode!=='choice')) return false
    if (field && q.field!==field) return false
    if(!query.length)return true
    const content=normalized([q.title,q.field,modeLabel(q),q.term,q.year,q.number?'問'+q.number:'',q.text,
      q.mode==='choice'?q.parts[0].explanation:'',data.explanations?.[q.id]?.reason].join(' '))
    return query.every(word=>content.includes(word))
  })
  const count=Math.ceil(results.length/pageSize)
  const current=Math.min(page,Math.max(count-1,0))
  const offset=current*pageSize
  const open=(q:Question)=> q.custom ? setPreview(q) : start([{qid:q.id}])
  const position=preview?results.findIndex(q=>q.id===preview.id):-1
  const move=(delta:number)=>{
    const next=position+delta
    if(position<0||!results[next])return
    setPage(Math.floor(next/pageSize))
    setPreview(results[next])
  }
  return <div className="mg">
    <div className="page-title">
      <h1>問題管理</h1>
      <div className="mg-actions">
        <button className="btn" onClick={()=>go('edit','choice')}>＋ 四択を登録</button>
        <button className="btn primary" onClick={()=>go('edit','written')}>＋ 記述問題を登録</button>
      </div>
    </div>
    <div className="mg-filters">
      <div className="tabs">{['すべて','IPA 過去問','自作問題','午前の解説'].map((s,i)=>
        <button key={s} className={i===source?'active':''} aria-pressed={i===source}
          onClick={()=>{setPage(0);if(i===3)setField('');setSource(i)}}>{s}</button>)}</div>
      <input type="search" aria-label="問題名・年度で検索" placeholder="問題名・年度で検索" value={search} onChange={e=>{setPage(0);setSearch(e.target.value)}}/>
      <select aria-label="分野で絞り込み" value={field} onChange={e=>{setPage(0);setField(e.target.value)}}>
        <option value="">すべての分野</option>
        {(source===3?[...new Set(questions.filter(q=>!q.custom&&q.mode==='choice').map(q=>q.field))]:fields(questions)).map(s=><option key={s}>{s}</option>)}
      </select>
    </div>
    <div className="card mg-table">
      <table>
        <thead><tr><th>問題名</th><th>形式</th><th>分野</th><th>出典</th><th>操作</th></tr></thead>
        <tbody>
          {results.slice(offset,offset+pageSize).map(q=><tr key={q.id}>
            <td><button type="button" onClick={()=>source===3?setPreview(q):open(q)}>{q.term?q.term+'　'+(q.mode==='choice'?'午前':'午後')+' 問'+q.number:q.title}</button></td>
            <td>{modeLabel(q)}</td><td>{q.field}</td>
            <td><span className={'badge '+(q.custom?'mg-blue':'mg-gray')}>{q.custom?'自作':q.sample?'例題':'IPA'}</span></td>
            <td><button className="mg-text" onClick={()=>open(q)}>{source===3?'演習':'開く'}</button>
              {!q.custom&&q.mode==='choice'&&<button className="mg-text" onClick={()=>setPreview(q)}>解説</button>}
              {q.custom&&<button className="mg-text" onClick={()=>go('edit',q.id)}>編集</button>}</td>
          </tr>)}
        </tbody>
      </table>
      {!count?<div className="mg-empty">{source===2&&!data.custom.length?'自作問題はまだありません。':'該当する問題がありません。'}</div>:
        <div className="mg-pages"><span>全 {results.length.toLocaleString()} 件中　{offset+1} 〜 {Math.min(offset+pageSize,results.length)} 件</span>
          {count>1&&<>
            <button className="btn" disabled={!current} aria-label="前のページ" onClick={()=>setPage(current-1)}><ChevronLeft size={16}/></button>
            <select value={current} aria-label="ページ" onChange={e=>setPage(Number(e.target.value))}>{Array.from({length:count},(_,n)=><option key={n} value={n}>{n+1} / {count}</option>)}</select>
            <button className="btn" disabled={current===count-1} aria-label="次のページ" onClick={()=>setPage(current+1)}><ChevronRight size={16}/></button>
          </>}
        </div>}
    </div>
    <div className="mg-info"><MessageSquare size={18}/>{source===3?'問題名を押すと正答と解説を確認できます。閲覧のみの場合は学習記録に残りません。':'IPA の公開問題は年度別演習からも参照できます。自作問題は端末内に保存されます。'}</div>
    {preview&&(preview.custom?
      <Preview q={preview} zoom={data.settings.zoom} onBack={()=>setPreview(undefined)} onEdit={()=>go('edit',preview.id)} onStart={()=>start([{qid:preview.id}])}/>:
      <MorningPreview key={preview.id} q={preview} data={data} update={update}
        previous={source===3&&position>0?()=>move(-1):undefined}
        next={source===3&&position>=0&&position<results.length-1?()=>move(1):undefined}
        close={()=>setPreview(undefined)} run={()=>{setPreview(undefined);start([{qid:preview.id}])}}/>)}
  </div>
}

function useDialog() {
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const dlg=ref.current!
    dlg.showModal()
    return ()=>dlg.close()
  },[])
  return ref
}

function MorningPreview({q,data,update,close,run,previous,next}:Pick<AppProps,'data'|'update'>&{
  q:Question;close:()=>void;run:()=>void;previous?:()=>void;next?:()=>void
}){
  const ref=useDialog()
  const part=q.parts[0]
  return <dialog ref={ref} className="mg-preview" onCancel={close} aria-label="午前の解説">
    <div className="mg-preview-head">
      <button aria-label="一覧に戻る" onClick={close}><ArrowLeft size={20}/></button>
      <h2>午前の解説</h2><span>{q.title}</span>
      <button aria-label="閉じる" onClick={close}><X size={20}/></button>
    </div>
    <div className="mg-preview-grid four">
      <section className="card"><h2>{q.field}　問{q.number}</h2>
        <div className="mg-preview-pad"><Suspense fallback="問題を読み込んでいます…"><Pdf q={q} zoom={data.settings.zoom}/></Suspense></div>
      </section>
      <section className="card"><h2>正答　{part.answer}</h2><div className="mg-preview-pad">
        {part.explanation&&<p>{part.explanation}</p>}
        <ChoiceHelp q={q} data={data} update={update}/>
      </div></section>
    </div>
    <div className="mg-preview-foot"><button className="btn" onClick={close}>一覧に戻る</button>
      {(previous||next)&&<div className="flex gap-1">
        <button className="btn" aria-label="前の解説" title="前の解説" disabled={!previous} onClick={previous}><ChevronLeft size={17}/></button>
        <button className="btn" aria-label="次の解説" title="次の解説" disabled={!next} onClick={next}><ChevronRight size={17}/></button>
      </div>}
      <span>解説の閲覧は演習回数に含まれません。</span>
      <button className="btn primary" onClick={run}>この問題を解く →</button>
    </div>
  </dialog>
}

function Remove({q,cancel,confirm}:{q:Question;cancel:()=>void;confirm:()=>void}){
  const ref=useDialog()
  return <dialog className="mg-delete" ref={ref} onCancel={cancel} aria-labelledby="remove-title">
    <div className="mg-line"><h2 id="remove-title">自作問題を削除しますか？</h2><button aria-label="閉じる" type="button" onClick={cancel}><X size={18}/></button></div>
    <p>「{q.title}」を問題一覧から削除します。過去の回答とメモは、学習記録に残ります。</p>
    <div className="mg-info"><MessageSquare size={17}/>削除した問題は元に戻せません。</div>
    <div className="mg-actions">
      <button className="btn" type="button" onClick={cancel}>キャンセル</button>
      <button className="btn danger" type="button" onClick={confirm}>削除する</button>
    </div>
  </dialog>
}

// An old attempt must continue to refer to the same prompts, answers and character offsets.
function archive(data:StudyData,q:Question):Partial<StudyData>{
  const keep=data.attempts.some(a=>a.qid===q.id)||data.session?.tasks.some(t=>t.qid===q.id)
  const prefix=q.id+':'
  return {
    custom:data.custom.filter(item=>item.id!==q.id),
    deleted:keep?[q,...data.deleted]:data.deleted,
    favorites:data.favorites.filter(id=>id!==q.id),
    review:data.review.filter(id=>!id.startsWith(prefix)),
    keywords:keep?data.keywords:Object.fromEntries(Object.entries(data.keywords).filter(([k])=>!k.startsWith(prefix)))
  }
}

async function readAttachment(file:File): Promise<string> {
  if(!['application/pdf','image/png','image/jpeg','image/webp','image/gif'].includes(file.type))
    throw Error('PDF、PNG、JPEG、WebP、GIF のいずれかを選択してください。')
  if(file.type==='application/pdf' && !((await file.slice(0,1024).text()).includes('%PDF-')))
    throw Error('PDF を読み込めません。別のファイルを選択してください。')
  if(file.type!=='application/pdf') {
    try { (await createImageBitmap(file)).close() }
    catch { throw Error('画像を読み込めません。別のファイルを選択してください。') }
  }
  return await new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(String(reader.result))
    reader.onerror=()=>reject(Error('ファイルを読み込めません。'))
    reader.readAsDataURL(file)
  })
}

function Editor({data,questions,go,start,update,notify,arg,existing}:AppProps & {existing?:Question}){
  const [mode,setMode]=useState<Mode>(existing?.mode??(arg as Mode))
  const [title,setTitle]=useState(existing?.title??'')
  const [text,setText]=useState(existing?.text??'')
  const [field,setField]=useState(existing?.field||topics[0])
  const [attachment,setAttachment]=useState(existing?.image||existing?.pdf)
  const [fileName,setFileName]=useState(existing?.image?'添付画像':'添付 PDF')
  const fileRef=useRef<HTMLInputElement>(null)
  const [reading,setReading]=useState(false)
  const [preview,setPreview]=useState<Question>()
  const [removing,setRemoving]=useState(false)
  const [parts,setParts]=useState<Part[]>(()=>existing?.mode==='written'?existing.parts.map((p,i)=>({...p,keywords:data.keywords[key(existing.id,i)]??p.keywords})):[writtenPart()])
  const [choice,setChoice]=useState<Part>(existing?.mode==='choice'?existing.parts[0]:choicePart())
  const four=mode==='choice'
  const [error,setError]=useState('')
  const [fileError,setFileError]=useState('')
  const [id]=useState(newId)
  const keepPrevious=existing&&(data.attempts.some(a=>a.qid===existing.id)||data.session?.tasks.some(t=>t.qid===existing.id))
  function editPart(idx:number,changes:Partial<Part>){
    setParts(items=>items.map((item,i)=>i===idx?{...item,...changes}:item))
  }
  async function attach(file:File){
    setReading(true);setFileError('')
    try {setAttachment(await readAttachment(file));setFileName(file.name)}
    catch(err){setFileError((err as Error).message)}
    finally{setReading(false)}
  }
  function submit(e:FormEvent){
    e.preventDefault()
    if(!title.trim())return setError('問題名を入力してください。')
    if(!text.trim()&&!attachment&&!(!four&&parts.every(p=>p.prompt?.trim())))return setError('問題文を入力するか、PDF・画像を添付してください。')
    if(four){
      const options=choice.choices!.map(v=>v.trim())
      if(options.some(v=>!v))return setError('すべての選択肢を入力してください。')
      if(new Set(options).size!==4)return setError('選択肢が重複しています。')
      if(!choice.answer)return setError('正答を一つ指定してください。')
    }else if(parts.some(p=>!p.answer.trim()))return setError('すべての設問に解答例を入力してください。')
    setError('')
    setPreview({
      id:existing&&!keepPrevious?existing.id:id,custom:true,title:title.trim(),mode,field,text:text.trim(),
      pdf:attachment?.startsWith('data:application/pdf')?attachment:undefined,
      image:attachment?.startsWith('data:image/')?attachment:undefined,
      parts:four?[{...choice,choices:choice.choices!.map(v=>v.trim())}]:parts.map((p,i)=>({...p,label:'設問 '+(i+1),answer:p.answer.trim()}))
    })
  }
  function save(q:Question,run:boolean){
    const patch=existing?archive(data,existing):{}
    if(existing&&data.favorites.includes(existing.id))patch.favorites=[...patch.favorites!,q.id]
    update({...patch,custom:[q,...(patch.custom??data.custom)]})
    notify(existing?'問題を更新しました。':'自作問題を登録しました。')
    setPreview(undefined)
    go('manage')
    if(run)start([{qid:q.id}])
  }
  return <div className="mg">
    <form onSubmit={submit} onInput={()=>setError('')}>
      <div className="page-title">
        <h1>{existing?'問題を編集':four?'四択を登録':'記述問題を登録'}</h1>
        <div className="mg-actions">
          <button type="button" className="btn" onClick={()=>go('manage')}>キャンセル</button>
          <button type="submit" disabled={reading} className="btn primary">プレビュー →</button>
        </div>
      </div>
      {error&&<div role="alert" className="mg-error">{error}</div>}
      <div className="mg-grid">
        <section className="card">
          <h2>問題文と解答</h2>
          <div className="mg-pad">
            <label className="mg-control">問題名<input required autoFocus value={title} onChange={e=>setTitle(e.target.value)} placeholder="例：HTTPS の役割"/></label>
            <div className="mg-line">
              <label htmlFor="mg-question">問題文</label>
              <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp,image/gif" hidden ref={fileRef}
                onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void attach(file)}}/>
              <button type="button" className="mg-text" disabled={reading} onClick={()=>fileRef.current?.click()}>{reading?'読み込み中…':attachment?'添付を変更':'＋ PDF・画像を添付'}</button>
            </div>
            <textarea id="mg-question" className="mg-question" rows={3} value={text} placeholder="問題文を入力" onChange={e=>setText(e.target.value)}/>
            {fileError&&<div role="alert" className="mg-error">{fileError}</div>}
            {attachment&&<div className="mg-file">{fileName}<button type="button" className="mg-text" onClick={()=>setAttachment(undefined)}>添付を解除</button></div>}
            {four?<ChoiceForm choice={choice} setChoice={setChoice}/>:parts.map((part,i)=>
              <div className="mg-part" key={i}>
                <div className="mg-line">
                  <h3>設問 {i+1}</h3>
                  {parts.length>1&&<button type="button" className="mg-text" onClick={()=>setParts(parts.filter((_,j)=>j!==i))}>設問を削除</button>}
                  {i===parts.length-1&&<button type="button" className="mg-text" onClick={()=>setParts([...parts,writtenPart()])}>＋ 設問を追加</button>}
                </div>
                {(parts.length>1||part.prompt!==undefined)&&<label className="mg-control">設問文<input value={part.prompt||''} onChange={e=>editPart(i,{prompt:e.target.value})} placeholder="この設問の問い（任意）"/></label>}
                <label className="mg-control">解答例<textarea rows={2} required value={part.answer} onChange={e=>editPart(i,{answer:e.target.value})} placeholder="解答例を入力"/></label>
                <KeywordField words={part.keywords??[]} onChange={keywords=>editPart(i,{keywords})}/>
              </div>)}
          </div>
        </section>
        <section className="card mg-config">
          <h2>出題設定</h2>
          <div className="mg-pad">
            <div className="mg-control">問題形式
              <div className="mg-actions">
                <button type="button" className={'btn'+(!four?' subtle':'')} aria-pressed={!four} onClick={()=>{setMode('written');setError('')}}>記述式</button>
                <button type="button" className={'btn'+(four?' subtle':'')} aria-pressed={four} onClick={()=>{setMode('choice');setError('')}}>四択</button>
              </div>
            </div>
            <label className="mg-control">分野
              <select value={field} onChange={e=>setField(e.target.value)}>{fields(questions).map(s=><option key={s}>{s}</option>)}</select>
            </label>
            {four?<label className="mg-control">出題順<input value="選択肢を固定" readOnly/></label>:
              parts.map((p,i)=><label className="mg-control" key={i}>{parts.length>1?'設問 '+(i+1)+' の':''}文字数制限
                <span className="mg-limit"><input type="number" min="1" step="1" value={p.limit??''} placeholder="制限なし" onChange={e=>editPart(i,{limit:e.target.value?Number(e.target.value):undefined})}/>字以内</span>
              </label>)}
            {existing&&<div className="mg-remove">
              {keepPrevious&&<p>更新前の回答とメモは学習記録に残ります。</p>}
              <button type="button" className="btn danger" onClick={()=>setRemoving(true)}>この問題を削除</button>
            </div>}
          </div>
        </section>
      </div>
    </form>
    {removing&&existing&&<Remove q={existing} cancel={()=>setRemoving(false)} confirm={()=>{update(archive(data,existing));go('manage');notify('自作問題を削除しました。')}}/>}
    {preview&&<Preview q={preview} zoom={data.settings.zoom} onBack={()=>setPreview(undefined)} onSave={()=>save(preview,false)} onStart={()=>save(preview,true)} updating={!!existing}/>}
  </div>
}

function ChoiceForm({choice,setChoice}:{choice:Part;setChoice:(choice:Part)=>void}){
  return <div className="mg-options">
    <div className="mg-line"><strong>選択肢</strong><span>正答を指定</span></div>
    {kana.map((letter,i)=><div className="mg-option" key={letter}>
      <label htmlFor={'option-'+i}>{letter}</label>
      <input id={'option-'+i} required value={choice.choices![i]} onChange={e=>setChoice({...choice,choices:choice.choices!.map((s,j)=>j===i?e.target.value:s)})}/>
      <label className={'btn'+(choice.answer===letter?' subtle':'')}>
        <input type="radio" name="correct" checked={choice.answer===letter} onChange={()=>setChoice({...choice,answer:letter})} aria-label={letter+' を正答に指定'}/>
        {choice.answer===letter?'正答':'未選択'}
      </label>
    </div>)}
    <label className="mg-control">解説<textarea rows={1} value={choice.explanation??''} placeholder="正答の理由や計算の手順（任意）" onChange={e=>setChoice({...choice,explanation:e.target.value})}/></label>
  </div>
}

function KeywordField({words,onChange}:{words:string[];onChange:(words:string[])=>void}){
  const [input,setInput]=useState('')
  function commit(){
    if(input.trim())onChange([...new Set([...words,...input.split(/[,、，]/).map(s=>s.trim()).filter(Boolean)])])
    setInput('')
  }
  return <div className="mg-control">
    <div>重要語句<span className="mg-hint">Enter で確定。同義語は「|」で区切ります</span></div>
    <div className="mg-keywords">
      {words.map((word,i)=><button key={i} type="button" className="badge mg-blue" aria-label={word+'を削除'} onClick={()=>onChange(words.filter((_,j)=>j!==i))}>{word}　×</button>)}
      <input value={input} onChange={e=>setInput(e.target.value)} aria-label="重要語句を追加" placeholder="＋ 語句を追加" onBlur={commit} onKeyDown={e=>{
        if(!e.nativeEvent.isComposing&&e.key==='Enter'){e.preventDefault();commit()}
      }}/>
    </div>
  </div>
}

function PreviewInput({label,limit}:{label:string;limit?:number}){
  const [value,setValue]=useState('')
  return <div className="mg-preview-field">
    <textarea aria-label={label} value={value} rows={4} onChange={e=>setValue(e.target.value)} placeholder={label==='メモ'?'気付いたことを入力':'解答を入力'}/>
    {limit&&<small>{Array.from(value).length} / {limit} 字</small>}
  </div>
}

function Preview({q,zoom,onBack,onSave,onStart,onEdit,updating}:{
  q:Question;zoom:number;onBack:()=>void;onSave?:()=>void;onStart:()=>void;onEdit?:()=>void;updating?:boolean
}){
  const ref=useDialog()
  const [selected,setSelected]=useState('')
  const part=q.parts[0],four=q.mode==='choice'
  const attachment:ReactNode=q.pdf?<div className="mg-pdf"><Suspense fallback="読み込み中…"><Pdf q={q} zoom={zoom}/></Suspense></div>:q.image?<img src={q.image} alt="添付された問題の図表"/>:null
  return <dialog ref={ref} className="mg-preview" onCancel={onBack} aria-label="プレビュー">
    <div className="mg-preview-head">
      <button aria-label="戻る" onClick={onBack}><ArrowLeft size={20}/></button>
      <h2>プレビュー</h2>
      <span>{q.field}　/　{q.title}</span><span className="badge">自作問題</span>
      <button aria-label="閉じる" onClick={onBack}><X size={20}/></button>
    </div>
    <div className={'mg-preview-grid'+(four?' four':'')}>
      <section className="card">
        <h2>{four?'問 1':q.title}{four&&<span className="badge mg-gray">四択</span>}</h2>
        <div className="mg-preview-pad">
          {!four&&q.parts.length===1&&<h3>設問 1</h3>}
          {q.text&&<p className="mg-problem">{q.text}</p>}
          {attachment}
          {four?<><p>選択肢を一つ選んでください。</p>
            {part.choices!.map((s,i)=><button className={'mg-preview-option'+(selected===kana[i]?' chosen':'')} type="button" key={i} onClick={()=>setSelected(kana[i])} aria-pressed={selected===kana[i]}>
              <b>{kana[i]}</b>{s}
            </button>)}
          </>:q.parts.map((p,i)=><div key={i}>
            {q.parts.length>1&&<h3>{p.label}</h3>}
            {p.prompt&&<p>{p.prompt}</p>}
            <hr/><h3>解答例</h3><p>{p.answer}</p>
            {!!p.keywords?.length&&<><h3>重要語句</h3><div className="mg-preview-keys">{p.keywords.map((s,j)=><span key={j} className="badge mg-blue">{s}</span>)}</div></>}
          </div>)}
        </div>
      </section>
      <section className="card">
        {four?<><h2>登録内容</h2><div className="mg-preview-pad">
          <div className="mg-info mg-key"><CheckCircle size={18}/>正答　{part.answer}　{part.choices![kana.indexOf(part.answer)]}</div>
          <h3>解説</h3><p>{part.explanation||'解説なし'}</p><hr/><h3>メモ</h3><PreviewInput label="メモ"/>
        </div></>:q.parts.map((p,i)=><div key={i}>
          <h2>{p.label}{p.limit&&<span className="badge mg-gray">{p.limit} 字以内</span>}</h2>
          <div className="mg-preview-pad"><h3>自分の解答</h3>
            <PreviewInput label={p.label+'の解答'} limit={p.limit}/>
          </div>
        </div>)}
      </section>
    </div>
    <div className="mg-preview-foot">
      <button className="btn" onClick={onBack}>{onEdit?'一覧に戻る':'編集に戻る'}</button>
      <span>プレビュー中の解答とメモは保存されません。</span>
      {onEdit&&<button className="btn" onClick={onEdit}>編集</button>}
      {onSave&&<button className="btn" onClick={onSave}>{updating?'更新':'登録'}のみ</button>}
      <button className="btn primary" onClick={onStart}>{onSave?(updating?'更新して演習':'登録して演習'):'演習を開始'} →</button>
    </div>
  </dialog>
}
