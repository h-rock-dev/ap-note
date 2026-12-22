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
    private var stoppingForQuit = false
    private let suppressBrowser = ProcessInfo.processInfo.arguments.contains("--no-open-browser")
        || ProcessInfo.processInfo.environment["AP_NOTE_LAUNCHER_NO_BROWSER"] == "1"
    private let quitAfterReady = ProcessInfo.processInfo.arguments.contains("--quit-after-ready")
        || ProcessInfo.processInfo.environment["AP_NOTE_LAUNCHER_QUIT_AFTER_READY"] == "1"
    private let input = Pipe()

    func prepareForTermination() -> NSApplication.TerminateReply {
        guard let child = serverProcess, child.isRunning else { return .terminateNow }
        if stoppingForQuit { return .terminateLater }
        stoppingForQuit = true
        try? input.fileHandleForWriting.close()
        DispatchQueue.global(qos: .userInitiated).async {
            child.waitUntilExit()
            // AppKit waits for a termination reply in a nested modal run loop.
            // The main dispatch queue can be occupied by the original quit action.
            RunLoop.main.perform(inModes: [.modalPanel, .default]) {
                NSApp.reply(toApplicationShouldTerminate: true)
            }
            CFRunLoopWakeUp(CFRunLoopGetMain())
        }
        return .terminateLater
    }

    func startIfNeeded() {
        guard !started else { return }
        started = true
        let bundle = Bundle.main
        let project: URL
        let node: URL
        if let folder = bundle.object(forInfoDictionaryKey: "APNoteProjectDirectory") as? String,
           let path = bundle.object(forInfoDictionaryKey: "APNoteNodePath") as? String {
            project = bundle.bundleURL.deletingLastPathComponent().appendingPathComponent(folder, isDirectory: true)
            node = URL(fileURLWithPath: path)
        } else {
            project = bundle.bundleURL.appendingPathComponent("Contents/Resources/runtime", isDirectory: true)
            node = project.appendingPathComponent("node")
        }
        let entry = project.appendingPathComponent("scripts/desktop.mjs")
        guard FileManager.default.fileExists(atPath: entry.path),
              FileManager.default.isExecutableFile(atPath: node.path) else {
            fail("起動ファイルが見つかりません。", "アプリを再インストールしてください。開発版ではプロジェクトの場所とNode.jsを確認してください。")
            return
        }

        let process = Process()
        process.executableURL = node
        process.arguments = [entry.path]
        process.currentDirectoryURL = project
        process.standardInput = input
        var environment = ProcessInfo.processInfo.environment
        let inheritedPath = environment["PATH"] ?? "/usr/bin:/bin:/usr/sbin:/sbin"
        environment["PATH"] = "/opt/homebrew/bin:/usr/local/bin:" + inheritedPath
        process.environment = environment
        let output = Pipe()
        process.standardOutput = output
        process.standardError = output
        process.terminationHandler = { [weak self] ended in
            Task { @MainActor in
                guard let self, !self.stoppingForQuit else { return }
                self.fail("起動アプリの処理が終了しました。", "起動ログを確認してください（終了コード \(ended.terminationStatus)）。")
            }
        }
        do {
            serverProcess = process
            try process.run()
            status = "起動しています…"
            detail = "初回は公式PDFの取得に時間がかかります。"
            Task {
                do {
                    for try await line in output.fileHandleForReading.bytes.lines {
                        if line == "AP_NOTE_READY" || line == "AP_NOTE_REUSED" {
                            guard !stoppingForQuit else { return }
                            status = "起動しました"
                            detail = line == "AP_NOTE_REUSED" ? "起動済みの演習ノートを開きます。" : "ブラウザで問題演習を続けられます。終了すると起動したサーバーを停止します。"
                            canOpen = true
                            openBrowser()
                            if quitAfterReady { NSApp.terminate(nil) }
                        } else {
                            log = String((log + line + "\n").suffix(12_000))
                        }
                    }
                } catch {
                    if !stoppingForQuit { fail("起動ログを読み取れませんでした。", error.localizedDescription) }
                }
            }
        } catch {
            fail("起動できませんでした。", error.localizedDescription)
        }
    }

    func openBrowser() {
        guard canOpen, !suppressBrowser else { return }
        NSWorkspace.shared.open(appURL)
    }

    private func fail(_ heading: String, _ message: String) {
        canOpen = false
        status = heading
        detail = message
        if quitAfterReady {
            FileHandle.standardError.write(Data((heading + "\n" + message + "\n" + log).utf8))
            exit(1)
        }
    }
}

final class LauncherDelegate: NSObject, NSApplicationDelegate {
    var shutdown: (() -> NSApplication.TerminateReply)?

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        shutdown?() ?? .terminateNow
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
                    delegate.shutdown = model.prepareForTermination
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
    }
}
