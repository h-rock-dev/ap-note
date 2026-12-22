using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;
using System.Windows.Forms;

// Use the wide-character shell interface even on non-Japanese Windows.
// COM methods must be declared in the order of the IShellLinkW vtable.
[ComImport, Guid("000214F9-0000-0000-C000-000000000046")]
[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IShellLinkW
{
    void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder path, int size, IntPtr data, uint flags);
    void GetIDList(out IntPtr idList);
    void SetIDList(IntPtr idList);
    void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder text, int size);
    void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string text);
    void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder path, int size);
    void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string path);
    void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder args, int size);
    void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string args);
    void GetHotkey(out short key);
    void SetHotkey(short key);
    void GetShowCmd(out int command);
    void SetShowCmd(int command);
    void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder path, int size, out int index);
    void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string path, int index);
    void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string path, uint reserved);
    void Resolve(IntPtr window, uint flags);
    void SetPath([MarshalAs(UnmanagedType.LPWStr)] string path);
}

internal sealed class LauncherForm : Form
{
    private readonly string projectRoot;
    private readonly string nodePath;
    private readonly string launcherPath;
    private readonly bool noBrowser;
    private readonly bool quitAfterReady;
    private readonly Label status;
    private readonly Label detail;
    private readonly RichTextBox log;
    private readonly Button openButton;
    private readonly Button quitButton;
    private Process child;
    private bool ready;
    private volatile bool seenReady;
    private bool browserOpened;
    private bool closeRequested;
    private bool allowClose;

    internal LauncherForm(string root, string node, string launcher)
    {
        projectRoot = Path.GetFullPath(root);
        nodePath = Path.GetFullPath(node);
        launcherPath = Path.Combine(projectRoot, "scripts", "desktop.mjs");
        noBrowser = Environment.GetEnvironmentVariable("AP_NOTE_LAUNCHER_NO_BROWSER") == "1";
        quitAfterReady = Environment.GetEnvironmentVariable("AP_NOTE_LAUNCHER_QUIT_AFTER_READY") == "1";

        Text = "AP 演習ノート";
        StartPosition = FormStartPosition.CenterScreen;
        MinimumSize = new Size(520, 340);
        ClientSize = new Size(600, 430);
        ShowIcon = true;
        Icon appIcon = System.Drawing.Icon.ExtractAssociatedIcon(launcher);
        if (appIcon != null) Icon = appIcon;

        status = new Label();
        status.Text = "準備しています…";
        status.AutoSize = true;
        status.Font = new Font(SystemFonts.MessageBoxFont.FontFamily, 12.0f, FontStyle.Bold);
        status.Location = new Point(18, 17);

        detail = new Label();
        detail.Text = "初回は過去問のダウンロードに時間がかかります。";
        detail.AutoSize = true;
        detail.Location = new Point(19, 53);

        openButton = new Button();
        openButton.Text = "ブラウザで開く";
        openButton.Size = new Size(132, 34);
        openButton.Location = new Point(18, 83);
        openButton.Enabled = false;
        openButton.Click += delegate { OpenBrowser(); };

        quitButton = new Button();
        quitButton.Text = "終了";
        quitButton.Size = new Size(86, 34);
        quitButton.Anchor = AnchorStyles.Top | AnchorStyles.Right;
        quitButton.Location = new Point(ClientSize.Width - 104, 83);
        quitButton.Click += delegate { Close(); };

        log = new RichTextBox();
        log.ReadOnly = true;
        log.DetectUrls = true;
        log.WordWrap = true;
        log.Font = new Font("Consolas", 9.0f);
        log.Location = new Point(18, 132);
        log.Size = new Size(ClientSize.Width - 36, ClientSize.Height - 150);
        log.Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right;

        Controls.Add(status);
        Controls.Add(detail);
        Controls.Add(openButton);
        Controls.Add(quitButton);
        Controls.Add(log);
        FormClosing += OnFormClosing;
        Shown += delegate { StartNode(); };
    }

    private static string QuoteArgument(string value)
    {
        StringBuilder result = new StringBuilder();
        result.Append('"');
        int slashes = 0;
        for (int i = 0; i < value.Length; i++)
        {
            char c = value[i];
            if (c == '\\')
            {
                slashes++;
                continue;
            }
            if (c == '"')
            {
                result.Append('\\', slashes * 2 + 1);
                result.Append('"');
                slashes = 0;
                continue;
            }
            result.Append('\\', slashes);
            slashes = 0;
            result.Append(c);
        }
        result.Append('\\', slashes * 2);
        result.Append('"');
        return result.ToString();
    }

    private static void CreateShortcut(string root, string node, string programs)
    {
        if (String.IsNullOrWhiteSpace(programs))
            programs = Environment.GetEnvironmentVariable("AP_NOTE_PROGRAMS_DIR");
        if (String.IsNullOrWhiteSpace(programs))
            programs = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
        if (String.IsNullOrWhiteSpace(programs))
            throw new IOException("スタートメニューの保存先を確認できません。");
        Directory.CreateDirectory(programs);
        string path = Path.Combine(programs, "AP 演習ノート.lnk");
        string launcher = Application.ExecutablePath;
        Type shellLink = Type.GetTypeFromCLSID(new Guid("00021401-0000-0000-C000-000000000046"));
        IShellLinkW link = (IShellLinkW)Activator.CreateInstance(shellLink);
        IPersistFile file = (IPersistFile)link;
        if (File.Exists(path))
        {
            file.Load(path, 0);
            StringBuilder previous = new StringBuilder(32768);
            const uint SLGP_RAWPATH = 4;
            link.GetPath(previous, previous.Capacity, IntPtr.Zero, SLGP_RAWPATH);
            if (!String.Equals(previous.ToString(), launcher, StringComparison.OrdinalIgnoreCase))
                throw new IOException("既存のショートカットが別のアプリを参照しています。上書きしません。");
        }
        link.SetPath(launcher);
        link.SetArguments(QuoteArgument(root) + " " + QuoteArgument(node));
        link.SetWorkingDirectory(root);
        link.SetIconLocation(launcher, 0);
        link.SetDescription("過去問を解いて、復習を記録します。");
        file.Save(path, true);
    }

    private static void RemoveShortcut(string path, string expectedTarget)
    {
        if (!File.Exists(path)) return;
        Type shellLink = Type.GetTypeFromCLSID(new Guid("00021401-0000-0000-C000-000000000046"));
        IShellLinkW link = (IShellLinkW)Activator.CreateInstance(shellLink);
        IPersistFile file = (IPersistFile)link;
        file.Load(path, 0);
        StringBuilder target = new StringBuilder(32768);
        const uint SLGP_RAWPATH = 4;
        link.GetPath(target, target.Capacity, IntPtr.Zero, SLGP_RAWPATH);
        if (String.Equals(target.ToString(), expectedTarget, StringComparison.OrdinalIgnoreCase))
            File.Delete(path);
    }

    private void StartNode()
    {
        if (!File.Exists(nodePath))
        {
            Fail("Node.js が見つかりません。", "インストールに使った Node.js の実行ファイルを確認してください。");
            return;
        }
        if (!File.Exists(launcherPath))
        {
            Fail("プロジェクトが見つかりません。", "この起動アプリはプロジェクト内の scripts/desktop.mjs を必要とします。");
            return;
        }

        try
        {
            ProcessStartInfo info = new ProcessStartInfo();
            info.FileName = nodePath;
            info.Arguments = QuoteArgument(launcherPath);
            info.WorkingDirectory = projectRoot;
            info.UseShellExecute = false;
            info.CreateNoWindow = true;
            info.WindowStyle = ProcessWindowStyle.Hidden;
            info.RedirectStandardInput = true;
            info.RedirectStandardOutput = true;
            info.RedirectStandardError = true;
            info.StandardOutputEncoding = new UTF8Encoding(false);
            info.StandardErrorEncoding = new UTF8Encoding(false);

            child = new Process();
            child.StartInfo = info;
            child.EnableRaisingEvents = true;
            child.OutputDataReceived += OnOutput;
            child.ErrorDataReceived += OnError;
            child.Exited += OnChildExited;
            status.Text = "起動しています…";
            child.Start();
            child.BeginOutputReadLine();
            child.BeginErrorReadLine();
        }
        catch (Exception error)
        {
            Fail("起動できませんでした。", error.Message);
        }
    }

    private void OnOutput(object sender, DataReceivedEventArgs eventArgs)
    {
        if (eventArgs.Data == null) return;
        if (eventArgs.Data == "AP_NOTE_READY" || eventArgs.Data == "AP_NOTE_REUSED")
        {
            seenReady = true;
            OnReady();
            return;
        }
        AppendLog(eventArgs.Data);
    }

    private void OnError(object sender, DataReceivedEventArgs eventArgs)
    {
        if (eventArgs.Data != null) AppendLog("エラー: " + eventArgs.Data);
    }

    private void OnReady()
    {
        if (IsDisposed || !IsHandleCreated) return;
        BeginInvoke(new Action(delegate
        {
            if (IsDisposed) return;
            ready = true;
            status.Text = "起動しました";
            detail.Text = "ブラウザで問題演習を続けられます。";
            openButton.Enabled = true;
            if (!browserOpened && !noBrowser)
            {
                browserOpened = true;
                OpenBrowser();
            }
            if (quitAfterReady) Close();
        }));
    }

    private void OnChildExited(object sender, EventArgs eventArgs)
    {
        int exitCode = 1;
        try { exitCode = child.ExitCode; }
        catch { exitCode = 1; }

        if (quitAfterReady || closeRequested)
        {
            FinishWindow(seenReady && exitCode == 0 ? 0 : 1);
            return;
        }
        if (IsDisposed || !IsHandleCreated) return;
        BeginInvoke(new Action(delegate
        {
            if (IsDisposed || closeRequested) return;
            if (!seenReady)
            {
                Fail("起動できませんでした。", "サーバーの準備が完了する前に起動処理が終了しました。");
            }
            else
            {
                status.Text = exitCode == 0 ? "サーバーを終了しました" : "サーバーが異常終了しました";
                detail.Text = exitCode == 0 ? "起動アプリを終了しました。" : "起動ログを確認してください。";
                openButton.Enabled = false;
                AppendLog("Node.js 終了コード: " + exitCode.ToString());
            }
        }));
    }

    private void OpenBrowser()
    {
        if (!ready || noBrowser) return;
        try
        {
            ProcessStartInfo info = new ProcessStartInfo();
            info.FileName = "http://127.0.0.1:5173/";
            info.UseShellExecute = true;
            Process.Start(info);
        }
        catch (Exception error)
        {
            AppendLog("ブラウザを開けませんでした: " + error.Message);
        }
    }

    private void AppendLog(string value)
    {
        if (IsDisposed || !IsHandleCreated) return;
        if (InvokeRequired)
        {
            try { BeginInvoke(new Action<string>(AppendLog), value); }
            catch (InvalidOperationException) { }
            return;
        }
        log.AppendText(value + Environment.NewLine);
        log.SelectionStart = log.TextLength;
        log.ScrollToCaret();
    }

    private void Fail(string heading, string detail)
    {
        status.Text = heading;
        this.detail.Text = detail;
        AppendLog(detail);
        if (quitAfterReady) FinishWindow(1);
    }

    private void FinishWindow(int code)
    {
        if (IsDisposed || !IsHandleCreated) return;
        try
        {
            BeginInvoke(new Action(delegate
            {
                if (IsDisposed) return;
                Environment.ExitCode = code;
                allowClose = true;
                Close();
            }));
        }
        catch (InvalidOperationException) { }
    }

    private void OnFormClosing(object sender, FormClosingEventArgs eventArgs)
    {
        if (allowClose) return;
        eventArgs.Cancel = true;
        if (closeRequested) return;
        closeRequested = true;
        status.Text = "終了しています…";
        openButton.Enabled = false;
        if (child == null)
        {
            FinishWindow(seenReady ? 0 : 1);
            return;
        }
        try
        {
            if (child.HasExited)
            {
                FinishWindow(seenReady && child.ExitCode == 0 ? 0 : 1);
                return;
            }
            child.StandardInput.Close();
        }
        catch (InvalidOperationException)
        {
            FinishWindow(seenReady ? 0 : 1);
        }
        catch (IOException)
        {
            FinishWindow(seenReady ? 0 : 1);
        }
    }

    [STAThread]
    private static void Main(string[] args)
    {
        if (args.Length == 3 && args[0] == "--install")
        {
            try { CreateShortcut(args[1], args[2], null); }
            catch (Exception error)
            {
                Console.Error.WriteLine(error.Message);
                Environment.ExitCode = 1;
            }
            return;
        }
        if (args.Length == 4 && args[0] == "--install")
        {
            try { CreateShortcut(args[1], args[2], args[3]); }
            catch (Exception error)
            {
                Console.Error.WriteLine(error.Message);
                Environment.ExitCode = 1;
            }
            return;
        }
        if (args.Length == 3 && args[0] == "--remove-shortcut")
        {
            try { RemoveShortcut(args[1], args[2]); }
            catch (Exception error)
            {
                Console.Error.WriteLine(error.Message);
                Environment.ExitCode = 1;
            }
            return;
        }
        if (args.Length != 2)
        {
            MessageBox.Show("起動アプリの設定が正しくありません。", "AP 演習ノート");
            Environment.ExitCode = 1;
            return;
        }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new LauncherForm(args[0], args[1], Application.ExecutablePath));
    }
}
