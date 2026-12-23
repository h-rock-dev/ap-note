export const mistakeTags = ['知識不足', '問題文の読み違い', '記述不足', '用語の誤用', '計算ミス', '時間不足']

// Count visible Japanese characters, including composed marks, but not line breaks.
const letters = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('ja', {granularity:'grapheme'}) : null
export function charCount(value: string): number {
  const s = value.replace(/[\r\n]/g, '')
  return letters ? Array.from(letters.segment(s)).length : Array.from(s).length
}

export function truncate(value:string, limit:number){
  if(value.length<=limit)return value
  const units=letters?letters.segment(value):value
  let count=0,offset=0
  for(const unit of units){
    const text=typeof unit==='string'?unit:unit.segment
    if(!/^[\r\n]+$/.test(text)&&++count>limit)return value.slice(0,offset)
    offset+=text.length
  }
  return value
}

const normalize = (value:string) => value.normalize('NFKC').toLowerCase().replace(/\s+/g, '')

// Keywords are cues for self-assessment. Never use these results to decide a grade.
export function checkKeywords(answer:string, keywords:string[]) {
  const normalized = normalize(answer)
  const tokens = answer.normalize('NFKC').toLowerCase()
  return keywords.flatMap(group => {
    const aliases = group.split(/[|｜]/).map(w=>w.trim()).filter(Boolean)
    if (!aliases.length) return []
    const found = aliases.some(alias => {
      const word = normalize(alias)
      if (!word) return false
      // Avoid treating a different number/port/IP as a match.
      if (/^[\d.]+(?:\/\d+)?$/.test(word)) return new RegExp('(?<![0-9.])' + word.replaceAll('.', '\\.') + '(?![0-9.])').test(tokens)
      // Do not report HTTP when an answer names HTTPS, or B when it names DB.
      if (/^[a-z0-9][a-z0-9._/-]*$/.test(word)) {
        const exact = new RegExp('(?<![a-z0-9])' + word.replaceAll('.', '\\.') + '(?![a-z0-9])')
        return exact.test(tokens) || exact.test(normalized)
      }
      return normalized.includes(word)
    })
    return [{ keyword:aliases[0], aliases, found }]
  })
}

// Retain compounds such as 「一般業務端末」 together. The learner can replace
// inferred groups and add acceptable wording (one line per group, aliases via |).
export function defaultKeywords(model:string):string[] {
  const phrases = model.normalize('NFKC').match(/[一-龯々ァ-ヺーA-Za-z0-9][一-龯々ァ-ヺーA-Za-z0-9]*(?:[.\-_/][A-Za-z0-9]+)*/g) || []
  const omit = /^(?:等|今回|場合|上記|対象|必要|自体|可能|以上|以下|不正|解答例?|同様|状態|理由|具体的|実施|方法|目的|又|又は|各|及|以外|利用|使用|防|行|点|問題|結果|別解|内容|可能性)$/
  const terms = phrases.filter(w => !omit.test(w) && (w.length >= 2 || /^[a-z0-9]$/i.test(w)))
  if (!terms.length && model.trim() && model.length < 14) return [model.trim()]
  return Array.from(new Set(terms)).slice(0, 10)
}
