## AP 演習ノートをインストールする

下の **Assets** でPCに合うファイルを1つ選びます。Node.jsは同梱しているため、通常の演習にはコマンド入力もログインも不要です。

| お使いのPC | ファイル | インストール方法 |
| --- | --- | --- |
| Mac（Appleシリコン、macOS 13.5以降） | `AP-Note-macOS-arm64.dmg` | 開いてアプリを「Applications」へドラッグ |
| Mac（Intel、macOS 13.5以降） | `AP-Note-macOS-x86_64.dmg` | 開いてアプリを「Applications」へドラッグ |
| Windows 10 / 11（x64） | `AP-Note-Windows-x64.exe` | ダブルクリックして案内に従う |
| Ubuntu 22.04以降・Debian 12以降（amd64） | `AP-Note-Linux-amd64.deb` | ソフトウェアのインストール用アプリで開く |
| Fedora（x86_64） | `AP-Note-Linux-x86_64.rpm` | 「ソフトウェア」で開いてインストール |

**初回起動**　「AP 演習ノート」を開くと、IPAの公式PDF約436 MiBを取得し、そのままアプリのウィンドウで演習を始められます。通常の起動や演習でブラウザは開きません。

**旧版からの移行**　ブラウザの学習記録は自動で移りません。以前のブラウザの「設定」→「バックアップ」でZIPを保存し、新しいアプリの「設定」→「データ復元」で読み込んでください。復元先の記録は置き換わります。[更新後に旧版の記録を書き出す方法](https://github.com/h-rock-dev/ap-note#ブラウザ版v100から記録を引き継ぐ)もご覧ください。

**AI採点・添削を使う場合**　「設定」→「AI連携」をオンにします。画面の案内に沿って「Codex CLI をインストール」→「ChatGPT にログイン」を押し、既定のブラウザでOpenAIの認証を済ませてアプリに戻ります。すでに導入・ログイン済みの手順は省略できます。モデルと推論強度を選び、「接続を確認」を押してください。

**配布元の確認**　Mac版はDeveloper IDによる署名・公証を行っていません。Windows版も発行元の署名がないため、初回に警告が出る場合があります。入手元とファイルを確認し、信頼できる場合のみ開いてください。[Appleの案内](https://support.apple.com/ja-jp/guide/mac-help/mh40616/mac)も参照できます。各ファイルのSHA-256は `SHA256SUMS.txt` に記載しています。

[使い方と出典](https://github.com/h-rock-dev/ap-note#readme) ・ [不具合報告と改善提案](https://github.com/h-rock-dev/ap-note/issues/new/choose) ・ [開発への参加](https://github.com/h-rock-dev/ap-note/blob/main/CONTRIBUTING.md)
