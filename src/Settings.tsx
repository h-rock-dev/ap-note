import { useRef, useState } from 'react'
import { Check, CheckCircle, FileText, HardDrive, MessageSquare, X } from 'lucide-react'
import type { AppProps, StudyData } from './types'
import { backupLimit, createBackup, readBackup } from './backup'
import {PdfModeButtons} from './PdfMode'
import './settings.css'

const tabs = [['settings', '表示・演習'], ['backup', 'バックアップ'], ['restore', 'データ復元']] as const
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
  return [['演習履歴・途中の解答', records.length], ['メモ・注釈・自己採点', notes], ['自作問題・添付ファイル', data.custom.length], ['表示と演習の設定', 1]] as const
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
      <p>学習データはこのブラウザに保存されています。別のブラウザやPCに移すときは、ZIP ファイルを保存してください。</p>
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
      setError('復元できませんでした。このブラウザの空き容量と保存設定を確認してください。')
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
    {route === 'settings' ? <Preferences {...props}/> :
      <div className="ap-transfer-grid">
        {isRestore ? <Restore {...props}/> : <Backup {...props}/>}
        <aside className="card ap-transfer-aside">
          <h2><HardDrive size={23}/>このPCに保存</h2>
          <p>学習データは、このブラウザに保存されます。ブラウザのデータを削除する前にバックアップしてください。</p>
          <div>前回のバックアップ</div>
          <strong>{dateTime(data.lastBackup)}</strong>
          <button className="ap-transfer-link" onClick={() => go(isRestore ? 'backup' : 'restore')}>
            {isRestore ? 'バックアップを作成' : 'データを復元する'} →
          </button>
        </aside>
      </div>}
  </div>
}
