#!/usr/bin/env python3
"""Small Linux desktop launcher for the local AP exercise notebook."""

from __future__ import annotations

import argparse
import os
import queue
import subprocess
import sys
import threading
import webbrowser
from pathlib import Path


APP_URL = "http://127.0.0.1:5173/"
READY_LINES = {"AP_NOTE_READY", "AP_NOTE_REUSED"}


def absolute_path(value: str) -> Path:
    """Accept one absolute path passed by the desktop entry."""
    try:
        path = Path(value)
        if not path.is_absolute() or "\x00" in value:
            raise ValueError("absolute path required")
        return path
    except (ValueError, OSError) as error:
        raise argparse.ArgumentTypeError("起動アプリの設定に不正なパスがあります。") from error


def parse_arguments(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="AP 演習ノートを起動します")
    parser.add_argument("--root", required=True, type=absolute_path)
    parser.add_argument("--node", required=True, type=absolute_path)
    parser.add_argument("--icon", required=True, type=absolute_path)
    options = parser.parse_args(argv)
    if not options.root.is_dir():
        parser.error("AP 演習ノートのフォルダーが見つかりません。")
    if not (options.root / "scripts" / "desktop.mjs").is_file():
        parser.error("起動スクリプト scripts/desktop.mjs が見つかりません。")
    if not options.node.is_file():
        parser.error("Node.js が見つかりません。Node.js 24 以降を再インストールしてください。")
    return options


def create_window(root: Path, node: Path, icon: Path) -> int:
    try:
        import tkinter as tk
        from tkinter import scrolledtext, ttk
    except (ImportError, RuntimeError) as error:
        print("Python 3 の tkinter が必要です。Ubuntu / Debian は python3-tk、Fedora は python3-tkinter をインストールしてください。", file=sys.stderr)
        print(str(error), file=sys.stderr)
        return 1

    class Launcher:
        def __init__(self) -> None:
            self.window = tk.Tk()
            self.window.title("AP 演習ノート")
            self.window.geometry("560x440")
            self.window.minsize(460, 350)
            self.events: queue.Queue[tuple[str, str]] = queue.Queue()
            self.process: subprocess.Popen[str] | None = None
            self.ready = False
            self.closing = False
            self.log_line_count = 0
            self.exit_code = 0
            self.quit_after_ready = os.environ.get("AP_NOTE_LAUNCHER_QUIT_AFTER_READY") == "1"

            self.window.protocol("WM_DELETE_WINDOW", self.close)
            self._build_ui(tk, ttk, scrolledtext)
            self._start_server()
            self.window.after(60, self._drain_events)

        def _build_ui(self, tk_module, ttk_module, scrolledtext_module) -> None:
            outer = ttk_module.Frame(self.window, padding=22)
            outer.pack(fill="both", expand=True)
            heading = ttk_module.Frame(outer)
            heading.pack(fill="x")
            if icon.is_file():
                try:
                    source = tk_module.PhotoImage(file=str(icon))
                    shrink = max(1, (source.width() + 63) // 64)
                    self.icon_image = source.subsample(shrink, shrink)
                    self.window.iconphoto(True, self.icon_image)
                    ttk_module.Label(heading, image=self.icon_image).pack(side="left", padx=(0, 14))
                except tk_module.TclError:
                    pass
            titles = ttk_module.Frame(heading)
            titles.pack(side="left", fill="x", expand=True)
            ttk_module.Label(titles, text="AP 演習ノート", font=("TkDefaultFont", 16, "bold")).pack(anchor="w")
            self.status = tk_module.StringVar(value="準備しています…")
            ttk_module.Label(titles, textvariable=self.status).pack(anchor="w", pady=(4, 0))

            self.detail = tk_module.StringVar(value="AP 演習ノートを起動しています。")
            ttk_module.Label(outer, textvariable=self.detail, wraplength=510, justify="left").pack(fill="x", pady=(18, 14))
            actions = ttk_module.Frame(outer)
            actions.pack(fill="x", pady=(0, 12))
            self.open_button = ttk_module.Button(actions, text="ブラウザで開く", command=self.open_browser, state="disabled")
            self.open_button.pack(side="left")
            ttk_module.Button(actions, text="終了", command=self.close).pack(side="right")

            ttk_module.Separator(outer).pack(fill="x", pady=(4, 10))
            ttk_module.Label(outer, text="起動ログ").pack(anchor="w", pady=(0, 6))
            self.log = scrolledtext_module.ScrolledText(outer, height=12, wrap="word", state="disabled")
            self.log.pack(fill="both", expand=True)

        def _start_server(self) -> None:
            env = os.environ.copy()
            env.setdefault("PYTHONUTF8", "1")
            try:
                self.process = subprocess.Popen(
                    [str(node), str(root / "scripts" / "desktop.mjs")],
                    cwd=str(root),
                    env=env,
                    shell=False,
                    stdin=subprocess.PIPE,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    bufsize=1,
                )
            except OSError as error:
                self.status.set("起動できませんでした")
                self.detail.set("Node.js を確認してから、もう一度起動してください。")
                self._append_log(str(error))
                self._fail_in_test_mode()
                return

            for stream, label in ((self.process.stdout, ""), (self.process.stderr, "stderr")):
                threading.Thread(target=self._read_stream, args=(stream, label), daemon=True).start()
            self.status.set("起動しています…")
            self.detail.set("初回は公式PDFの確認や取得に時間がかかる場合があります。")

        def _read_stream(self, stream, label: str) -> None:
            if stream is None:
                return
            try:
                for line in stream:
                    self.events.put((label, line.rstrip("\r\n")))
            finally:
                self.events.put((label, ""))

        def _append_log(self, text: str) -> None:
            if not text:
                return
            self.log.configure(state="normal")
            self.log.insert("end", text + "\n")
            self.log_line_count += 1
            if self.log_line_count > 1200:
                self.log.delete("1.0", "101.0")
                self.log_line_count = 1100
            self.log.see("end")
            self.log.configure(state="disabled")

        def _drain_events(self) -> None:
            while True:
                try:
                    label, text = self.events.get_nowait()
                except queue.Empty:
                    break
                if label == "" and text in READY_LINES and not self.ready:
                    self.ready = True
                    self.status.set("起動しました")
                    self.detail.set("ブラウザで問題演習を続けられます。終了すると起動したサーバーを停止します。")
                    self.open_button.configure(state="normal")
                    self._append_log("起動済みです。" if text == "AP_NOTE_REUSED" else "問題演習の準備ができました。")
                    self.open_browser()
                    if self.quit_after_ready:
                        self.close()
                elif text:
                    prefix = "[stderr] " if label == "stderr" else ""
                    self._append_log(prefix + text)

            if self.process is not None and not self.closing:
                return_code = self.process.poll()
                if return_code is not None:
                    self.status.set("終了しました" if return_code == 0 else "起動に失敗しました")
                    self.detail.set(
                        "もう一度使うには起動アプリを開いてください。"
                        if return_code == 0
                        else "起動ログを確認し、問題を解消してからもう一度起動してください。"
                    )
                    self.open_button.configure(state="disabled")
                    if self.quit_after_ready:
                        self.exit_code = return_code if self.ready else (return_code or 1)
                        self.window.after_idle(self.window.destroy)
            if not self.closing and self.window.winfo_exists():
                self.window.after(60, self._drain_events)

        def _fail_in_test_mode(self) -> None:
            if self.quit_after_ready:
                self.exit_code = 1
                self.window.after_idle(self.window.destroy)

        def open_browser(self) -> None:
            if not self.ready:
                return
            if os.environ.get("AP_NOTE_LAUNCHER_NO_BROWSER") == "1":
                return
            try:
                if not webbrowser.open(APP_URL):
                    self._append_log("ブラウザで " + APP_URL + " を開いてください。")
            except webbrowser.Error as error:
                self._append_log("既定のブラウザで開けませんでした。手動で開いてください: " + str(error))

        def close(self) -> None:
            if self.closing:
                return
            self.closing = True
            if self.process is None or self.process.poll() is not None:
                self.window.destroy()
                return
            self.status.set("終了しています…")
            self.detail.set("起動したサーバーを安全に終了しています。")
            self.open_button.configure(state="disabled")
            try:
                if self.process.stdin is not None:
                    self.process.stdin.close()
            except OSError:
                pass
            self._wait_for_exit()

        def _wait_for_exit(self) -> None:
            if self.process is None or self.process.poll() is not None:
                if self.process is not None:
                    self.exit_code = self.process.returncode
                self.window.destroy()
                return
            self.window.after(100, self._wait_for_exit)

        def run(self) -> int:
            self.window.mainloop()
            return self.exit_code

    try:
        return Launcher().run()
    except Exception as error:  # The GUI should report environment and display errors cleanly.
        print("起動アプリを表示できませんでした。Linuxのデスクトップ環境を確認してください。", file=sys.stderr)
        print(str(error), file=sys.stderr)
        return 1


def main(argv: list[str] | None = None) -> int:
    options = parse_arguments(argv)
    return create_window(options.root, options.node, options.icon)


if __name__ == "__main__":
    raise SystemExit(main())
