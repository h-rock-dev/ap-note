export type ExplanationLink = { label: string; url: string }

const periodSlug: Record<string, string> = {
  a: 'aki',
  h: 'haru',
  o: 'aki',
  tokubetsu: 'toku',
}

/** Link an IPA morning-question ID to its publicly available explanation pages. */
export function explanationLinks(id: string): ExplanationLink[] {
  const match = /^(\d{4}[rh]\d{2})(a|h|o|tokubetsu)-am-([1-9]|[1-7]\d|80)$/.exec(id)
  if (!match) return []

  const [, term, period, rawNumber] = match
  const year=Number(term.slice(0,4))
  const era=term[4]
  const validEra=Number(term.slice(5))===year-(era==='h'?1988:2018)
  const validPeriod=year===2011?period==='tokubetsu'||period==='a':
    year===2020?period==='o':period==='h'||period==='a'
  if(year<2009||year>2025||!validEra||!validPeriod||
      (era==='h')!==(year<2019||year===2019&&period==='h'))return []
  const number = Number(rawNumber)
  const periodPart = periodSlug[period]
  if (!periodPart || number < 1 || number > 80) return []

  const eraYear = term.slice(-2)
  const url = `https://www.ap-siken.com/s/kakomon/${eraYear}_${periodPart}/q${number}.html`
  const seriesUrl = `https://pasuteku.com/sets/${term}${period}-ap-am#q${number}`
  return [
    { label: '解説（応用情報技術者試験.com）', url },
    { label: '解説（ぱすてく）', url: seriesUrl },
  ]
}
