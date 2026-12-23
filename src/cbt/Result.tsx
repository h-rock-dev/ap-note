import type {AppProps} from '../types'
import {clock,kindName,type CbtResult} from './model'
import {displayScore,title} from './analysis'
import Marking from './Marking'

export default function Result({app,result:r}:{app:AppProps;result:CbtResult}){
  return <div className="cb-lobby">
    <div className="page-title"><h1>CBT演習結果</h1>
      <button className="btn" onClick={()=>app.go('cbt','history')}>結果・履歴へ</button></div>
    <div className="resume"><section>
      <span>{title(r,app.byId)}　{kindName[r.kind]}</span>
      <h2>{displayScore(r)}</h2>
      <span>{r.timeout?'時間切れで終了':'試験終了'}　使用時間 {clock(r.elapsedMs)}</span>
    </section>{r.graded&&<button className="btn" onClick={()=>app.go('review')}>復習一覧へ</button>}</div>
    {r.mode==='written'?<Marking app={app} result={r}/>:<div className="card study-log"><div className="scroll-table"><table>
      <thead><tr><th>問題</th><th>解答</th><th>正答</th><th>時間</th></tr></thead>
      <tbody>{r.sheets.map((s,i)=><tr key={s.qid}>
        <td>問{i+1}　{app.byId.get(s.qid)!.field}</td><td>{s.answers[0].value||'未解答'}</td>
        <td>{app.byId.get(s.qid)!.parts[0].answer}</td><td>{clock(s.spentMs)}</td>
      </tr>)}</tbody>
    </table></div></div>}
  </div>
}
