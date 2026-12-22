## AP 演習ノートをインストールする

下の **Assets** でPCに合うファイルを1つ選びます。Node.jsは同梱しているため、通常の演習にはコマンド入力もログインも不要です。

| お使いのPC | ファイル | インストール方法 |
| --- | --- | --- |
| Mac（Appleシリコン、macOS 13.5以降） | `AP-Note-macOS-arm64.dmg` | 開いてアプリを「Applications」へドラッグ |
| Mac（Intel、macOS 13.5以降） | `AP-Note-macOS-x86_64.dmg` | 開いてアプリを「Applications」へドラッグ |
| Windows 10 / 11（x64） | `AP-Note-Windows-x64.exe` | ダブルクリックして案内に従う |
| Ubuntu 22.04以降・Debian 12以降（amd64） | `AP-Note-Linux-amd64.deb` | ソフトウェアのインストール用アプリで開く |
| Fedora（x86_64） | `AP-Note-Linux-x86_64.rpm` | 「ソフトウェア」で開いてインストール |

LinuxではPython 3.10以降とTkinterをパッケージの依存関係として取得します。Macの種類は「このMacについて」で確認できます。

**初回起動**　「AP 演習ノート」を開くと、IPAのサイトから公式PDF約436 MiBを取得して既定のブラウザを開きます。学習記録はブラウザに保存されます。別のPCやブラウザに移行する前にバックアップを取ってください。AI採点・解説を使う場合だけ、別途Codex CLIの導入とChatGPTへのログインが必要です。

**配布元の確認**　Mac版はDeveloper IDによる署名・公証を行っていません。Windows版も発行元の署名がないため、初回に警告が出る場合があります。入手元とファイルを確認し、信頼できる場合のみ開いてください。[Appleの案内](https://support.apple.com/ja-jp/guide/mac-help/mh40616/mac)も参照できます。各ファイルのSHA-256は `SHA256SUMS.txt` に記載しています。

[使い方と出典](https://github.com/h-rock-dev/ap-note#readme) ・ [不具合報告と改善提案](https://github.com/h-rock-dev/ap-note/issues/new/choose) ・ [開発への参加](https://github.com/h-rock-dev/ap-note/blob/main/CONTRIBUTING.md)
