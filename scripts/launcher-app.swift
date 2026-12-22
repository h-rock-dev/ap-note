import AppKit
import SwiftUI
import Foundation

@MainActor
final class LauncherModel: ObservableObject {
    @Published var status = "準備しています…"
    @Published var detail = "AP 演習ノートを起動しています。"
    @Published var log = ""
    @Published var canOpen = false

    private let appURL = URL(string: "http://127.0.0.1:5173/")!
    private var serverProcess: Process?
    private var started = false
    private var openedBrowser = false
    private var stoppingForQuit = false
    private let suppressBrowser = ProcessInfo.processInfo.arguments.contains("--no-open-browser")
        || ProcessInfo.processInfo.environment["AP_NOTE_LAUNCHER_NO_BROWSER"] == "1"
    private let quitAfterReady = ProcessInfo.processInfo.arguments.contains("--quit-after-ready")

    var shutdownForTermination: (@escaping () -> Void) -> Void = { done in done() }

    func startIfNeeded() {
        guard !started else { return }
        started = true

        let folder = Bundle.main.object(forInfoDictionaryKey: "APNoteProjectDirectory") as? String ?? "ap-note"
        let project = Bundle.main.bundleURL
            .deletingLastPathComponent()
            .appendingPathComponent(folder, isDirectory: true)
            .standardizedFileURL
        guard FileManager.default.fileExists(atPath: project.appendingPathComponent("package.json").path) else {
            fail("プロジェクトが見つかりません。", "AP 演習ノート.app と \(folder) フォルダーを同じ場所に置いてください。")
            return
        }

        let appURLString = appURL.absoluteString
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self else { return }
            let projectPath = project.path
            let listeners = Self.listenerPIDs()
            if !listeners.isEmpty {
                let belongsToProject = listeners.contains { Self.isProjectVite(pid: $0, projectPath: projectPath) }
                if belongsToProject && Self.serverResponds(url: appURLString) {
                    Task { @MainActor in
                        guard !self.stoppingForQuit else { return }
                        self.status = "起動済みです"
                        self.detail = "このプロジェクトのサーバーをブラウザで開きました。"
                        self.canOpen = true
                        self.openBrowserOnce()
                        if self.quitAfterReady {
                            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { NSApp.terminate(nil) }
                        }
                    }
                } else {
                    Task { @MainActor in
                        self.fail("ポート 5173 を使用中です。", "別のアプリが使っています。既存のアプリは変更していません。")
                    }
                }
                return
            }

            let npm = ["/opt/homebrew/bin/npm", "/usr/local/bin/npm"]
                .first { FileManager.default.isExecutableFile(atPath: $0) }
            guard let npm else {
                Task { @MainActor in
                    self.fail("Node.js が見つかりません。", "Node.js 24 系と npm をインストールしてから、もう一度起動してください。")
                }
                return
            }

            let process = Process()
            process.executableURL = URL(fileURLWithPath: "/bin/bash")
            process.arguments = ["-c", """
                \(npm) start &
                server_pid=$!
                stop_server() {
                  trap - EXIT HUP INT TERM
                  /bin/kill -TERM "$server_pid" 2>/dev/null || true
                  wait "$server_pid" 2>/dev/null || true
                  for listener_pid in $(/usr/sbin/lsof -nP -t -iTCP:5173 -sTCP:LISTEN 2>/dev/null); do
                    process_cwd=$(/usr/sbin/lsof -a -p "$listener_pid" -d cwd -Fn 2>/dev/null | /usr/bin/sed -n 's/^n//p' | /usr/bin/head -n 1)
                    process_command=$(/bin/ps -p "$listener_pid" -o command= 2>/dev/null || true)
                    case "$process_command" in
                      *vite*)
                        if [ "$process_cwd" = "$AP_NOTE_PROJECT_DIR" ]; then /bin/kill -TERM "$listener_pid" 2>/dev/null || true; fi
                        ;;
                    esac
                  done
                }
                trap stop_server EXIT HUP INT TERM
                wait "$server_pid"
                status=$?
                trap - EXIT HUP INT TERM
                exit "$status"
                """]
            process.currentDirectoryURL = project

            var environment = ProcessInfo.processInfo.environment
            let inheritedPath = environment["PATH"] ?? "/usr/bin:/bin:/usr/sbin:/sbin"
            let localBins = ["/opt/homebrew/bin", "/opt/homebrew/sbin", "/usr/local/bin", "/usr/local/sbin", NSHomeDirectory() + "/.local/bin", NSHomeDirectory() + "/.npm-global/bin"]
            environment["PATH"] = (localBins + [inheritedPath]).joined(separator: ":")
            environment["AP_NOTE_PROJECT_DIR"] = projectPath
            process.environment = environment

            let pipe = Pipe()
            process.standardOutput = pipe
            process.standardError = pipe
            process.terminationHandler = { [weak self] ended in
                Task { @MainActor in
                    guard let self, !self.stoppingForQuit else { return }
                    self.status = ended.terminationStatus == 0 ? "サーバーを終了しました" : "起動に失敗しました"
                    self.detail = ended.terminationStatus == 0
                        ? "アプリの終了により、起動したサーバーを停止しました。"
                        : "下の起動ログを確認してください。"
                    self.canOpen = false
                }
            }

            Task { @MainActor in
                guard !self.stoppingForQuit else { return }
                do {
                    self.serverProcess = process
                    self.status = "起動しています…"
                    self.detail = "初回は公式PDFの確認や取得に時間がかかる場合があります。"
                    try process.run()
                    self.readOutput(from: pipe)
                    self.waitForServer(projectPath: projectPath, process: process)
                } catch {
                    self.fail("起動できませんでした。", error.localizedDescription)
                }
            }
        }

        shutdownForTermination = { [weak self] done in
            guard let self else { done(); return }
            Task { @MainActor in
                self.stoppingForQuit = true
                guard let process = self.serverProcess, process.isRunning else { done(); return }
                process.terminate()
                DispatchQueue.global(qos: .userInitiated).async {
                    process.waitUntilExit()
                    DispatchQueue.main.async { done() }
                }
            }
        }
    }

    func openBrowser() {
        guard canOpen, !suppressBrowser else { return }
        NSWorkspace.shared.open(appURL)
    }

    private func waitForServer(projectPath: String, process: Process) {
        let url = appURL.absoluteString
        DispatchQueue.global(qos: .utility).async { [weak self] in
            while process.isRunning {
                guard let self else { return }
                if Self.listenerPIDs().contains(where: { Self.isProjectVite(pid: $0, projectPath: projectPath) }) && Self.serverResponds(url: url) {
                    Task { @MainActor in
                        guard !self.openedBrowser, !self.stoppingForQuit else { return }
                        self.status = "起動しました"
                        self.detail = "ブラウザで問題演習を続けられます。終了すると起動したサーバーを停止します。"
                        self.canOpen = true
                        self.openBrowserOnce()
                        if self.quitAfterReady {
                            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { NSApp.terminate(nil) }
                        }
                    }
                    return
                }
                Thread.sleep(forTimeInterval: 1)
            }
        }
    }

    private func openBrowserOnce() {
        guard !openedBrowser else { return }
        openedBrowser = true
        if !suppressBrowser { NSWorkspace.shared.open(appURL) }
    }

    nonisolated private static func listenerPIDs() -> [String] {
        command("/usr/sbin/lsof", ["-nP", "-t", "-iTCP:5173", "-sTCP:LISTEN"])
            .split(whereSeparator: \.isNewline).map(String.init)
    }

    nonisolated private static func isProjectVite(pid: String, projectPath: String) -> Bool {
        let cwdLines = command("/usr/sbin/lsof", ["-a", "-p", pid, "-d", "cwd", "-Fn"])
        let cwd = cwdLines.split(whereSeparator: \.isNewline)
            .first(where: { $0.hasPrefix("n") }).map { String($0.dropFirst()) }
        guard cwd == projectPath else { return false }
        let processCommand = command("/bin/ps", ["-p", pid, "-o", "command="])
        return processCommand.contains("vite") || processCommand.contains("npm")
    }

    nonisolated private static func serverResponds(url: String) -> Bool {
        let result = command("/usr/bin/curl", ["-fsS", "--max-time", "2", url])
        return result.contains("<html") || result.contains("<!doctype html")
    }

    nonisolated private static func command(_ path: String, _ arguments: [String]) -> String {
        let task = Process()
        task.executableURL = URL(fileURLWithPath: path)
        task.arguments = arguments
        let output = Pipe()
        task.standardOutput = output
        task.standardError = Pipe()
        do {
            try task.run()
            let bytes = output.fileHandleForReading.readDataToEndOfFile()
            task.waitUntilExit()
            return String(decoding: bytes, as: UTF8.self)
        } catch {
            return ""
        }
    }

    private func readOutput(from pipe: Pipe) {
        pipe.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let bytes = handle.availableData
            guard !bytes.isEmpty else {
                handle.readabilityHandler = nil
                return
            }
            guard let text = String(data: bytes, encoding: .utf8) else { return }
            Task { @MainActor in
                guard let self else { return }
                self.log = String((self.log + text).suffix(12_000))
            }
        }
    }

    private func fail(_ heading: String, _ message: String) {
        status = heading
        detail = message
        canOpen = false
    }
}

final class LauncherDelegate: NSObject, NSApplicationDelegate {
    var shutdown: ((@escaping () -> Void) -> Void)?

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard let shutdown else { return .terminateNow }
        shutdown { NSApp.reply(toApplicationShouldTerminate: true) }
        return .terminateLater
    }
}

@main
struct APNoteLauncherApp: App {
    @NSApplicationDelegateAdaptor(LauncherDelegate.self) private var delegate
    @StateObject private var model = LauncherModel()

    var body: some Scene {
        WindowGroup {
            LauncherView(model: model)
                .frame(minWidth: 460, idealWidth: 500, minHeight: 360, idealHeight: 390)
                .onAppear {
                    model.startIfNeeded()
                    delegate.shutdown = model.shutdownForTermination
                }
        }
        .windowResizability(.contentSize)
        .commands {
            CommandGroup(replacing: .appTermination) {
                Button("AP 演習ノートを終了") { NSApp.terminate(nil) }
                    .keyboardShortcut("q")
            }
        }
    }
}

struct LauncherView: View {
    @ObservedObject var model: LauncherModel

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack(spacing: 14) {
                Image(nsImage: NSApp.applicationIconImage ?? NSImage(systemSymbolName: "book.closed.fill", accessibilityDescription: nil)!)
                    .resizable().frame(width: 54, height: 54)
                VStack(alignment: .leading, spacing: 4) {
                    Text("AP 演習ノート").font(.title2.weight(.semibold))
                    Text(model.status).font(.headline).foregroundStyle(.secondary)
                }
                Spacer()
            }
            Text(model.detail).font(.body).fixedSize(horizontal: false, vertical: true)
            HStack {
                Button("ブラウザで開く") { model.openBrowser() }
                    .keyboardShortcut(.defaultAction)
                    .disabled(!model.canOpen)
                Spacer()
                Button("終了") { NSApp.terminate(nil) }
                    .keyboardShortcut("q")
            }
            if !model.log.isEmpty {
                Divider()
                Text("起動ログ").font(.subheadline.weight(.semibold))
                ScrollView {
                    Text(model.log).font(.system(.caption, design: .monospaced))
                        .textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading)
                }
                .frame(maxHeight: 180)
                .padding(10)
                .background(.quaternary, in: RoundedRectangle(cornerRadius: 8))
            }
            Spacer(minLength: 0)
        }
        .padding(24)
        .onAppear { model.startIfNeeded() }
    }
}
