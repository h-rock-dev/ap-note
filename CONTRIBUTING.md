# コントリビューション

誤字の修正や解説の改善など、小さな変更も歓迎します。Issueを先に作らず、直接PRを送れます。説明文だけなら、GitHubでファイルの鉛筆アイコンを押して編集し、そのままPRを作成できます。

## 変更の前に

[ドキュメント一覧](docs/README.md)で、変更する機能の仕様と判断待ちの項目を確認できます。小さな修正はPR本文に目的と確認結果を書くだけで十分です。

| やりたいこと | 進め方 |
| --- | --- |
| アイデアを相談する | [改善の提案](https://github.com/h-rock-dev/ap-note/issues/new/choose)に困りごとを書く。細部が未定でも構いません |
| 機能を追加・変更する | [変更記録](docs/templates/change.md)に期待する操作と結果を先に書く。選択が残る点は[判断待ち](docs/workflow.md)に分ける |
| 内部を整理する | 変更前に既存の挙動を確認し、[後方互換性の確認表](docs/compatibility.md)から関係する項目を試す |

実装後は同じPRで、該当する仕様・使い方・[一覧](docs/README.md)を更新します。記入例は[自動更新の変更記録](docs/changes/desktop-updates.md)にあります。

## 開発環境

- Node.js 24以降
- npm
- Windows x64またはAppleシリコン搭載Mac（Node.jsも同じCPU向けのものを使用）

[フォークを作成](https://github.com/h-rock-dev/ap-note/fork)して、次の `YOUR-NAME` をご自身のGitHubユーザー名に置き換えてください。

```sh
git clone https://github.com/YOUR-NAME/ap-note.git
cd ap-note
git switch -c my-change
npm ci
npm run check
```

`npm run check` は文書の参照と型を確認し、IPAのPDFを必要としないテストを実行します。文書だけなら `npm run docs:check` で確認できます。PRでは自動でチェックが動きます。[テストの選び方](docs/testing.md)を参考に、実行したコマンドと結果をPR本文に書いてください。画面を変えた場合は、スクリーンショットを添えるとレビューが進みやすくなります。

## もう少し広く確認する

画面を確認する場合は `npm start` で起動し、[演習画面](http://127.0.0.1:5173/) を開きます。初回はIPAから約436 MiBのPDFを取得します。普段の学習記録に影響させずに試すには、別のブラウザプロファイルを使ってください。原本を使うテストも含める場合は、次のコマンドを実行します。

```sh
npm run ipa:sync
npm test
```

実行できなかったチェックがあれば、その理由をPR本文に書いてください。すべての環境で全チェックを実行できなくても、まずはPRを送ってください。

## PRを送る

変更したファイルを選んでコミットし、`git push -u origin my-change` でご自身のフォークへ送ります。GitHubの「Compare & pull request」から `h-rock-dev/ap-note` の `main` にPRを開きます。変更内容、目的、確認結果をテンプレートに沿って簡潔に記入してください。修正案を相談する場合は、[Issue](https://github.com/h-rock-dev/ap-note/issues/new/choose)を作成できます。

公式PDFや問題・解答データを新たに編集するときは、参照した公式資料と変更箇所を説明してください。原本PDFをリポジトリに追加しないでください。

## 公開前に確認するもの

公開PRには次の情報を含めないでください。

- APIキー、パスワード、ログイン情報、その他の秘密情報
- 学習履歴、回答、ノートやバックアップファイル
- 自分や他の人を特定できる情報
- IPAの公式試験問題、解答例、採点講評の原本PDF

提出した自作の変更にはリポジトリの[MITライセンス](LICENSE)が適用されます。IPA資料や他者の素材には適用されません。

## 配布版に関わる変更

アプリに必要なファイルやライブラリを追加する場合は、[配布ファイルの一覧](scripts/release/stage.mjs)と同梱ライセンスを確認してください。開発時はVite、配布版は[ローカルサーバー](server/site.mjs)が画面を配信します。PDFや追加問題は[OS別の保存場所](server/paths.mjs)に保存します。

配布版では[Electronのメインプロセス](scripts/gui/main.mjs)が専用ウィンドウと同梱Node.jsを起動・終了します。公式Node.js 24の環境で `npm ci` → `npm run release:stage` → `npm ci --prefix scripts/release --ignore-scripts` → `npm run release:gui` の順に実行すると、そのOS向けのアプリが `release/gui/` にできます。MacではSwiftコンパイラも必要です。

「Installers」では各OSで[公式Codex CLIの配布情報](server/codex-distributions.json)に従って一時環境に導入し、認証画面を開く直前で処理を取り消します。CLIの更新時は全対象のファイル名、サイズとSHA-256を確認してください。通常のテストでは認証情報やChatGPTの利用枠を使いません。

通常のPRではインストーラーを作成する必要はありません。配布版を確認する場合は、自分のフォークでGitHub Actionsを有効にし、「Actions」→「Installers」→「Run workflow」から対象のブランチを選びます。公開のチェックを外したまま実行すると、検証に成功したインストーラーを実行結果の「Artifacts」から取得できます。

### メンテナーが新しいバージョンを公開する手順

[リリース履歴と公開手順](docs/releases.md)に、バージョン番号、配布ページ、署名鍵、GitHub Actions、公開後の確認方法をまとめています。[リリース記録](docs/templates/release.md)に旧版からの移行方法と確認結果を残してください。PRや通常ビルドに秘密鍵は不要です。

フォークから独自に配布する場合は、配布先、アプリの識別子、保存先、署名鍵を自分のプロジェクト用に変更してください。開発用ランチャーとブラウザ版では自動更新は動きません。
