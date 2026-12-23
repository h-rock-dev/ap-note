import {useState} from 'react'
import type {Question} from '../types'
import {required,selectable,type CbtRun} from './model'
import Modal from './Modal'
import './guide.css'

export default function Guide({run,bank,close}:{
  run:CbtRun;bank:Map<string,Question>;close:()=>void
}){
  const [index,show]=useState(0)
  const [zoom,scale]=useState(100)
  const tutorial=run.kind==='tutorial',written=run.mode==='written'
  const tabs=['注意事項',...(written?['問題選択','問題（別画面）','マーカー及び解答欄']:['解答欄']), '参考資料']
  const name=tabs[index]
  return <Modal title={tutorial?'参考資料':'注意事項'} className="cb-dialog cb-reference" close={close}>
    <nav aria-label="資料の切り替え">
      {tabs.map((tab,i)=><button key={tab} aria-pressed={index===i} onClick={()=>show(i)}>{tab}</button>)}
    </nav>
    <div className="cb-tools"><label>拡大・縮小<input type="range" min={50} max={200} step={5}
      value={zoom} onChange={e=>scale(e.target.valueAsNumber)}/></label><span>{zoom} %</span></div>
    <section key={name} style={{fontSize:zoom+'%'}}>
      {name==='注意事項'&&<>
        {tutorial?<p>操作を試すための練習です。入力した内容は成績に残りません。「確認終了」で終了できます。</p>:<>
          <p>制限時間は{run.limitMs/60000}分です。{run.kind==='mock'?'一時停止はできません。アプリを閉じている間も時間は進みます。':'「一時停止」で中断できます。'}</p>
          {selectable(run)&&<p>問1は必須です。問2～11から4問を選び、「問題選択」の「選択」で確定します。未選択の問題は解答しても採点されません。</p>}
          <p>「試験終了」で終了するか、残り時間が0になると解答を変更できません。終了後はメモやマーカーも消えます。</p>
          <p>演習には過去の問題冊子を使います。解答用紙への記入や問題番号を丸で囲む指示は、画面での入力と選択に読み替えてください。</p>
        </>}
        <p>「後で見直す」で印を付け、「解答状況」の一覧から移動できます。境目をドラッグすると左右の幅が変わります。</p>
        <p>「電卓」で電卓を開閉できます。電卓やメモは上の帯をドラッグして移動できます。</p>
      </>}
      {name==='問題選択'&&<>
        {tutorial&&<p>3ページ目で「問題選択」を押すと、3問中2問を選ぶ操作を試せます。</p>}
        <p>本番模試では、採点する問題を「問題選択」から指定します。問1はあらかじめ選ばれています。ほかの4問は試験中に何度でも変更できます。</p>
        <p>チェックを付けて「選択」を押すと確定します。未選択の問題に入力しても、自動的には選択されません。</p>
        <p>残り時間が0になった場合は不足の警告が出ず、最後に確定した問題だけが対象になります。</p>
        {run.kind==='practice'&&<p>今回の練習では{required(run)}問すべてが採点対象です。</p>}
      </>}
      {name==='問題（別画面）'&&<>
        <p>同じ大問をもう一つ表示します。表や図を見ながら別の箇所を読むときに使います。</p>
        <p>「大」「標準」で大きさを変えられます。スクロール位置とマーカーはそれぞれの画面に残ります。</p>
      </>}
      {name==='マーカー及び解答欄'&&<>
        <p>赤・青・黄を選び、問題文の上をドラッグして線を引きます。消しゴムは触れた線を、「クリア」はこの画面の大問の線を消します。矢印で通常の操作に戻ります。</p>
        <p>選択ボタンはもう一度押すと解除できます。複数選択は当てはまるものをすべてチェックしてください。プルダウンでは一覧から一つ選びます。</p>
        <p>記述欄は指定の文字種や字数に合わせて入力します。改行は字数に含めません。図で答える欄は要素や矢印を文字で記入してください。</p>
        <p>設問ごとのチェックで見直す印を付けます。「後で見直す」は大問の全欄をまとめて切り替えます。</p>
      </>}
      {name==='解答欄'&&<p>問題を読み、右側の解答欄から選びます。同じ選択肢をもう一度押すと未解答に戻ります。答えを変えるときは別の選択肢を押してください。</p>}
      {name==='参考資料'&&<>
        <p>メモの「検索」で一致位置を探せます。選択した文字に色を付けたり、白で色を消したりできます。</p>
        <p>「カット」「コピー」「ペースト」は、これらのボタンのある欄どうしで使えます。キー操作や問題文からのコピーはできません。</p>
        <p>日本語変換は端末の入力機能を使います。「かな」を選ぶと、英数入力中の物理キーでJIS配列のひらがなを入力できます。「ローマ字」で元に戻ります。</p>
        {!tutorial&&written&&<ol>{run.sheets.map((s,i)=>{
          const q=bank.get(s.qid)!
          return <li key={s.qid}>問{i+1}　{q.field}　{q.title}</li>
        })}</ol>}
      </>}
    </section>
    <footer><button className="cb-btn" onClick={close}>閉じる</button></footer>
  </Modal>
}
