# 学習データとバックアップの仕様

[ドキュメント一覧](../README.md) / 実装済み / v1.2.0

## 要約

演習記録と設定は、専用アプリまたはブラウザのIndexedDBに保存します。学習データと自作問題の添付をZIPにまとめ、別の環境へ復元できます。復元先の学習データは置き換わります。

## 保存先と構造

| 対象 | 保存方法 | 内容 |
| --- | --- | --- |
| 学習データ | IndexedDB（`ap-study-v1` データベース、`study` オブジェクトストア） | キー `state` と、分割保存後の `attempts`、`custom`、`deleted`、`explanations` |
| 公式問題冊子・索引 | 固定索引はアプリに同梱。取得したPDFと追加索引はデータ領域に保存 | [問題カタログ](catalog.md)を通じて問題IDから参照 |
| バックアップ | 利用者が指定したZIPファイル | `study.json`、`checksums.json`、必要な自作添付ファイル |

インストール版の配布データ領域はmacOSで`~/Library/Application Support/ap-note/data`、Windowsで`%LOCALAPPDATA%/ap-note/data`、Linuxで`$XDG_DATA_HOME/ap-note/data`（未設定時は`~/.local/share/ap-note/data`）です。`AP_NOTE_DATA_DIR`で上書きできます。この領域はIndexedDBの学習データ保存先ではありません。

`state`の中核にはスキーマ`version: 1`、`revision`、`favorites`、`review`、`keywords`、`settings`、`lastBackup`、任意の`session`を保存します。大きくなりやすい回答履歴、自作問題、削除済み問題、四択解説は別キーに分けます。保存は直列化され、同一トランザクション内で更新します。別タブでrevisionが変わっていた場合は上書きせず、再読み込みを促します。

```mermaid
flowchart TD
  A["画面での変更"] --> B["更新を順番に処理"]
  B --> C["IndexedDBにまとめて保存"]
  C --> D["再起動時に各項目を読み込む"]
  F["バックアップ ZIP"] --> G["検査と復元プレビュー"]
  G -->|"利用者が復元を確定"| B
```

## 保存データ

| 項目 | 保存内容 |
| --- | --- |
| `attempts` | 問題ID、回答時刻、経過秒数、設問パートごとの回答・採点・AI評価・注釈・メモ・次回確認・タグ |
| `custom` / `deleted` | 自作問題。履歴や進行中の演習から参照されている場合は編集・削除前の問題も保持 |
| `favorites` / `review` | お気に入りの問題ID、復習待ちの `問題ID:パート位置`（0始まり） |
| `keywords` / `explanations` | パート別の重要語句、四択問題の解説 |
| `settings` | 表示・演習設定、PDF表示方法、AIの有効状態・モデル・推論強度 |
| `session` | 出題タスク、現在位置、回答段階、進行中の回答、完了済みID、復習フラグ |

未設定の`pdfContinuous`はページ切り替えとして扱います。`aiEnabled`未設定は有効として扱います。AI設定の詳しい動作は[AI連携の仕様](ai.md)を参照してください。

## バックアップと復元

バックアップZIPには`study.json`と`checksums.json`を入れます。自作問題にPDFや画像がある場合は`attachments/<番号>.<拡張子>`に格納し、JSON内の添付参照を置き換えます。ZIPは暗号化されていません。

公式PDF、追加索引、Codexのログイン情報、アプリの自動更新設定はZIPに含まれません。自動追加分の履歴を移す場合は、復元先でも[同じ問題を準備](../../README.md#保存とバックアップ)してください。

| 検査項目 | 現行の制約・動作 |
| --- | --- |
| 形式とバージョン | ZIP内の必要ファイル、JSON構造、`version: 1`を検査 |
| 容量・件数 | ZIP全体・展開後合計は各256 MiB以内、個々のJSONは32 MiB以内、最大10,000エントリー |
| 整合性 | 各エントリーのCRC32を照合。重複名、余分なファイル、危険な添付パスは拒否 |
| 参照 | 問題ID・パート番号・採点値・注釈範囲・設定値を検査。公式問題は現在の目録と照合 |
| 自作問題 | `custom-` IDや入力項目を検査し、独自の外部リンク・公式メタデータを許可しない |
| 置き換え | ファイル選択後に件数と作成日時をプレビュー。利用者が復元ボタンを押すと現在の学習データを置き換える |

不正なZIPや検査エラーでは復元ボタンを表示せず、このPCの保存データを変更しません。復元時の保存失敗も画面に表示します。

## 互換性

保存形式は現在`version: 1`です。以前の一括保存レコードは、`split`がない場合にそのまま読み込みます。次回保存時から分割形式に移行します。バックアップも`version: 1`のみを受け付けます。オプションの新設定が省略されたバックアップは許容し、アプリ側の既定動作で補います。形式の変更と移行ルールは[互換性方針](../compatibility.md)に従って記録してください。

## 確認シナリオ

| 操作 | 期待する結果 | 既存の確認箇所 |
| --- | --- | --- |
| 回答・設定を変更して再読込 | IndexedDBから状態が戻る | [`roundtrip.mjs`](../../tests/roundtrip.mjs) |
| 自作問題の添付・注釈・進行中セッションをZIP化して復元 | データと添付が戻り、元データは書き換えずに作成される | [`backup.test.mjs`](../../tests/backup.test.mjs) |
| 壊れたZIP、チェックサム不一致、誤った参照を選択 | 復元を開始せず、現在のデータを維持する | [`backup.test.mjs`](../../tests/backup.test.mjs)、[`roundtrip.mjs`](../../tests/roundtrip.mjs) |
| 2つのタブで同じデータを編集 | 古いrevisionからの保存を拒否して再読み込みを案内する | [`roundtrip.mjs`](../../tests/roundtrip.mjs) |

## 参照先

[保存データの型](../../src/types.ts) · [初期値](../../src/model.ts) · [IndexedDBの読み書き](../../src/storage.ts) · [ZIPの生成・検査](../../src/backup.ts) · [復元画面](../../src/Settings.tsx) · [保存場所](../../server/paths.mjs)

[演習](study.md) · [問題カタログ](catalog.md) · [アプリの更新](updates.md)
