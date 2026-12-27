import { strToU8, unzipSync, zipSync, type Zippable, type Unzipped } from 'fflate'
import type { Attempt, Question, StudyData } from './types'
import {validateCbt} from './cbt/validate.ts'
import {validatePractice} from './practice-state.ts'

// The archive contains study.json, checksums.json, and the original binary uploads.
// Public IPA booklets are shared across installations and referenced by question ID.
const MiB = 1024 * 1024
export const backupLimit = 256 * MiB
const jsonLimit = 32 * MiB
const media = {pdf:'application/pdf', png:'image/png', jpg:'image/jpeg', gif:'image/gif', webp:'image/webp'} as const
const fileName = /^attachments\/(\d+)\.(pdf|png|jpg|webp|gif)$/
const maxEntries = 10000

function requireValid(condition: unknown): asserts condition {
  if (!condition) throw new Error('バックアップの形式が正しくありません。')
}

// fflate's unzipSync doesn't verify ZIP CRCs. Also check for accidental changes
// to structurally valid content before offering to replace the local database.
const crcTable = Uint32Array.from({length:256}, (_, i) => {
  for (let b=0; b<8; b++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0)
  return i
})
function checksum(bytes: Uint8Array) {
  let crc = -1
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]
  return (crc ^ -1) >>> 0
}

function fromBase64(value: string) {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i=0; i<binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}
function toBase64(bytes: Uint8Array) {
  const chunks: string[] = []
  // Chunk length must be a multiple of three so only the final chunk is padded.
  for (let i=0; i<bytes.length; i+=24576)
    chunks.push(btoa(String.fromCharCode(...bytes.subarray(i,i+24576))))
  return chunks.join('')
}

export function createBackup(data: StudyData) {
  const files: Zippable = {}
  const sums: Record<string,number> = {}
  let bytesTotal = 0
  let count = 0
  function add(name: string, bytes: Uint8Array, compress = false) {
    bytesTotal += bytes.length
    if (++count > maxEntries || bytesTotal > backupLimit || (compress && bytes.length > jsonLimit))
      throw new Error('バックアップの上限を超えています（合計 256 MB、学習記録 32 MB）。')
    sums[name] = checksum(bytes)
    files[name] = [bytes, {level:compress ? 6 : 0}]
  }
  function store(q: Question): Question {
    const src = q.pdf || q.image
    if (!src) return q
    const comma = src.indexOf(',')
    const ext = Object.entries(media).find(([,mime]) => src.slice(0,comma) === 'data:'+mime+';base64')?.[0]
    requireValid(ext)
    const name = 'attachments/' + count + '.' + ext
    add(name, fromBase64(src.slice(comma+1)))
    return {...q, [q.pdf ? 'pdf':'image']:name}
  }
  const json = {...data, custom:data.custom.map(store), deleted:data.deleted.map(store)}
  add('study.json', strToU8(JSON.stringify(json)), true)
  add('checksums.json', strToU8(JSON.stringify(sums)), true)
  const bytes = zipSync(files)
  if (bytes.length > backupLimit) throw new Error('バックアップが 256 MB を超えています。')
  return bytes
}

export function downloadBackup(data:StudyData) {
  const date=new Date(data.lastBackup).toLocaleDateString('ja-JP',{year:'numeric',month:'2-digit',day:'2-digit'})
  const name='ap-note-'+date.replace(/\D/g,'')+'.zip'
  const zip=createBackup(data)
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([zip],{type:'application/zip'}))
  link.download=name
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
  return name
}

function extract(bytes: Uint8Array) {
  requireValid(bytes.length <= backupLimit)
  const names = new Set<string>()
  let total = 0
  const files = unzipSync(bytes, {
    filter({name,originalSize,size,compression}) {
      const meta = name === 'study.json' || name === 'checksums.json'
      requireValid(meta || fileName.test(name))
      requireValid(!names.has(name) && names.size < maxEntries)
      names.add(name)
      total += originalSize
      requireValid(originalSize > 0 && total <= backupLimit)
      requireValid(compression === 0 ? size === originalSize : compression === 8 && meta)
      requireValid(!meta || originalSize <= jsonLimit)
      return true
    }
  })
  requireValid(files['study.json'] && files['checksums.json'])
  const decoder = new TextDecoder('utf-8', {fatal:true})
  const sums = JSON.parse(decoder.decode(files['checksums.json']))
  requireValid(isRecord(sums) && Object.keys(sums).length === names.size - 1)
  delete files['checksums.json']
  for (const [name, data] of Object.entries(files)) requireValid(sums[name] === checksum(data))
  const study: unknown = JSON.parse(decoder.decode(files['study.json']))
  delete files['study.json']
  return {study, files}
}

const isRecord = (obj: unknown): obj is Record<string,unknown> =>
  typeof obj === 'object' && obj !== null && !Array.isArray(obj) && Object.getPrototypeOf(obj) === Object.prototype
const integer = (value: number) => Number.isSafeInteger(value) && value >= 0
const text = (value: unknown): value is string => typeof value === 'string'
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(text)

function unpackQuestion(q: Question, files: Unzipped) {
  requireValid(q && q.custom === true && text(q.id) && q.id.startsWith('custom-'))
  requireValid(!q.id.includes(':') && (q.mode === 'choice' || q.mode === 'written'))
  requireValid(text(q.title) && text(q.field) && (q.text === undefined || text(q.text)))
  // Custom questions cannot supply outgoing links, fetch paths or IPA metadata.
  requireValid(Object.keys(q).every(k => ['id','custom','mode','title','text','field','image','pdf','parts'].includes(k)))
  requireValid(Array.isArray(q.parts) && q.parts.length > 0)
  for (const part of q.parts) {
    requireValid(text(part.label) && text(part.answer))
    requireValid(part.prompt === undefined || text(part.prompt))
    requireValid(part.explanation === undefined || text(part.explanation))
    requireValid(part.limit === undefined || integer(part.limit))
    requireValid(part.keywords === undefined || strings(part.keywords))
    if (q.mode === 'choice') {
      requireValid(q.parts.length === 1 && strings(part.choices) && part.choices.length === 4)
      requireValid(/^[アイウエ]$/.test(part.answer))
    }
  }
  requireValid(q.pdf === undefined || q.image === undefined)
  for (const key of ['pdf','image'] as const) {
    const name = q[key]
    if (name === undefined) continue
    requireValid(text(name) && fileName.test(name) && files[name])
    const ext = name.split('.')[1] as keyof typeof media
    requireValid((ext === 'pdf') === (key === 'pdf'))
    q[key] = 'data:' + media[ext] + ';base64,' + toBase64(files[name])
    delete files[name]
  }
}

function validateAttempt(a: Attempt, q: Question | undefined) {
  requireValid(q && text(a.id) && a.id && integer(a.time) && integer(a.seconds))
  requireValid(Array.isArray(a.items) && a.items.length && a.items.length <= q.parts.length)
  const indexes = new Set<number>()
  for (const i of a.items) {
    requireValid(integer(i.index) && i.index < q.parts.length && !indexes.has(i.index))
    indexes.add(i.index)
    requireValid(text(i.value) && text(i.memo) && text(i.next) && strings(i.tags))
    requireValid(i.grade === undefined || ['ok','part','no'].includes(i.grade))
    if(i.assessment!==undefined){
      const v=i.assessment
      requireValid(q.mode==='written' && isRecord(v) && ['ok','part','no'].includes(v.grade))
      requireValid([v.reason,v.correction,v.tip].every(s=>text(s)&&s.length<=4000))
    }
    requireValid(Array.isArray(i.annotations))
    for (const note of i.annotations) {
      requireValid(text(note.text) && (note.side === 'answer' || note.side === 'model'))
      const source = note.side === 'answer' ? i.value : q.parts[i.index].answer
      requireValid(integer(note.start) && integer(note.end) && note.start < note.end && note.end <= source.length)
    }
  }
}

/** Validate every reference before the restore confirmation can be shown. */
export function readBackup(bytes: Uint8Array, questions: Question[]): StudyData {
  const {study,files} = extract(bytes)
  requireValid(isRecord(study) && study.version === 1)
  const d = study as unknown as StudyData
  requireValid(integer(d.lastBackup) && d.lastBackup <= 8640000000000000)
  requireValid(Array.isArray(d.custom) && Array.isArray(d.deleted) && Array.isArray(d.attempts))
  const bank = new Map(questions.filter(q => !q.custom).map(q => [q.id,q]))
  for (const q of [...d.custom, ...d.deleted]) {
    unpackQuestion(q, files)
    requireValid(!bank.has(q.id))
    bank.set(q.id, q)
  }
  requireValid(!Object.keys(files).length)
  const s = d.settings
  requireValid(s && ['小','標準','大'].includes(s.size) && [0,100,125].includes(s.zoom))
  requireValid([s.timer,s.keywords,s.remind].every(x => typeof x === 'boolean'))
  requireValid(s.pdfContinuous===undefined||typeof s.pdfContinuous==='boolean')
  requireValid(s.aiEnabled===undefined||typeof s.aiEnabled==='boolean')
  requireValid(s.aiModel===undefined||(typeof s.aiModel==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(s.aiModel)))
  requireValid(s.aiEffort===undefined||(typeof s.aiEffort==='string'&&/^[a-z][a-z0-9_-]{0,31}$/.test(s.aiEffort)))
  requireValid(strings(d.favorites) && d.favorites.every(id => bank.has(id)))
  function knownPart(key: string) {
    const cut = key.lastIndexOf(':')
    const q = bank.get(key.slice(0,cut))
    return cut > 0 && q && /^\d+$/.test(key.slice(cut+1)) && Number(key.slice(cut+1)) < q.parts.length
  }
  requireValid(strings(d.review) && d.review.every(knownPart))
  requireValid(isRecord(d.keywords))
  for (const [key,words] of Object.entries(d.keywords)) requireValid(knownPart(key) && strings(words))
  if(d.explanations!==undefined){
    requireValid(isRecord(d.explanations))
    for(const [qid,x] of Object.entries(d.explanations)){
      requireValid(bank.get(qid)?.mode==='choice' && isRecord(x))
      requireValid([x.reason,x.options,x.tip].every(s=>text(s)&&s.length<=4000))
    }
  }
  const ids = new Set<string>()
  for (const a of d.attempts) {
    validateAttempt(a, bank.get(a.qid))
    requireValid(!ids.has(a.id))
    ids.add(a.id)
  }
  const session = d.session
  if (session !== undefined) {
    requireValid(session && Array.isArray(session.tasks) && integer(session.position) && session.position < session.tasks.length)
    requireValid(['answer','check','finished'].includes(session.stage) && typeof session.review === 'boolean')
    requireValid(strings(session.completed) && session.completed.every(id => ids.has(id)))
    for (const task of session.tasks) {
      const q = bank.get(task.qid)
      requireValid(q)
      if (task.indexes !== undefined) requireValid(Array.isArray(task.indexes) && task.indexes.length > 0 &&
        task.indexes.every((i: number) => integer(i) && i < q.parts.length))
    }
    const current = session.current
    requireValid(current && current.qid === session.tasks[session.position].qid)
    validateAttempt(current, bank.get(current.qid))
    requireValid(integer(session.activePart) && session.activePart < current.items.length)
    validatePractice(session,bank)
  }
  validateCbt(d,bank)
  return d
}
