import { useEffect, useRef, useState } from 'react'
import { Check, CheckCircle, FileText, HardDrive, MessageSquare, ShieldCheck, Sparkles, X } from 'lucide-react'
import type { AppProps, StudyData } from './types'
import { backupLimit, createBackup, readBackup } from './backup'
import {PdfModeButtons} from './PdfMode'
import {CodexSetup} from './CodexSetup'
import AppUpdates from './AppUpdates'
import {useTutor} from './useTutor'
import './settings.css'

const tabs = [['settings', '表示・演習'], ['ai','AI連携'], ['backup', 'バックアップ'], ['restore', 'データ復元']] as const
const options = [
  ['timer', '経過時間を表示', '演習中にヘッダーで時間を確認できます。'],
  ['keywords', '重要語句をチェック', '記述式の答え合わせで、一致した語句と要確認の語句を表示します。'],
  ['remind', 'バックアップのお知らせ', '最後の書き出しから 7 日後にお知らせします。'],
] as const

function dateTime(value: number) {
  if (!value) return 'まだありません'
  return new Date(value).toLocaleString('ja-JP', {
    year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23'
  })
}

function counts(data: StudyData) {
  const drafts = data.session && data.session.stage !== 'finished' &&
    !data.attempts.some(a => a.id === data.session?.current.id) ? [data.session.current] : []
  const records = data.attempts.concat(drafts)
  const notes = records.reduce((n, a) =>
    n + a.items.reduce((i, item) => i + Number(!!(item.memo || item.annotations.length || item.next || item.grade || item.tags.length)), 0), 0)
  return [['演習履歴・途中の解答', records.length], ['CBT演習の履歴', data.cbtHistory?.length??0],
    ['途中のCBT演習', data.cbt?1:0], ['メモ・注釈・自己採点', notes], ['自作問題・添付ファイル', data.custom.length], ['表示と演習の設定', 1]] as const
}

function Preferences({ data: {settings}, update }: AppProps) {
  function change(patch: Partial<StudyData['settings']>) {
    update({settings:{ ...settings, ...patch }})
  }
  return <section className="card ap-preferences">
    <h2>表示設定</h2>
    <div className="ap-preferences-display">
      <div role="group" aria-label="文字サイズ">
        <strong>文字サイズ</strong>
        {(['小', '標準', '大'] as const).map(size => <button
          key={size} aria-pressed={settings.size === size} onClick={() => change({size})}
          className={settings.size === size ? 'btn subtle' : 'btn'}>{size}</button>)}
      </div>
      <PdfModeButtons/>
      <div role="group" aria-label="PDFの初期倍率">
        <strong>PDF の初期倍率</strong>
        {[0, 100, 125].map(zoom => <button
          key={zoom} aria-pressed={settings.zoom === zoom} onClick={() => change({zoom})}
          className={settings.zoom === zoom ? 'btn subtle' : 'btn'}>{zoom ? zoom + ' %' : '幅に合わせる'}</button>)}
      </div>
    </div>
    <h2>演習設定</h2>
    {options.map(([key, title, message]) => <div className="ap-preferences-row" key={key}>
      <div><strong>{title}</strong><p id={'hint-' + key}>{message}</p></div>
      <button role="switch" aria-label={title} aria-describedby={'hint-' + key} aria-checked={settings[key]}
        onClick={() => change({[key]: !settings[key]})} className={settings[key] ? 'btn subtle' : 'btn'}>
        {settings[key] ? <><Check size={16}/> オン</> : 'オフ'}
      </button>
    </div>)}
  </section>
}

function Status({text, tone = 'warning'}: {text: string, tone?: 'ok'|'error'|'warning'|'info'}) {
  const Icon = tone === 'ok' ? CheckCircle : tone === 'error' ? X : MessageSquare
  return <p role={tone === 'error' ? 'alert' : 'status'} className={'ap-transfer-status '+tone}>
    <Icon size={18}/>{text}
  </p>
}

type AiModel={id:string;name:string;efforts:string[];defaultEffort:string;isDefault:boolean}
const effortNames=new Map(Object.entries({
  none:'なし（None）',minimal:'最小（Minimal）',low:'低（Low）',medium:'中（Medium）',high:'高（High）',
  xhigh:'非常に高い（xHigh）',max:'最大（Max）',ultra:'ウルトラ（Ultra）',persistent:'持続（Persistent）'
}))

function ModelSettings({settings,update}:{settings:StudyData['settings'];update:AppProps['update']}){
  const [models,setModels]=useState<AiModel[]>([])
  const [notice,setNotice]=useState('')
  const task=useTutor<{models:AiModel[]}>(true,{},result=>{
    if(!Array.isArray(result.models)||!result.models.length)throw Error()
    setModels(result.models)
  },'/api/ap-tutor/models')
  useEffect(()=>{void task.request()},[])

  const auto=models.find(m=>m.isDefault)
  const current=settings.aiModel?models.find(m=>m.id===settings.aiModel):auto
  const efforts=current?.efforts??[]
  const effort=settings.aiEffort??(efforts.includes('low')?'low':current?.defaultEffort)
  const invalidModel=models.length>0&&!current
  const invalidEffort=!!current&&!!effort&&!efforts.includes(effort)
  function changeModel(id:string){
    const next=id?models.find(m=>m.id===id):auto
    if(!next)return
    const keep=effort&&next.efforts.includes(effort)
    const aiEffort=keep?effort:next.defaultEffort
    setNotice(!keep&&effort?'このモデルでは前の推論強度を使えないため、'+(effortNames.get(aiEffort)??aiEffort)+'に変更しました。':'')
    update({settings:{...settings,aiModel:id||undefined,aiEffort}})
  }
  return <div className="ap-ai-models">
    <label>
      <strong>使用するモデル</strong>
      <select value={settings.aiModel??''} disabled={!models.length} onChange={e=>changeModel(e.target.value)}>
        <option value="" disabled={!auto}>{auto?'自動（'+auto.name+'）':models.length?'既定モデルなし':'自動'}</option>
        {!current&&settings.aiModel&&<option value={settings.aiModel} disabled>{settings.aiModel}</option>}
        {models.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
    </label>
    <label>
      <strong>推論強度</strong>
      <select value={effort??''} disabled={!current} onChange={e=>{
        setNotice('')
        update({settings:{...settings,aiEffort:e.target.value}})
      }}>
        {(!current||invalidEffort)&&<option value={effort??''} disabled>{effort?effortNames.get(effort)??effort:'選択してください'}</option>}
        {efforts.map(level=><option key={level} value={level}>{effortNames.get(level)??level}</option>)}
      </select>
    </label>
    {task.error?<div className="ap-ai-retry">
      <Status tone="error" text={task.error}/>
      <button className="text-link" onClick={task.request}>モデル一覧を再取得</button>
    </div>:!models.length?<p role="status">このPCのCodexからモデル一覧を取得しています…</p>:
      invalidModel||invalidEffort?<Status text="現在の設定は利用できません。モデルと推論強度を選び直してください。"/>:
      notice?<Status tone="info" text={notice}/>:<p>午前と午後で共通の設定です。推論強度を上げると、回答に時間がかかり、利用枠の消費が増える場合があります。</p>}
  </div>
}

function ConnectionCheck(){
  const [ready,setReady]=useState(false)
  const task=useTutor<{ready:boolean}>(true,{},result=>{
    if(result.ready!==true)throw Error()
    setReady(true)
  },'/api/ap-tutor/status')
  return <div className="ap-ai-connection">
    <div>
      <strong>ChatGPT の接続状態</strong>
      <p>問題や答案を送らずに、ChatGPT の利用枠を確認できます。</p>
    </div>
    <button className="btn" disabled={task.busy} onClick={()=>{setReady(false);void task.request()}}>
      {task.busy?'確認中…':'接続を確認'}
    </button>
    {ready&&<Status tone="ok" text="ChatGPT にログイン済みです。プラン内の利用枠を確認できました。"/>}
    {task.error&&<Status tone="error" text={task.error}/>}
  </div>
}

function AiSettings({data:{settings},update}:AppProps){
  const enabled=settings.aiEnabled!==false
  return <div className="ap-transfer-grid">
    <section className="card ap-transfer-main ap-ai">
      <h2><Sparkles size={20}/>AI連携</h2>
      <div className="ap-transfer-body">
        <div className="ap-ai-control">
          <div>
            <strong>AI採点・添削とAI解説</strong>
            <p id="ai-setting-hint">{enabled?'午前の解説作成と午後の採点・添削を、必要なときに実行できます。':'AIへの送信を停止しています。自己採点と、保存済みの解説・添削の閲覧は引き続きできます。'}</p>
          </div>
          <button type="button" role="switch" aria-label="AI連携" aria-checked={enabled} aria-describedby="ai-setting-hint"
            onClick={()=>update({settings:{...settings,aiEnabled:!enabled}})}>
            {enabled?'オン':'オフ'}<span aria-hidden="true"/>
          </button>
        </div>
        {enabled?<CodexSetup><ModelSettings settings={settings} update={update}/><ConnectionCheck/></CodexSetup>:
          <p>Codex CLI のログイン状態は変わりません。</p>}
      </div>
    </section>
    <aside className="card ap-transfer-aside ap-ai-info">
      <h2><ShieldCheck size={21}/>送信内容と利用枠</h2>
      <p>AI機能の実行時に、対象の問題画像と解答例、記述式では今回の答案をOpenAIに送ります。メモや学習履歴は送りません。</p>
      <p>ChatGPT のプランに含まれるCodexの利用枠を使います。APIキーは不要です。プラン内で利用できることを確認できない場合は実行しません。</p>
    </aside>
  </div>
}

function Backup({ data, update, go }: AppProps) {
  const [download, setDownload] = useState('')
  const [error, setError] = useState('')
  const days = Math.floor((Date.now() - data.lastBackup) / 86400000)
  function exportFile() {
    setError('')
    const now = Date.now()
    const name = 'ap-note-' + dateTime(now).replace(/\D/g, '').slice(0,8) + '.zip'
    try {
      const zip = createBackup({...data, lastBackup: now})
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([zip], {type:'application/zip'}))
      link.download = name
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(link.href), 30_000)
      setDownload(name)
      update({lastBackup:now})
    } catch (err) {
      setError(err instanceof Error ? err.message : '書き出しに失敗しました。')
    }
  }
  const backupMessage = !data.lastBackup ? 'まだバックアップがありません。'
    : days > 0 ? '最後のバックアップから ' + days + ' 日経過しました。' : '本日バックアップを作成しました。'
  return <section className="card ap-transfer-main">
    <h2>学習データのバックアップ</h2>
    <div className="ap-transfer-body">
      <p>学習データはお使いのアプリやブラウザごとに保存されます。別の環境に移すときは、ZIP ファイルを保存してください。</p>
      <ul className="ap-transfer-items">
        {counts(data).map(([label, count]) => <li key={label}>
          <CheckCircle size={18}/>{label}<span>{count.toLocaleString()} 件</span>
        </li>)}
      </ul>
      {error ? <Status text={error} tone="error"/> : download ? <Status text={'書き出し完了　'+download} tone="ok"/>
        : <Status text={backupMessage} tone={data.settings.remind && days >= 7 ? 'warning':'info'}/>}
      <div className="ap-transfer-actions">
        <button className="btn primary" onClick={exportFile}>バックアップをダウンロード</button>
        <button className="ap-transfer-link" onClick={() => go('restore')}>保存したファイルを復元する →</button>
      </div>
    </div>
  </section>
}

function Restore({questions, restore, go}: AppProps) {
  const input = useRef<HTMLInputElement>(null)
  const [name, setName] = useState('')
  const [preview, setPreview] = useState<StudyData>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  async function loadFile(file?: File) {
    if (!file) return
    setName(file.name)
    setPreview(undefined)
    setError('')
    setBusy(true)
    try {
      if (file.size > backupLimit) throw new Error()
      const result = readBackup(new Uint8Array(await file.arrayBuffer()), questions)
      setPreview(result)
    } catch {
      setError('バックアップを読み込めませんでした。このアプリで作成した ZIP ファイルを選択してください。')
    } finally {
      setBusy(false)
    }
  }

  async function apply() {
    if (busy || !preview) return
    setBusy(true)
    setError('')
    try {
      await restore(preview)
      setDone(true)
    } catch {
      setError('復元できませんでした。このPCの空き容量と保存設定を確認してください。')
    } finally {
      setBusy(false)
    }
  }

  return <section className="card ap-transfer-main">
    <h2>ファイルから復元</h2>
    <div className="ap-transfer-body">
      <p>このアプリで作成したバックアップファイル（.zip）を選択してください。</p>
      <div className="ap-transfer-file">
        <FileText size={22}/><strong>{name || 'ファイルが選択されていません'}</strong>
        <input ref={input} type="file" hidden accept=".zip,application/zip" aria-label="バックアップファイル"
          onChange={e => { void loadFile(e.currentTarget.files?.[0]); e.currentTarget.value = '' }}/>
        {!done && <button className="btn" disabled={busy} onClick={() => input.current?.click()}>ファイルを選択</button>}
      </div>
      {preview && <>
        <h3>復元するデータ</h3>
        <dl className="ap-restore-summary">
          <dt>作成日時</dt><dd>{dateTime(preview.lastBackup)}</dd>
          {counts(preview).map(([label,count]) => <div key={label}>
            <dt>{label}</dt><dd>{count.toLocaleString()} 件</dd>
          </div>)}
        </dl>
      </>}
      {busy && <Status text={preview ? '復元しています…':'ファイルを確認しています…'} tone="info"/>}
      {error && <><Status text={error} tone="error"/><p>このPCのデータは変更されていません。</p></>}
      {done && <Status text="復元が完了しました。学習を再開できます。" tone="ok"/>}
      {preview && !done && !busy && <Status text="復元すると、このPCの学習データがファイルの内容で上書きされます。"/>}
      <div className="ap-transfer-actions">
        {done ? <button className="btn primary" onClick={() => go('home')}>ホームへ</button> :
          <>{preview && <button className="btn primary" disabled={busy} onClick={apply}>この内容で復元する</button>}
            <button className="btn" disabled={busy} onClick={() => go('backup')}>キャンセル</button></>}
      </div>
    </div>
  </section>
}

export default function Settings(props: AppProps) {
  const {route, go, data} = props
  const isRestore = route === 'restore'
  return <div className="ap-settings">
    <div className="page-title"><h1>設定</h1></div>
    <div className="tabs" aria-label="設定メニュー">
      {tabs.map(([id, title]) => <button key={id} className={route === id ? 'active' : ''}
        aria-current={route === id ? 'page':undefined} onClick={() => go(id)}>{title}</button>)}
    </div>
    {route === 'settings' ? <><Preferences {...props}/><AppUpdates/></> : route==='ai'?<AiSettings {...props}/>:
      <div className="ap-transfer-grid">
        {isRestore ? <Restore {...props}/> : <Backup {...props}/>}
        <aside className="card ap-transfer-aside">
          <h2><HardDrive size={23}/>このPCに保存</h2>
          <p>学習データはアプリやブラウザごとに保存されます。データを削除する前にバックアップしてください。</p>
          <div>前回のバックアップ</div>
          <strong>{dateTime(data.lastBackup)}</strong>
          <button className="ap-transfer-link" onClick={() => go(isRestore ? 'backup' : 'restore')}>
            {isRestore ? 'バックアップを作成' : 'データを復元する'} →
          </button>
        </aside>
      </div>}
  </div>
}
