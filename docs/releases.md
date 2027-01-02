# リリース履歴と公開手順

[ドキュメント一覧](README.md) / [最新版のダウンロード](https://github.com/h-rock-dev/ap-note/releases/latest) / [OS別のインストール方法](../README.md#初回のインストール)

## 要約

最新版の[v2.2.0](changes/practice-panel.md)はAppleシリコン搭載MacとWindows x64に対応しています。v1系からは手動で移行してください。

| 現在使っているもの | 次にすること | 学習記録 |
| --- | --- | --- |
| ブラウザ版・v1.0.0 | 元のブラウザでZIPを書き出し、配布アプリを導入 | [ZIPから復元](../README.md#ブラウザ版v100から記録を引き継ぐ)。復元先の記録は置き換わる |
| v1.1.0〜v1.4.0 | ZIPを書き出し、アプリを閉じてv2系を手動で導入 | 同じPC・利用者で記録を確認。PCを替える場合は[ZIPから復元](../README.md#保存とバックアップ) |
| v2.0.0以降 | 初期設定では終了時に更新。手動で確認する場合は「設定」→「表示・演習」→「アプリの更新」 | アプリの入れ替え対象に学習記録を含めない |

Intel MacとLinux向けの配布はv1.4.0で終了しました。

## 公開履歴

| バージョン・公開日（日本時間） | 主な変更 | 検証記録 |
| --- | --- | --- |
| [v2.2.0](https://github.com/h-rock-dev/ap-note/releases/tag/v2.2.0)　2027-01-02 | 通常演習と解き直しの解答欄を整理し、採点後のメモと履歴をタブに変更 | [公開記録](changes/practice-panel.md)・[Installers](https://github.com/h-rock-dev/ap-note/actions/runs/53272003037) |
| [v2.1.0](https://github.com/h-rock-dev/ap-note/releases/tag/v2.1.0)　2026-12-30 | 通常演習の問題数を1問から全問まで指定できるように変更 | [公開記録](changes/question-count.md)・[Installers](https://github.com/h-rock-dev/ap-note/actions/runs/52641292294) |
| [v2.0.0](https://github.com/h-rock-dev/ap-note/releases/tag/v2.0.0)　2026-12-28 | 対応環境をAppleシリコン搭載MacとWindows x64に限定。自動更新の検証方法を変更 | [公開記録](changes/platforms-2.0.0.md)・[Installers](https://github.com/h-rock-dev/ap-note/actions/runs/52262466967) |
| [v1.4.0](https://github.com/h-rock-dev/ap-note/releases/tag/v1.4.0)　2026-12-27 | 通常演習の解答欄、字数制限の切り替え、見直し、一時メモ、マーカーと表示位置の保存 | [公開記録](changes/release-1.4.0.md)・[Installers](https://github.com/h-rock-dev/ap-note/actions/runs/52081467067) |
| [v1.3.0](https://github.com/h-rock-dev/ap-note/releases/tag/v1.3.0)　2026-12-24 | 科目A・BのCBT本番模試、練習、操作チュートリアルと結果分析 | [公開記録](changes/release-1.3.0.md)・[Installers](https://github.com/h-rock-dev/ap-note/actions/runs/51383449387) |
| [v1.2.0](https://github.com/h-rock-dev/ap-note/releases/tag/v1.2.0)　2026-12-23 | 署名付き更新情報の配布、終了時の自動更新、手動確認 | [変更記録](changes/desktop-updates.md)・[Installers](https://github.com/h-rock-dev/ap-note/actions/runs/51239777624) |
| [v1.1.0](https://github.com/h-rock-dev/ap-note/releases/tag/v1.1.0)　2026-12-23 | 専用ウィンドウ、設定からCodex CLI導入とChatGPTログイン | [Installers](https://github.com/h-rock-dev/ap-note/actions/runs/51099424500) |
| [v1.0.0](https://github.com/h-rock-dev/ap-note/releases/tag/v1.0.0)　2026-12-22 | Mac・Windows・Linux向けインストーラーとブラウザでの演習 | [Installers](https://github.com/h-rock-dev/ap-note/actions/runs/51077261168) |

## メンテナー向けの公開手順

[リリース記録のひな形](templates/release.md)で確認内容を整理します。利用者向けの[配布ページ本文](release.md)は公開処理がそのまま読み取る別ファイルです。

| 順番 | 作業 | 確認すること |
| --- | --- | --- |
| 1. 準備 | [package.json](../package.json)と[ロックファイル](../package-lock.json)のバージョンを、まだ使っていない `x.y.z` にそろえる | 対象の変更、移行手順、制約、公開用の本文、同梱物とライセンス |
| 2. 検証 | [テスト](testing.md)と[互換性の確認](compatibility.md)を実施し、対象コミットの[Checks](../.github/workflows/desktop.yml)を確認する | 新規導入と旧版からの更新を区別する。必要なら公開をオフにしたまま[Installers](../.github/workflows/release.yml)を実行する |
| 3. 公開 | 公開する場合はGitHub Actionsの「Installers」で `main` を選び、公開をオンにして実行する | 対象コミットの2環境でのビルド、署名、タグ `vx.y.z`、公開ジョブの成功を確認する |
| 4. 公開後 | GitHub Releasesで配布物を確認し、v2.0.0では手動移行、以後はv2系からの更新を試す | 2つのインストーラー、`AP-Note-Update.json`、`SHA256SUMS.txt`を確認する。移行・更新後の状態を記録する |
| 5. 記録 | この履歴と[一覧](README.md)、[使い方](../README.md)の公開状況を更新する | 実施したテスト、未確認の条件、問題発生時の手順を変更記録に残す |

### 更新情報と署名鍵

[公開処理](../scripts/release/sign-update.mjs)はGitHub Actionsシークレット `AP_NOTE_UPDATE_SIGNING_KEY` のEd25519秘密鍵（PKCS#8 PEM）で更新情報に署名し、[同梱公開鍵](../scripts/gui/update-public.pem)で検証します。秘密鍵は通常のビルドやPRに不要です。署名・検証に失敗した場合は公開を中止します。

[更新元・ファイル名・鍵](specs/updates.md)を変えるときは、v2.0.0以降の旧アプリが新しい配布情報を検証できるか確認します。鍵を切り替える場合は、旧鍵で検証できるバージョンに新しい公開鍵を先に同梱します。中間のバージョンを経ずに更新する場合や旧鍵を失った場合は手動導入が必要です。対象のバージョンと手順も案内します。

### 問題が起きたとき

公開前に失敗した場合は原因を修正し、該当環境で再検証します。公開後のファイルは同じタグのまま差し替えません。影響するバージョンと回避方法を案内し、新しいバージョン番号で修正版を配布します。更新を受信できない場合の手動導入手順も案内します。データ形式を変更した場合は[復旧の確認](compatibility.md)も行います。
