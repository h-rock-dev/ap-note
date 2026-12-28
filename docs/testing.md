# テストの選び方

[ドキュメント一覧](README.md) / [開発環境](../CONTRIBUTING.md#開発環境) / [後方互換性](compatibility.md)

## 要約

Node.js 24以降で `npm ci` を実行後、通常のPRは `npm run check` で確認できます。変更した機能に応じて原本PDF、画面、配布アプリを使った検証を追加します。

| 目的 | 実行するもの | 前提と範囲 |
| --- | --- | --- |
| 文書の参照を確認 | `npm run docs:check` | Markdownの本文で使う相対リンク・見出しと、一覧から各文書にたどり着けるかを確認。外部ページや図の描画は目視確認 |
| 通常の変更 | `npm run check` | 文書、型、PDFを使わない自動テスト。[Checks](../.github/workflows/desktop.yml)でも実行 |
| 原本・出題索引の確認 | `npm run ipa:sync` → `npm test` | 原本約436 MiBを初回取得。PDFを使うテストを含む |
| 操作・画面の確認 | `npm start` を起動し別ターミナルで `npm run test:ui` | [ブラウザの準備](../README.md#開発用コマンド)が必要。[画面操作](../tests/ui.mjs)、[通常演習と保存競合](../tests/practice-ui.mjs)、[記述式の入力](../tests/practice-written-ui.mjs)、[PDFとマーカー](../tests/practice-paper-ui.mjs)、[保存・復元](../tests/roundtrip.mjs)、[CBT演習](../tests/cbt-ui.mjs) |
| 配布に関わる変更 | [Installers](../.github/workflows/release.yml)を公開オフで実行 | OSごとのパッケージ作成・起動。通常のPRには不要 |

## 変更ごとの重点項目

| 変更 | 最初に確認するテスト | 追加で確認すること |
| --- | --- | --- |
| 出題・復習・解説 | [集計と復習](../tests/model.test.mjs)、[語句](../tests/keywords.test.mjs)、[解説リンク](../tests/explanationLinks.test.mjs) | 中断、再開、解き直し、PDFの両表示方式 |
| CBT演習 | [時間・選択・採点・復元](../tests/cbt.test.mjs)、[電卓・メモ・マーカー](../tests/cbt-tools.test.mjs) | [画面テスト](../tests/cbt-ui.mjs)で期限、任意のAI採点、チュートリアル前後の保存内容、ZIP復元を確認 |
| 保存・復元 | [バックアップ](../tests/backup.test.mjs)、[画面での往復](../tests/roundtrip.mjs) | 旧形式で保存した合成データ、破損・競合、移行後の再保存 |
| 公式問題の追加 | [索引](../tests/catalog.test.mjs)、[午前](../tests/auto-import.test.mjs)、[午後](../tests/written-update.test.mjs) | 旧問題IDと解答欄、再実行時の重複、未対応形式の保留 |
| AI連携 | [導入](../tests/codex-install.test.mjs)、[認証](../tests/codex-setup.test.mjs)、[実行条件](../tests/tutor.test.mjs) | オフ、利用枠不明、未ログイン、未対応モデル。模擬応答と実際の通信を区別 |
| 起動と配布 | [起動](../tests/desktop.test.mjs)、[配信](../tests/site.test.mjs)、[専用画面](../tests/gui.test.mjs) | 初回起動、同じプロジェクトの二重起動、他アプリとのポート競合 |
| アプリの更新 | [更新情報](../tests/updates.test.mjs)、[OS別の処理](../tests/update-pc.test.mjs) | [OS別の適用手順](specs/updates.md)と、旧版から更新後のデータ保持 |

## 確認結果の残し方

テストは隔離したプロファイルと合成データで行います。[PR本文](../.github/PULL_REQUEST_TEMPLATE.md)または[変更記録](templates/change.md)に、OS・対象バージョン・操作・期待結果・実際の結果を簡潔に残します。未実施の項目は理由と残る確認を記入します。

- ChecksではWindowsの開発用ランチャーの起動と終了、Appleシリコン搭載Macでランチャーの型を確認します。配布アプリのインストールは別の検証です。
- 通常のテストは実際のChatGPTアカウントや利用枠を使いません。実アカウントでのログイン・採点の成否は別に記録します。
- [リリース記録](templates/release.md)は新規導入・同じバージョンの再導入・異なるバージョンへの更新を分けます。例は[v1.2.0の確認結果](changes/desktop-updates.md)を参照してください。
