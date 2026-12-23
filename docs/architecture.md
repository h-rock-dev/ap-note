# アプリの構成とデータの流れ

[ドキュメント一覧](README.md) / 実装済み / v1.2.0

## 要約

配布版はPC内のNode.jsサーバーが配信する画面をElectronのウィンドウに表示します。学習記録の保存先は画面側のIndexedDBです。問題の追加とアプリ本体の更新はそれぞれ独立した処理です。

```mermaid
flowchart TD
  App["配布アプリ / Electron"] --> UI["演習・設定画面 / React"]
  Browser["開発時のブラウザ"] --> UI
  UI <-->|"履歴・設定"| DB["IndexedDB"]
  UI <-->|"手動で書き出し・復元"| Zip["バックアップ ZIP"]
  UI <-->|"画面・問題・AI操作"| Local["PC内のNode.jsサーバー"]
  Local --> Files["索引とPDF"]
  IPA["IPAの公開資料"] -->|"同期・追加"| Files
  Local -->|"AI連携"| CLI["Codex CLI"]
  CLI --> OpenAI["OpenAI"]
  App -->|"更新を確認・取得"| GitHub["GitHub Releases"]
```

## 起動と保存先

| 項目 | 配布アプリ | ソースから起動 |
| --- | --- | --- |
| 入口 | [Electron](../scripts/gui/main.mjs)が同梱Node.jsを起動 | `npm start` または[開発用ランチャー](../scripts/install-launcher.mjs) |
| 画面 | [ビルド済みの画面を配信](../server/site.mjs) | [Vite](../vite.config.ts)で開発用の画面を配信 |
| 学習記録 | アプリのプロファイル | ブラウザのプロファイルとURLごと |
| 原本・追加問題 | [OS別のデータ領域](../server/paths.mjs) | `public/` |
| アプリ本体 | [署名付き自動更新](specs/updates.md) | ソースを更新して再起動 |

デスクトップから起動すると、アプリは[固定ポートを確保](../scripts/desktop.mjs)してPDFを同期し、公開回を確認してから画面を配信します。ポートが使用中の場合は[同じプロジェクトかを確認](../server/instance.mjs)し、別のアプリを停止したり別のポートに切り替えたりしません。

## 変更したい場所から探す

| 対象 | 実装の入口 | 詳細 |
| --- | --- | --- |
| 画面の切り替え・初期読込 | [main.tsx](../src/main.tsx)、[型](../src/types.ts) | [演習](specs/study.md) |
| 出題・解答・採点 | [出題条件](../src/Study.tsx)、[解答画面](../src/Exam.tsx)、[集計](../src/model.ts)、[重要語句](../src/keywords.ts) | [演習と復習](../README.md#演習と復習) |
| CBT演習（開発版） | [入口](../src/cbt/Lobby.tsx)、[試験](../src/cbt/Exam.tsx)、[操作練習](../src/cbt/TutorialScreen.tsx)、[共通のPDF描画](../src/Booklet.tsx)、[結果](../src/cbt/Result.tsx) | [操作・採点](specs/cbt.md)・[設計](changes/cbt-handoff.md) |
| 間違いノート・自作問題 | [ノート](../src/Notes.tsx)、[登録・編集](../src/Manage.tsx) | [学習データ](specs/data.md) |
| PDF・解説 | [PDF表示](../src/Pdf.tsx)、[表示切替](../src/PdfMode.tsx)、[外部解説](../src/explanationLinks.ts) | [午前の解説](../README.md#午前の解説を読む) |
| 過去問 | [原本の同期](../scripts/sync-ipa.mjs)、[公開回の自動取り込み](../scripts/auto-import-public-morning.mjs)、[索引の統合](../src/catalog.ts) | [カタログ](specs/catalog.md) |
| 設定・バックアップ | [設定画面](../src/Settings.tsx)、[保存](../src/storage.ts)、[ZIP](../src/backup.ts) | [復元と互換性](specs/data.md) |
| AI連携 | [導入・認証画面](../src/CodexSetup.tsx)、[解説・採点](../src/Tutor.tsx)、[ローカルAPI](../server/tutor.mjs) | [AI仕様](specs/ai.md) |
| アプリの更新 | [設定画面](../src/AppUpdates.tsx)、[画面とアプリ間の通信](../scripts/gui/preload.cjs)、[更新の制御](../scripts/gui/updates.mjs)、[更新の適用](../scripts/gui/update-worker.mjs) | [更新仕様](specs/updates.md) |
| インストーラー | [同梱物](../scripts/release/stage.mjs)、[GUIの組み立て](../scripts/release/gui.mjs)、[公開処理](../.github/workflows/release.yml) | [リリース](releases.md) |

## 外部との通信

原本を取得した後は、オフラインでも通常の演習と自己採点ができます。起動時にはIPAの公開情報を確認し、配布アプリでは自動更新の設定に従ってGitHubにも接続します。

外部解説を選ぶと、その解説を掲載しているサイトに接続します。AIの設定や実行に必要な通信と送信内容は[AI連携](specs/ai.md)を参照してください。
