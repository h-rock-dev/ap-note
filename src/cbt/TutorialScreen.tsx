import {useState} from 'react'
import type {AppProps} from '../types'
import {createRun,rules,type CbtRun} from './model'
import {tutorialMinutes,tutorialQuestions} from './tutorial'
import InputMethod from './InputMethod'
import {CbtExamView} from './Exam'
import './tutorial.css'

// A tutorial never receives the study store or its update function.
export default function TutorialScreen({arg,go}:Pick<AppProps,'arg'|'go'>){
  const mode=arg.split('/')[0]==='written'?'written':'choice'
  const [questions]=useState(()=>tutorialQuestions(mode))
  const [byId]=useState(()=>new Map(questions.map(q=>[q.id,q])))
  const [run,update]=useState<CbtRun>()
  const [kana,select]=useState(false)
  const [invert,reverse]=useState(false)
  const [completed,finish]=useState<'manual'|'timeout'>()
  const minutes=tutorialMinutes(mode)
  function start(){
    update({...createRun(questions,'tutorial',minutes),kana})
    finish(undefined)
  }
  if(run)return <CbtExamView run={run} byId={byId} onChange={update} initialInvert={invert}
    onFinish={(final,timeout,inverted)=>{
      select(!!final.kana)
      reverse(inverted)
      update(undefined)
      finish(timeout?'timeout':'manual')
    }}/>
  return <main className={'cb-exam cb-tour'+(invert?' cb-inverse':'')}>
    <header><div className="cb-brand">AP<small>演習ノート</small></div>
      <h1>応用情報技術者試験　{rules[mode].label}</h1>
      <button className="cb-invert" role="switch" aria-checked={invert} onClick={()=>reverse(!invert)}>白黒反転<span/></button>
    </header>
    <section>
      {completed?<><h2>チュートリアル終了</h2>
        <p role="status">{completed==='timeout'?'制限時間になったため終了しました。':'操作の確認が終了しました。'}入力した内容は保存されません。</p>
        <p>本番模試は「CBT演習」に戻り、実施期を確認してから開始してください。</p>
      </>:<>
        <p>受験者向けチュートリアルで、問題の移動や解答方法を確認できます。操作を終えたら画面右上の「確認終了」を押してください。</p>
        <p>この練習では模試の時間は減りません。解答、メモ、マーカーは保存されません。</p>
        <p className="cb-warning">実際の会場では、操作確認中でも本試験の開始時刻になると試験時間が進みます。</p>
      </>}
      <InputMethod kana={kana} select={select}/>
      <h2>試験一覧</h2>
      <div className="cb-tour-row"><span>受験者向け チュートリアル　{minutes}分（{questions.length}ページ）</span>
        <button className="cb-btn" onClick={start}>{completed?'もう一度受験する':'受験する'}</button>
      </div>
      <button className="cb-btn cb-gray" onClick={()=>go('cbt',arg)}>CBT演習に戻る</button>
    </section>
  </main>
}
