# 問題カタログと公開回の追加

[ドキュメント一覧](../README.md) / 実装済み / v1.2.0

## 要約

問題と解答例の原本にはIPAが公開したPDFを使います。アプリに同梱したカタログと利用者のPCに追加したカタログを問題IDで照合し、過去の回答が同じ設問を指し続けるようにしています。

## 収録元と件数

| データ | 現在の収録 | 元・生成処理 |
| --- | ---: | --- |
| 午前四択 | 33回、2,640問（1回80問） | IPA問題冊子・解答例。[`scripts/morning.py`](../../scripts/morning.py) がページ切り出し・正答索引を生成 |
| 午後記述式 | 33回、372大問、3,249解答欄 | IPA問題冊子・解答例・採点講評。ページ・設問・解答例を [`scripts/ipa_written.py`](../../scripts/ipa_written.py) が抽出 |
| 原本マニフェスト | 165 PDF | [`public/ipa/sources.json`](../../public/ipa/sources.json) がIPAのHTTPS URLを名前ごとに対応付け、`public/ipa/audit.json` がサイズ・SHA-256・ページ等を照合 |

収録範囲は平成21年度春期から令和7年度秋期です。IPAが公開しないCBT問題は含まれません。カウントは [`tests/catalog.test.mjs`](../../tests/catalog.test.mjs) の現行索引検査に基づきます。細分野分類や転記は学習用の整理で、公式分類・公式採点ではありません。

## レコードとID

| 項目 | 意味 |
| --- | --- |
| `id` | 回・形式・問番号。令和7年秋期の問1は `2025r07a-am-1`（午前）、`2025r07a-pm-1`（午後） |
| `mode`, `year`, `term`, `number`, `title`, `field` | 演習形式、年度、期、番号、表示名、学習用分野 |
| `pdf`, `page`, `endPage`, `crop` | 設問画像のローカルPDF参照・ページ範囲。午前は問ごとの切り出し座標を持つ |
| `answerPdf`, `answerPage`, `commentPdf` | IPA解答例PDFと午後採点講評PDFの参照 |
| `source` | IPAの問題冊子の出典URL |
| `parts[]` | 採点単位の`label`、`answer`、必要に応じて`limit`や`explanation` |

期コードは西暦と元号年度、回（`h` 春期、`a` 秋期、`o` 10月、`tokubetsu` 特別試験）を含みます。IDは答案・復習・ノートの参照キーです。既存問題の番号や `parts` の順を変えるときは[後方互換性](../compatibility.md)と[保存データの構造](data.md)を確認してください。

## PDFの取得・キャッシュ・リンク

配布アプリは同梱した`source`と検証マニフェストに従い、起動時に不足しているPDFをIPAから取得します。URLのホスト、ファイル名、バイト数、SHA-256が合わない原本は追加せず、取得済みのPDFも置き換えません。ソースコードから起動する場合は原本を`public/ipa/`に置きます。

配布版の追加索引、PDF、確認日時はOSごとのユーザーデータ領域に保存されます。macOSは`~/Library/Application Support/ap-note/data/`、Windowsは`%LOCALAPPDATA%\ap-note\data\`、Linuxは`$XDG_DATA_HOME/ap-note/data/`（未指定時は`~/.local/share/ap-note/data/`）です。更新でアプリが読み取り専用でもデータを残せます。

静的サーバーは`morning-extra.json`、`written-extra.json`、`ipa/*.pdf`など決められたパターンだけをユーザーデータから配信します。書き込み可能ディレクトリ全体はWeb公開しません。設問の出典リンクはIPA URL、問題画像は登録済みのローカルPDFです。

## 起動時の自動確認と追加条件

配布アプリは起動時にPDFを同期してから、新しい公開回を自動で取り込みます。ソースコードから`npm start`で起動する場合も同じ順序です。前回の確認から6時間未満なら公開索引の確認を省きます。前回の確認に失敗した場合は、15分以上経過してからの起動時に再試行します。

開発時に手動で確認するには `npm run ipa:update -- --force` を実行します。詳細は [`scripts/desktop.mjs`](../../scripts/desktop.mjs)、[`scripts/auto-import-public-morning.mjs`](../../scripts/auto-import-public-morning.mjs) と [`scripts/import-written.mjs`](../../scripts/import-written.mjs) を参照してください。

```mermaid
flowchart TD
  Start["アプリ起動"] --> Cache{"次の確認まで待機中か"}
  Cache -->|"はい"| Use["保存済みカタログを利用"]
  Cache -->|"いいえ"| Index["IPA一覧・年度ページを確認"]
  Index --> Pair["公式の問題冊子・解答例を取得"]
  Pair --> Parse{"形式と索引を検証できたか"}
  Parse -->|"はい"| Save["PDF・追加索引を保存"]
  Parse -->|"いいえ"| Hold["該当回を保留し既存データを維持"]
  Save --> Use
  Hold --> Use
```

| 形式 | 追加条件 | 保留条件 |
| --- | --- | --- |
| 午前 | IPAの問題・解答PDFから、問番号80か所と各問の正答を重複なく読める | URL・転送・PDF・正答・ページ位置が不正、または走査の形式が合わない |
| 午後 | IPAの解答冊子から11大問の解答欄を読み、問題冊子から連続する11問の開始ページを検出できる。採点講評PDFはあれば保存 | PDF、設問番号、解答例、問の開始ページが想定形式に合わない |

追加した午前問題の分野は「分野未分類（自動追加）」です。午後は大問の並びから分野を推定し、確認用に `needsCheck` を付けます。

既存カタログに同じ回IDがある場合は追加しません。不足した片方のPDF、機械判読できない解答、想定外の形式はその回を保留します。既存問題と学習記録は変更しません。原本PDFと新索引は同一の利用者データ領域に保存します。

## 受け入れシナリオ

| 状況 | 期待結果 | 主な検証 |
| --- | --- | --- |
| 収録索引の検査 | 33回、各回の連番、ID、PDF参照、回答欄の範囲がそろう | [`tests/catalog.test.mjs`](../../tests/catalog.test.mjs) |
| IPAに未収録の午前回が公開 | 80問と正答・ページ範囲を作り、次回実行では重複追加しない | [`tests/auto-import.test.mjs`](../../tests/auto-import.test.mjs) |
| 午後の形式が既知の回と一致 | 11大問と解答例を利用者領域へ一度だけ保存する | [`tests/written-update.test.mjs`](../../tests/written-update.test.mjs) |
| 公式PDFや索引が不完全 | 追加を保留し、既存カタログ・回答データを維持する | [`tests/auto-import.test.mjs`](../../tests/auto-import.test.mjs)、[`tests/written-update.test.mjs`](../../tests/written-update.test.mjs) |
