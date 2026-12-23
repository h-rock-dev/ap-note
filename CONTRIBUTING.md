# コントリビューション

誤字の修正や解説の改善など、小さな変更も歓迎します。事前にIssueを作らず、直接PRを送れます。説明文だけの修正なら、GitHubでファイルの鉛筆アイコンを押して編集し、そのままPRを作成できます。

## 開発環境

- Node.js 24以降
- npm
- Windows、macOS、Linuxのいずれか

[フォークを作成](https://github.com/h-rock-dev/ap-note/fork)して、次の `YOUR-NAME` をご自身のGitHubユーザー名に置き換えてください。

```sh
git clone https://github.com/YOUR-NAME/ap-note.git
cd ap-note
git switch -c my-change
npm ci
npm run check
```

`npm run check` は型チェックと、IPAのPDFを必要としないオフラインテストを実行します。プルリクエストでも同じチェックが自動で動きます。変更の確認に使ったコマンドと、その結果をPR本文に書いてください。画面の表示を変えた場合は、スクリーンショットを添えるとレビューが進みやすくなります。

## もう少し広く確認する

画面を確認する場合は `npm start` で起動して [演習画面](http://127.0.0.1:5173/) を開きます。初回は約436 MiBのPDFをIPAから取得します。普段の学習記録と分けて試すには、別のブラウザプロファイルを使ってください。原本を使うテストも含めて確認する場合は、次のコマンドを実行します。

```sh
npm run ipa:sync
npm test
```

実行できなかったチェックがあれば、その理由をPR本文に書いてください。すべての環境で全チェックを実行できなくても、まずはPRを送ってください。

## PRを送る

変更したファイルを選んでコミットし、`git push -u origin my-change` でご自身のフォークに送ります。GitHubの「Compare & pull request」から `h-rock-dev/ap-note` の `main` へPRを開きます。変更点と目的、確認結果をテンプレートに沿って簡潔に記入してください。修正案の相談が必要なら、[Issue](https://github.com/h-rock-dev/ap-note/issues/new/choose)を作成できます。

公式PDFや問題・解答データを新たに編集するときは、参照した公式資料と変更箇所を説明してください。原本PDFをリポジトリに追加しないでください。

## 公開前に確認するもの

公開PRには次の情報を含めないでください。

- APIキー、パスワード、ログイン情報、その他の秘密情報
- 学習履歴、回答、ノートやバックアップファイル
- 自分や他の人を特定できる情報
- IPAの公式試験問題、解答例、採点講評の原本PDF

提出した自作の変更には、リポジトリの[MITライセンス](LICENSE)が適用されます。IPA資料や他者の素材には適用されません。

## 配布版に関わる変更

アプリに必要なファイルやライブラリを追加するときは、[配布ファイルの一覧](scripts/release/stage.mjs)と同梱ライセンスも確認してください。開発時はVite、配布版は[ローカルサーバー](server/site.mjs)が画面を配信します。ダウンロードしたPDFや追加問題は[OS別の保存場所](server/paths.mjs)に書き込みます。

配布版では[Electronのメインプロセス](scripts/gui/main.mjs)が専用ウィンドウと同梱Node.jsの起動・終了を管理します。公式Node.js 24の環境で `npm ci` → `npm run release:stage` → `npm ci --prefix scripts/release --ignore-scripts` → `npm run release:gui` の順に実行すると、実行中のOS向けのアプリが `release/gui/` にできます。MacではSwiftコンパイラも必要です。

「Installers」では各OSで[公式Codex CLIの配布情報](server/codex-distributions.json)に従って一時環境に導入し、認証画面を開く直前で処理を取り消します。CLIの更新時は全対象のファイル名、サイズとSHA-256を確認してください。通常のテストでは認証情報やChatGPTの利用枠を使いません。

通常のPRではインストーラーを作成する必要はありません。配布版を確認する場合は、自分のフォークでGitHub Actionsを有効にし、「Actions」→「Installers」→「Run workflow」から対象のブランチを選びます。公開のチェックを外したまま実行すると、検証に成功したインストーラーを実行結果の「Artifacts」から取得できます。

### メンテナーが新しいバージョンを公開する手順

1. `package.json` と `package-lock.json` のバージョンを新しい `x.y.z` に揃えて、[配布ページの説明](docs/release.md)を更新します。
2. `main` への反映後に「Checks」の成功を確認します。
3. 「Installers」で `main` を選び、公開にチェックを入れて実行します。全OSの検証後、公開ジョブが5つのインストーラーのサイズ・SHA-256とバージョンをまとめて署名し、`vx.y.z` のタグにインストーラー、`AP-Note-Update.json`、`SHA256SUMS.txt` を公開します。公開後のファイルは差し替えず、修正時はバージョンを上げてください。

自動更新は[配布先と対象ファイル名](scripts/gui/update-feed.mjs)と[同梱の公開鍵](scripts/gui/update-public.pem)を照合します。更新用のEd25519秘密鍵は公開ジョブのActionsシークレット `AP_NOTE_UPDATE_SIGNING_KEY`（PKCS#8 PEM）で管理します。PRや通常ビルドに秘密鍵は不要です。署名不能または鍵の不一致の場合は公開を中止します。秘密鍵を失うと新しい鍵への移行に手動更新が必要です。鍵を切り替えるときは旧鍵で署名した版に新しい公開鍵をあらかじめ同梱してください。

フォークから独自に配布する場合は、配布先、アプリの識別子、保存先、署名鍵を自分のプロジェクト用に変更してください。開発用ランチャーとブラウザ版では自動更新は動きません。
