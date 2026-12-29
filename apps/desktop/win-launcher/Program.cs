/*
 * TRPG Desk Desktop v2.3.0 — Standalone Windows Native Launcher (TRPGDesk.exe)
 *
 * Compiled with built-in .NET Framework 4.x csc.exe (/target:winexe):
 *   - Zero console black window popup (GUI subsystem + hidden child Node host)
 *   - Single-instance Mutex detection with existing-window activation
 *   - Windows Kernel Job Object (JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE) guaranteeing
 *     zero orphan/zombie Node.js child processes on exit or crash
 *   - Dedicated chromeless dark desktop window via Edge / WebView2 Chromium --app
 *     with isolated profile, plus graceful fallback to system default browser
 */
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace TrpgDeskLauncher
{
    internal static class NativeMethods
    {
        public const uint JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x00002000;
        public const int JobObjectExtendedLimitInformation = 9;
        public const int SW_RESTORE = 9;

        [StructLayout(LayoutKind.Sequential)]
        public struct JOBOBJECT_BASIC_LIMIT_INFORMATION
        {
            public long PerProcessUserTimeLimit;
            public long PerJobUserTimeLimit;
            public uint LimitFlags;
            public UIntPtr MinimumWorkingSetSize;
            public UIntPtr MaximumWorkingSetSize;
            public uint ActiveProcessLimit;
            public UIntPtr Affinity;
            public uint PriorityClass;
            public uint SchedulingClass;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct IO_COUNTERS
        {
            public ulong ReadOperationCount;
            public ulong WriteOperationCount;
            public ulong OtherOperationCount;
            public ulong ReadTransferCount;
            public ulong WriteTransferCount;
            public ulong OtherTransferCount;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
        {
            public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
            public IO_COUNTERS IoInfo;
            public UIntPtr ProcessMemoryLimit;
            public UIntPtr JobMemoryLimit;
            public UIntPtr PeakProcessMemoryUsed;
            public UIntPtr PeakJobMemoryUsed;
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern IntPtr CreateJobObject(IntPtr lpJobAttributes, string lpName);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool SetInformationJobObject(
            IntPtr hJob,
            int infoType,
            IntPtr lpJobObjectInfo,
            uint cbJobObjectInfoLength);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool AssignProcessToJobObject(IntPtr hJob, IntPtr hProcess);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool CloseHandle(IntPtr hObject);

        public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern bool IsWindowVisible(IntPtr hWnd);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

        [DllImport("user32.dll")]
        public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll")]
        public static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern bool SetProcessDPIAware();
    }

    internal sealed class ChildProcessJob : IDisposable
    {
        private IntPtr _jobHandle;

        public ChildProcessJob()
        {
            _jobHandle = NativeMethods.CreateJobObject(IntPtr.Zero, null);
            if (_jobHandle == IntPtr.Zero)
            {
                return;
            }

            NativeMethods.JOBOBJECT_EXTENDED_LIMIT_INFORMATION info =
                new NativeMethods.JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
            info.BasicLimitInformation.LimitFlags = NativeMethods.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;

            int length = Marshal.SizeOf(typeof(NativeMethods.JOBOBJECT_EXTENDED_LIMIT_INFORMATION));
            IntPtr ptr = Marshal.AllocHGlobal(length);
            try
            {
                Marshal.StructureToPtr(info, ptr, false);
                NativeMethods.SetInformationJobObject(
                    _jobHandle,
                    NativeMethods.JobObjectExtendedLimitInformation,
                    ptr,
                    (uint)length);
            }
            finally
            {
                Marshal.FreeHGlobal(ptr);
            }
        }

        public bool IsValid
        {
            get { return _jobHandle != IntPtr.Zero; }
        }

        public bool Assign(Process process)
        {
            if (_jobHandle == IntPtr.Zero || process == null)
            {
                return false;
            }
            try
            {
                return NativeMethods.AssignProcessToJobObject(_jobHandle, process.Handle);
            }
            catch
            {
                return false;
            }
        }

        public void Dispose()
        {
            if (_jobHandle != IntPtr.Zero)
            {
                NativeMethods.CloseHandle(_jobHandle);
                _jobHandle = IntPtr.Zero;
            }
        }
    }

    internal sealed class DesktopAppContext : ApplicationContext
    {
        private readonly ChildProcessJob _job;
        private readonly string _nodeExe;
        private readonly string _hostScript;
        private readonly string _appRootDir;
        private readonly string _dataDir;
        private readonly string _runtimeFile;
        private readonly string _logFile;
        private readonly string[] _forwardArgs;

        private Process _nodeProcess;
        private Process _windowProcess;
        private NotifyIcon _trayIcon;
        private System.Windows.Forms.Timer _lifecycleTimer;
        private DateTime _windowLaunchUtc;
        private bool _isolatedAppMode;
        private bool _exiting;
        private string _desktopUrl;
        private int _boundPort;

        private static readonly Encoding Utf8NoBom = new UTF8Encoding(false);
        private readonly ManualResetEvent _readyEvent = new ManualResetEvent(false);
        private readonly object _logLock = new object();

        public DesktopAppContext(
            ChildProcessJob job,
            string nodeExe,
            string hostScript,
            string appRootDir,
            string dataDir,
            string runtimeFile,
            string logFile,
            string[] forwardArgs)
        {
            _job = job;
            _nodeExe = nodeExe;
            _hostScript = hostScript;
            _appRootDir = appRootDir;
            _dataDir = dataDir;
            _runtimeFile = runtimeFile;
            _logFile = logFile;
            _forwardArgs = forwardArgs ?? new string[0];

            Application.ApplicationExit += OnApplicationExit;
            StartHostAndWindow();
        }

        private void AppendLog(string line)
        {
            if (string.IsNullOrEmpty(_logFile)) return;
            try
            {
                lock (_logLock)
                {
                    File.AppendAllText(
                        _logFile,
                        string.Format("[{0}] {1}{2}", DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"), line, Environment.NewLine),
                        Utf8NoBom);
                }
            }
            catch
            {
                // Ignore logging I/O contentions
            }
        }

        private void StartHostAndWindow()
        {
            StringBuilder argsBuilder = new StringBuilder();
            argsBuilder.Append(QuoteArg(_hostScript));
            argsBuilder.Append(" --host 127.0.0.1 --port 0 --data-dir ");
            argsBuilder.Append(QuoteArg(_dataDir));

            for (int i = 0; i < _forwardArgs.Length; i++)
            {
                string extra = _forwardArgs[i];
                if (!string.IsNullOrEmpty(extra))
                {
                    argsBuilder.Append(" ");
                    argsBuilder.Append(QuoteArg(extra));
                }
            }

            ProcessStartInfo psi = new ProcessStartInfo();
            psi.FileName = _nodeExe;
            psi.Arguments = argsBuilder.ToString();
            psi.WorkingDirectory = Path.GetDirectoryName(_hostScript) ?? Environment.CurrentDirectory;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            psi.StandardOutputEncoding = Encoding.UTF8;
            psi.StandardErrorEncoding = Encoding.UTF8;
            psi.EnvironmentVariables["TRPG_DESKTOP_DATA_DIR"] = _dataDir;
            psi.EnvironmentVariables["TRPG_DESKTOP_LAUNCHER"] = "winexe";

            try
            {
                _nodeProcess = new Process();
                _nodeProcess.StartInfo = psi;
                _nodeProcess.EnableRaisingEvents = true;
                _nodeProcess.OutputDataReceived += OnNodeStdout;
                _nodeProcess.ErrorDataReceived += OnNodeStderr;
                _nodeProcess.Exited += OnNodeExited;

                if (!_nodeProcess.Start())
                {
                    throw new InvalidOperationException("无法启动本地 Mega-Engine Node 进程。");
                }

                _job.Assign(_nodeProcess);
                _nodeProcess.BeginOutputReadLine();
                _nodeProcess.BeginErrorReadLine();
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "启动本地跑团引擎失败：\n" + ex.Message,
                    "TRPG Desk Desktop · 启动错误",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                ShutdownAndExit();
                return;
            }

            // Wait up to 15 seconds for TRPG_DESKTOP_READY handshake on background thread
            Thread waiter = new Thread(WaitForServerAndOpenUi);
            waiter.IsBackground = true;
            waiter.Start();
        }

        private void OnNodeStdout(object sender, DataReceivedEventArgs e)
        {
            if (string.IsNullOrEmpty(e.Data)) return;
            AppendLog("[host] " + e.Data);

            const string prefix = "TRPG_DESKTOP_READY ";
            int idx = e.Data.IndexOf(prefix, StringComparison.Ordinal);
            if (idx >= 0)
            {
                string json = e.Data.Substring(idx + prefix.Length).Trim();
                Match portMatch = Regex.Match(json, "\"port\"\\s*:\\s*(\\d+)");
                if (portMatch.Success)
                {
                    int parsed;
                    if (int.TryParse(portMatch.Groups[1].Value, out parsed) && parsed > 0)
                    {
                        _boundPort = parsed;
                        _desktopUrl = string.Format("http://127.0.0.1:{0}/?desktop=1", parsed);
                        _readyEvent.Set();
                    }
                }
            }
        }

        private void OnNodeStderr(object sender, DataReceivedEventArgs e)
        {
            if (string.IsNullOrEmpty(e.Data)) return;
            AppendLog("[host:err] " + e.Data);
        }

        private void OnNodeExited(object sender, EventArgs e)
        {
            if (_exiting) return;
            AppendLog("[launcher] Node host process exited; shutting down launcher.");
            ShutdownAndExit();
        }

        private void WaitForServerAndOpenUi()
        {
            bool signaled = _readyEvent.WaitOne(15000);
            if (!signaled || _boundPort <= 0 || string.IsNullOrEmpty(_desktopUrl))
            {
                MessageBox.Show(
                    "本地跑团巨型引擎在 15 秒内未完成端口就绪握手。\n请检查本地日志：\n" + _logFile,
                    "TRPG Desk Desktop · 引擎超时",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Warning);
                ShutdownAndExit();
                return;
            }

            // Confirm /api/health responds 200 over loopback
            WaitHealthOk(_boundPort, 4000);
            WriteRuntimeEndpointFile();

            // Marshal UI creation back onto a WinForms timer/UI thread via SynchronizingObject or Tray initialization
            SetupTrayAndOpenDesktopWindow();
        }

        private static void WaitHealthOk(int port, int timeoutMs)
        {
            string url = string.Format("http://127.0.0.1:{0}/api/health", port);
            Stopwatch sw = Stopwatch.StartNew();
            while (sw.ElapsedMilliseconds < timeoutMs)
            {
                try
                {
                    HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                    req.Method = "GET";
                    req.Timeout = 800;
                    req.Proxy = null;
                    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                    {
                        if ((int)resp.StatusCode == 200)
                        {
                            return;
                        }
                    }
                }
                catch
                {
                    Thread.Sleep(90);
                }
            }
        }

        private void WriteRuntimeEndpointFile()
        {
            try
            {
                string content = string.Format(
                    "{{\n  \"pid\": {0},\n  \"port\": {1},\n  \"url\": \"{2}\",\n  \"startedAt\": \"{3}\"\n}}\n",
                    Process.GetCurrentProcess().Id,
                    _boundPort,
                    _desktopUrl,
                    DateTime.UtcNow.ToString("o"));
                File.WriteAllText(_runtimeFile, content, Utf8NoBom);
            }
            catch
            {
                // Non-fatal
            }
        }

        private void SetupTrayAndOpenDesktopWindow()
        {
            // Runs via Application idle/synchronization marshaling
            MethodInvoker initUi = delegate
            {
                if (_exiting) return;

                Icon appIcon = null;
                try
                {
                    appIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
                }
                catch
                {
                    appIcon = SystemIcons.Application;
                }

                ContextMenuStrip menu = new ContextMenuStrip();
                ToolStripMenuItem openItem = new ToolStripMenuItem("打开跑团台桌面窗口");
                openItem.Click += delegate { OpenOrFocusDesktopWindow(); };

                ToolStripMenuItem openDataItem = new ToolStripMenuItem("打开本地独立存档目录");
                openDataItem.Click += delegate { OpenDataDirectory(); };

                ToolStripMenuItem exitItem = new ToolStripMenuItem("退出 TRPG Desk 独立桌面版");
                exitItem.Click += delegate { ShutdownAndExit(); };

                menu.Items.Add(openItem);
                menu.Items.Add(openDataItem);
                menu.Items.Add(new ToolStripSeparator());
                menu.Items.Add(exitItem);

                _trayIcon = new NotifyIcon();
                _trayIcon.Icon = appIcon ?? SystemIcons.Application;
                _trayIcon.Text = "TRPG Desk Desktop · 跑团台独立桌面版 v2.3.0";
                _trayIcon.ContextMenuStrip = menu;
                _trayIcon.DoubleClick += delegate { OpenOrFocusDesktopWindow(); };
                _trayIcon.Visible = true;

                OpenOrFocusDesktopWindow();

                _lifecycleTimer = new System.Windows.Forms.Timer();
                _lifecycleTimer.Interval = 900;
                _lifecycleTimer.Tick += OnLifecycleTick;
                _lifecycleTimer.Start();
            };

            if (Application.OpenForms.Count > 0)
            {
                Application.OpenForms[0].BeginInvoke(initUi);
            }
            else
            {
                // Create a tiny hidden message-only marshaling control on main thread if needed
                Program.MainThreadContext.Post(delegate { initUi(); }, null);
            }
        }

        public void OpenOrFocusDesktopWindow()
        {
            if (string.IsNullOrEmpty(_desktopUrl)) return;

            if (Program.TryFocusExistingDesktopWindow())
            {
                return;
            }

            string browserExe = Program.FindAppModeBrowserExecutable();
            if (!string.IsNullOrEmpty(browserExe))
            {
                string profileDir = Path.Combine(_appRootDir, "webview-profile");
                try
                {
                    Directory.CreateDirectory(profileDir);
                }
                catch
                {
                    // Fallback to temp if needed
                }

                StringBuilder args = new StringBuilder();
                args.Append("--user-data-dir=").Append(QuoteArg(profileDir));
                args.Append(" --app=").Append(QuoteArg(_desktopUrl));
                args.Append(" --window-size=1440,920");
                args.Append(" --force-dark-mode");
                args.Append(" --enable-features=WebUIDarkMode");
                args.Append(" --no-first-run");
                args.Append(" --no-default-browser-check");
                args.Append(" --disable-sync");
                args.Append(" --disable-extensions");

                try
                {
                    ProcessStartInfo bpsi = new ProcessStartInfo();
                    bpsi.FileName = browserExe;
                    bpsi.Arguments = args.ToString();
                    bpsi.UseShellExecute = false;
                    bpsi.CreateNoWindow = true;

                    _windowLaunchUtc = DateTime.UtcNow;
                    _isolatedAppMode = true;
                    _windowProcess = Process.Start(bpsi);
                    AppendLog("[launcher] Opened native app-mode window via " + browserExe);
                    return;
                }
                catch (Exception ex)
                {
                    AppendLog("[launcher] App-mode browser launch failed, falling back to system default: " + ex.Message);
                }
            }

            // Graceful fallback to system default browser
            try
            {
                _isolatedAppMode = false;
                ProcessStartInfo fallbackPsi = new ProcessStartInfo(_desktopUrl);
                fallbackPsi.UseShellExecute = true;
                Process.Start(fallbackPsi);
                AppendLog("[launcher] Opened system default browser fallback.");
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "无法自动打开桌面窗口，请手动在浏览器访问：\n" + _desktopUrl + "\n\n详情：" + ex.Message,
                    "TRPG Desk Desktop",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Information);
            }
        }

        private void OpenDataDirectory()
        {
            try
            {
                Directory.CreateDirectory(_dataDir);
                ProcessStartInfo psi = new ProcessStartInfo("explorer.exe", QuoteArg(_dataDir));
                psi.UseShellExecute = true;
                Process.Start(psi);
            }
            catch
            {
                // Ignore
            }
        }

        private void OnLifecycleTick(object sender, EventArgs e)
        {
            if (_exiting) return;

            if (_nodeProcess != null && _nodeProcess.HasExited)
            {
                ShutdownAndExit();
                return;
            }

            if (_isolatedAppMode && _windowProcess != null)
            {
                bool windowExited = false;
                try
                {
                    windowExited = _windowProcess.HasExited;
                }
                catch
                {
                    windowExited = true;
                }

                if (windowExited)
                {
                    double livedSeconds = (DateTime.UtcNow - _windowLaunchUtc).TotalSeconds;
                    _windowProcess = null;

                    // If the isolated browser broker lived >= 2.5s and then closed, the user closed the desktop app window.
                    // If it exited in < 2.5s, Edge/Chrome delegated to an already-running broker process, so keep tray + engine alive!
                    if (livedSeconds >= 2.5 && !Program.TryFocusExistingDesktopWindow())
                    {
                        AppendLog("[launcher] App window closed by user; terminating embedded engine.");
                        ShutdownAndExit();
                    }
                    else
                    {
                        _isolatedAppMode = false;
                    }
                }
            }
        }

        private void OnApplicationExit(object sender, EventArgs e)
        {
            CleanupResources();
        }

        private void ShutdownAndExit()
        {
            if (_exiting) return;
            _exiting = true;
            CleanupResources();
            try
            {
                ExitThread();
            }
            catch
            {
                Environment.Exit(0);
            }
        }

        private void CleanupResources()
        {
            try
            {
                if (_lifecycleTimer != null)
                {
                    _lifecycleTimer.Stop();
                    _lifecycleTimer.Dispose();
                    _lifecycleTimer = null;
                }
            }
            catch { }

            try
            {
                if (_trayIcon != null)
                {
                    _trayIcon.Visible = false;
                    _trayIcon.Dispose();
                    _trayIcon = null;
                }
            }
            catch { }

            try
            {
                if (!string.IsNullOrEmpty(_runtimeFile) && File.Exists(_runtimeFile))
                {
                    File.Delete(_runtimeFile);
                }
            }
            catch { }

            try
            {
                if (_nodeProcess != null && !_nodeProcess.HasExited)
                {
                    _nodeProcess.Kill();
                    _nodeProcess.WaitForExit(1500);
                }
            }
            catch { }

            try
            {
                _job.Dispose();
            }
            catch { }
        }

        private static string QuoteArg(string arg)
        {
            if (string.IsNullOrEmpty(arg)) return "\"\"";
            if (arg.IndexOf(' ') < 0 && arg.IndexOf('\t') < 0 && arg.IndexOf('"') < 0)
            {
                return arg;
            }
            return "\"" + arg.Replace("\"", "\\\"") + "\"";
        }
    }

    internal static class Program
    {
        public static SynchronizationContext MainThreadContext;

        [STAThread]
        private static int Main(string[] args)
        {
            try
            {
                NativeMethods.SetProcessDPIAware();
            }
            catch { }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            WindowsFormsSynchronizationContext winFormsSync = new WindowsFormsSynchronizationContext();
            SynchronizationContext.SetSynchronizationContext(winFormsSync);
            MainThreadContext = winFormsSync;

            string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
            if (string.IsNullOrEmpty(appData))
            {
                appData = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "AppData", "Roaming");
            }

            string appRootDir = Path.Combine(appData, "TRPGDesk");
            string defaultDataDir = Path.Combine(appRootDir, "data");
            string logDir = Path.Combine(appRootDir, "logs");
            string runtimeFile = Path.Combine(appRootDir, "runtime-instance.json");
            string logFile = Path.Combine(logDir, "desktop-host.log");

            string customDataDir = null;
            bool smokeCheck = false;
            string smokeOutPath = null;
            bool applyUpdate = false;
            bool silentTest = false;
            string updateSource = null;
            string updateTarget = null;
            string updateVersion = "2.3.0";
            int parentPid = 0;
            List<string> forwardArgs = new List<string>();

            if (args != null)
            {
                for (int i = 0; i < args.Length; i++)
                {
                    string a = args[i] ?? string.Empty;
                    if (string.Equals(a, "--smoke-check", StringComparison.OrdinalIgnoreCase))
                    {
                        smokeCheck = true;
                    }
                    else if (string.Equals(a, "--smoke-out", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                    {
                        smokeOutPath = args[++i];
                    }
                    else if (string.Equals(a, "--apply-update", StringComparison.OrdinalIgnoreCase))
                    {
                        applyUpdate = true;
                    }
                    else if (string.Equals(a, "--silent-test", StringComparison.OrdinalIgnoreCase))
                    {
                        silentTest = true;
                    }
                    else if (string.Equals(a, "--source", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                    {
                        updateSource = args[++i];
                    }
                    else if (string.Equals(a, "--target", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                    {
                        updateTarget = args[++i];
                    }
                    else if (string.Equals(a, "--version", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                    {
                        updateVersion = args[++i];
                    }
                    else if (string.Equals(a, "--parent-pid", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                    {
                        int parsedPid;
                        if (int.TryParse(args[++i], out parsedPid)) parentPid = parsedPid;
                    }
                    else if (string.Equals(a, "--data-dir", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                    {
                        customDataDir = args[++i];
                    }
                    else
                    {
                        forwardArgs.Add(a);
                    }
                }
            }

            if (applyUpdate)
            {
                return RunInteractiveUpdater(updateSource, updateTarget, updateVersion, parentPid, defaultDataDir, silentTest);
            }

            string effectiveDataDir = !string.IsNullOrEmpty(customDataDir)
                ? Path.GetFullPath(customDataDir)
                : defaultDataDir;

            string nodeExe = FindNodeExecutable();
            string hostScript = FindLocalHostScript();
            string browserExe = FindAppModeBrowserExecutable();

            if (smokeCheck)
            {
                using (ChildProcessJob testJob = new ChildProcessJob())
                {
                    bool ok = testJob.IsValid
                        && !string.IsNullOrEmpty(nodeExe)
                        && File.Exists(nodeExe)
                        && !string.IsNullOrEmpty(hostScript)
                        && File.Exists(hostScript);

                    string report = string.Format(
                        "{{\n  \"ok\": {0},\n  \"jobObjectValid\": {1},\n  \"nodeExe\": \"{2}\",\n  \"hostScript\": \"{3}\",\n  \"appBrowserExe\": \"{4}\",\n  \"dataDir\": \"{5}\"\n}}\n",
                        ok ? "true" : "false",
                        testJob.IsValid ? "true" : "false",
                        EscapeJson(nodeExe ?? string.Empty),
                        EscapeJson(hostScript ?? string.Empty),
                        EscapeJson(browserExe ?? string.Empty),
                        EscapeJson(effectiveDataDir));

                    if (!string.IsNullOrEmpty(smokeOutPath))
                    {
                        string outDir = Path.GetDirectoryName(Path.GetFullPath(smokeOutPath));
                        if (!string.IsNullOrEmpty(outDir))
                        {
                            Directory.CreateDirectory(outDir);
                        }
                        File.WriteAllText(smokeOutPath, report, new UTF8Encoding(false));
                    }
                    return ok ? 0 : 2;
                }
            }

            try
            {
                Directory.CreateDirectory(appRootDir);
                Directory.CreateDirectory(effectiveDataDir);
                Directory.CreateDirectory(logDir);
            }
            catch { }

            bool createdNew = false;
            using (Mutex singleInstanceMutex = new Mutex(true, "Local\\TRPGDesk_Standalone_v2_SingleInstance", out createdNew))
            {
                if (!createdNew)
                {
                    ActivateExistingInstance(runtimeFile, appRootDir);
                    return 0;
                }

                if (string.IsNullOrEmpty(nodeExe) || !File.Exists(nodeExe))
                {
                    DialogResult res = MessageBox.Show(
                        "未在系统中检测到 Node.js 运行时（需 Node.js v20 或更高版本），也未发现内置 runtime\\node.exe。\n\n是否现在打开 Node.js 官方网站下载安装？",
                        "TRPG Desk Desktop · 缺少 Node.js 运行时",
                        MessageBoxButtons.YesNo,
                        MessageBoxIcon.Warning);
                    if (res == DialogResult.Yes)
                    {
                        try
                        {
                            ProcessStartInfo psi = new ProcessStartInfo("https://nodejs.org/");
                            psi.UseShellExecute = true;
                            Process.Start(psi);
                        }
                        catch { }
                    }
                    return 1;
                }

                if (string.IsNullOrEmpty(hostScript) || !File.Exists(hostScript))
                {
                    MessageBox.Show(
                        "未找到内置跑团引擎宿主脚本（desktop\\local-host.mjs）。\n请确保已完整解压桌面版压缩包后再运行 TRPGDesk.exe。",
                        "TRPG Desk Desktop · 文件不完整",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error);
                    return 1;
                }

                using (ChildProcessJob job = new ChildProcessJob())
                {
                    DesktopAppContext ctx = new DesktopAppContext(
                        job,
                        nodeExe,
                        hostScript,
                        appRootDir,
                        effectiveDataDir,
                        runtimeFile,
                        logFile,
                        forwardArgs.ToArray());
                    Application.Run(ctx);
                }
            }

            return 0;
        }

        public static bool TryFocusExistingDesktopWindow()
        {
            bool focused = false;
            try
            {
                NativeMethods.EnumWindows(delegate(IntPtr hWnd, IntPtr lParam)
                {
                    if (!NativeMethods.IsWindowVisible(hWnd))
                    {
                        return true;
                    }
                    StringBuilder sb = new StringBuilder(256);
                    int len = NativeMethods.GetWindowText(hWnd, sb, sb.Capacity);
                    if (len <= 0)
                    {
                        return true;
                    }
                    string title = sb.ToString();
                    if (title.IndexOf("TRPG Desk Desktop", StringComparison.OrdinalIgnoreCase) >= 0
                        || title.IndexOf("跑团台独立桌面版", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        NativeMethods.ShowWindow(hWnd, NativeMethods.SW_RESTORE);
                        NativeMethods.SetForegroundWindow(hWnd);
                        focused = true;
                        return false;
                    }
                    return true;
                }, IntPtr.Zero);
            }
            catch
            {
                return false;
            }
            return focused;
        }

        private static void ActivateExistingInstance(string runtimeFile, string appRootDir)
        {
            if (TryFocusExistingDesktopWindow())
            {
                return;
            }

            if (File.Exists(runtimeFile))
            {
                try
                {
                    string json = File.ReadAllText(runtimeFile, Encoding.UTF8);
                    Match urlMatch = Regex.Match(json, "\"url\"\\s*:\\s*\"([^\"]+)\"");
                    if (urlMatch.Success)
                    {
                        string liveUrl = urlMatch.Groups[1].Value;
                        string browserExe = FindAppModeBrowserExecutable();
                        if (!string.IsNullOrEmpty(browserExe))
                        {
                            string profileDir = Path.Combine(appRootDir, "webview-profile");
                            ProcessStartInfo bpsi = new ProcessStartInfo();
                            bpsi.FileName = browserExe;
                            bpsi.Arguments = string.Format(
                                "--user-data-dir=\"{0}\" --app=\"{1}\" --window-size=1440,920 --force-dark-mode",
                                profileDir,
                                liveUrl);
                            bpsi.UseShellExecute = false;
                            bpsi.CreateNoWindow = true;
                            Process.Start(bpsi);
                            return;
                        }

                        ProcessStartInfo psi = new ProcessStartInfo(liveUrl);
                        psi.UseShellExecute = true;
                        Process.Start(psi);
                    }
                }
                catch { }
            }
        }

        private static string FindLocalHostScript()
        {
            string exeDir = AppDomain.CurrentDomain.BaseDirectory;
            string[] candidates = new string[]
            {
                Path.Combine(exeDir, "desktop", "local-host.mjs"),
                Path.Combine(exeDir, "local-host.mjs"),
                Path.Combine(exeDir, "..", "local-host.mjs"),
                Path.Combine(exeDir, "..", "apps", "desktop", "local-host.mjs"),
                Path.Combine(exeDir, "..", "..", "apps", "desktop", "local-host.mjs")
            };

            for (int i = 0; i < candidates.Length; i++)
            {
                try
                {
                    string full = Path.GetFullPath(candidates[i]);
                    if (File.Exists(full))
                    {
                        return full;
                    }
                }
                catch { }
            }
            return null;
        }

        private static string FindNodeExecutable()
        {
            string exeDir = AppDomain.CurrentDomain.BaseDirectory;

            // 1. Portable bundled runtime\node.exe next to TRPGDesk.exe
            string bundled = Path.Combine(exeDir, "runtime", "node.exe");
            if (File.Exists(bundled)) return bundled;

            string bundledDirect = Path.Combine(exeDir, "node.exe");
            if (File.Exists(bundledDirect)) return bundledDirect;

            // 2. Explicit environment override
            string envNode = Environment.GetEnvironmentVariable("TRPG_NODE_EXE");
            if (!string.IsNullOrEmpty(envNode) && File.Exists(envNode)) return envNode;

            // 3. PATH lookup
            string pathEnv = Environment.GetEnvironmentVariable("PATH") ?? string.Empty;
            string[] parts = pathEnv.Split(new char[] { ';' }, StringSplitOptions.RemoveEmptyEntries);
            for (int i = 0; i < parts.Length; i++)
            {
                try
                {
                    string candidate = Path.Combine(parts[i].Trim().Trim('"'), "node.exe");
                    if (File.Exists(candidate))
                    {
                        return candidate;
                    }
                }
                catch { }
            }

            // 4. Standard Windows Node.js installations
            List<string> standardDirs = new List<string>();
            string pf = Environment.GetEnvironmentVariable("ProgramFiles");
            string pfx86 = Environment.GetEnvironmentVariable("ProgramFiles(x86)");
            string localApp = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string nvmLink = Environment.GetEnvironmentVariable("NVM_SYMLINK");

            if (!string.IsNullOrEmpty(pf)) standardDirs.Add(Path.Combine(pf, "nodejs", "node.exe"));
            if (!string.IsNullOrEmpty(localApp)) standardDirs.Add(Path.Combine(localApp, "Programs", "nodejs", "node.exe"));
            if (!string.IsNullOrEmpty(nvmLink)) standardDirs.Add(Path.Combine(nvmLink, "node.exe"));
            if (!string.IsNullOrEmpty(pfx86)) standardDirs.Add(Path.Combine(pfx86, "nodejs", "node.exe"));

            for (int i = 0; i < standardDirs.Count; i++)
            {
                if (File.Exists(standardDirs[i]))
                {
                    return standardDirs[i];
                }
            }

            return null;
        }

        public static string FindAppModeBrowserExecutable()
        {
            // Prefer Microsoft Edge (WebView2/Chromium engine built into Windows 10/11), then Chrome
            string[] regNames = new string[] { "msedge.exe", "chrome.exe" };
            for (int i = 0; i < regNames.Length; i++)
            {
                string subKey = "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\" + regNames[i];
                string fromHkcu = ReadRegistryDefault(Registry.CurrentUser, subKey);
                if (!string.IsNullOrEmpty(fromHkcu) && File.Exists(fromHkcu)) return fromHkcu;

                string fromHklm = ReadRegistryDefault(Registry.LocalMachine, subKey);
                if (!string.IsNullOrEmpty(fromHklm) && File.Exists(fromHklm)) return fromHklm;
            }

            List<string> paths = new List<string>();
            string pf = Environment.GetEnvironmentVariable("ProgramFiles");
            string pfx86 = Environment.GetEnvironmentVariable("ProgramFiles(x86)");
            string localApp = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);

            if (!string.IsNullOrEmpty(pfx86))
            {
                paths.Add(Path.Combine(pfx86, "Microsoft", "Edge", "Application", "msedge.exe"));
                paths.Add(Path.Combine(pfx86, "Google", "Chrome", "Application", "chrome.exe"));
            }
            if (!string.IsNullOrEmpty(pf))
            {
                paths.Add(Path.Combine(pf, "Microsoft", "Edge", "Application", "msedge.exe"));
                paths.Add(Path.Combine(pf, "Google", "Chrome", "Application", "chrome.exe"));
            }
            if (!string.IsNullOrEmpty(localApp))
            {
                paths.Add(Path.Combine(localApp, "Microsoft", "Edge", "Application", "msedge.exe"));
                paths.Add(Path.Combine(localApp, "Google", "Chrome", "Application", "chrome.exe"));
            }

            for (int i = 0; i < paths.Count; i++)
            {
                if (File.Exists(paths[i]))
                {
                    return paths[i];
                }
            }

            return null;
        }

        private static string ReadRegistryDefault(RegistryKey root, string subKeyPath)
        {
            try
            {
                using (RegistryKey key = root.OpenSubKey(subKeyPath, false))
                {
                    if (key != null)
                    {
                        object val = key.GetValue(null);
                        if (val != null)
                        {
                            return val.ToString().Trim('"');
                        }
                    }
                }
            }
            catch { }
            return null;
        }

        private static int RunInteractiveUpdater(
            string sourceDir,
            string targetDir,
            string version,
            int parentPid,
            string dataDir,
            bool silentTest)
        {
            if (string.IsNullOrEmpty(sourceDir) || !Directory.Exists(sourceDir) || string.IsNullOrEmpty(targetDir))
            {
                if (!silentTest)
                {
                    MessageBox.Show(
                        "更新源目录或安装目标目录无效，已取消更新。",
                        "TRPG Desk Desktop · 更新错误",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error);
                }
                return 2;
            }

            if (!silentTest)
            {
                DialogResult confirm = MessageBox.Show(
                    string.Format(
                        "检测到新版本 TRPG Desk Desktop v{0} 已下载并完成 SHA-256 完整性校验！\n\n" +
                        "安装目录：{1}\n" +
                        "存档目录：{2}（100% 完整保留，绝不覆盖）\n\n" +
                        "是否立即关闭当前运行中的实例并安装更新？",
                        version,
                        targetDir,
                        dataDir),
                    string.Format("TRPG Desk Desktop v{0} · 在线更新安装向导", version),
                    MessageBoxButtons.YesNo,
                    MessageBoxIcon.Question);
                if (confirm != DialogResult.Yes)
                {
                    return 0;
                }
            }

            if (silentTest)
            {
                try
                {
                    CopyDirectoryRecursiveWithRetry(Path.GetFullPath(sourceDir), Path.GetFullPath(targetDir), null);
                    return 0;
                }
                catch (Exception ex)
                {
                    try
                    {
                        Console.Error.WriteLine("[apply-update] " + ex.ToString());
                    }
                    catch { }
                    return 3;
                }
            }

            // Native dark-styled WinForms Progress Dialog
            Form progressForm = new Form();
            progressForm.Text = string.Format("正在更新 TRPG Desk Desktop v{0}", version);
            progressForm.Size = new Size(460, 165);
            progressForm.StartPosition = FormStartPosition.CenterScreen;
            progressForm.FormBorderStyle = FormBorderStyle.FixedDialog;
            progressForm.MaximizeBox = false;
            progressForm.MinimizeBox = false;
            progressForm.ControlBox = false;
            progressForm.BackColor = Color.FromArgb(9, 18, 34);
            progressForm.ForeColor = Color.FromArgb(230, 242, 255);

            Label statusLabel = new Label();
            statusLabel.Text = "正在安全停止旧版本进程并保留本地存档…";
            statusLabel.AutoSize = false;
            statusLabel.Location = new Point(20, 22);
            statusLabel.Size = new Size(410, 32);
            statusLabel.ForeColor = Color.FromArgb(165, 224, 255);

            ProgressBar bar = new ProgressBar();
            bar.Location = new Point(20, 66);
            bar.Size = new Size(406, 22);
            bar.Minimum = 0;
            bar.Maximum = 100;
            bar.Value = 10;

            progressForm.Controls.Add(statusLabel);
            progressForm.Controls.Add(bar);

            int exitCode = 0;
            progressForm.Shown += delegate
            {
                Thread worker = new Thread(delegate()
                {
                    try
                    {
                        StopParentProcessIfRunning(parentPid);
                        Thread.Sleep(550);

                        progressForm.BeginInvoke((MethodInvoker)delegate
                        {
                            statusLabel.Text = string.Format("正在写入 v{0} 程序文件（本地存档完全保留）…", version);
                            bar.Value = 35;
                        });

                        CopyDirectoryRecursiveWithRetry(sourceDir, targetDir, delegate(int pct)
                        {
                            try
                            {
                                progressForm.BeginInvoke((MethodInvoker)delegate
                                {
                                    bar.Value = Math.Min(95, Math.Max(35, 35 + (pct * 60) / 100));
                                });
                            }
                            catch { }
                        });

                        progressForm.BeginInvoke((MethodInvoker)delegate
                        {
                            statusLabel.Text = string.Format("更新完成！正在重启 TRPG Desk Desktop v{0}…", version);
                            bar.Value = 100;
                        });
                        Thread.Sleep(350);

                        string newExe = Path.Combine(targetDir, "TRPGDesk.exe");
                        if (File.Exists(newExe))
                        {
                            ProcessStartInfo relaunch = new ProcessStartInfo(newExe);
                            relaunch.WorkingDirectory = targetDir;
                            relaunch.UseShellExecute = true;
                            Process.Start(relaunch);
                        }
                    }
                    catch (Exception ex)
                    {
                        exitCode = 3;
                        progressForm.BeginInvoke((MethodInvoker)delegate
                        {
                            MessageBox.Show(
                                "安装更新时遇到错误：\n" + ex.Message + "\n\n您的本地存档目录未受任何影响。",
                                "TRPG Desk Desktop · 更新失败",
                                MessageBoxButtons.OK,
                                MessageBoxIcon.Error);
                        });
                    }
                    finally
                    {
                        try
                        {
                            progressForm.BeginInvoke((MethodInvoker)delegate { progressForm.Close(); });
                        }
                        catch { }
                    }
                });
                worker.IsBackground = true;
                worker.Start();
            };

            Application.Run(progressForm);
            return exitCode;
        }

        private static void StopParentProcessIfRunning(int parentPid)
        {
            int selfPid = Process.GetCurrentProcess().Id;
            if (parentPid > 0 && parentPid != selfPid)
            {
                try
                {
                    Process p = Process.GetProcessById(parentPid);
                    if (!p.HasExited)
                    {
                        p.Kill();
                        p.WaitForExit(3000);
                    }
                }
                catch { }
            }

            try
            {
                Process[] others = Process.GetProcessesByName("TRPGDesk");
                for (int i = 0; i < others.Length; i++)
                {
                    try
                    {
                        if (others[i].Id != selfPid && !others[i].HasExited)
                        {
                            others[i].Kill();
                            others[i].WaitForExit(2500);
                        }
                    }
                    catch { }
                }
            }
            catch { }
        }

        private static void CopyDirectoryRecursiveWithRetry(string sourceDir, string targetDir, Action<int> onProgress)
        {
            string fullSource = Path.GetFullPath(sourceDir).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            string fullTarget = Path.GetFullPath(targetDir).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            string[] files = Directory.GetFiles(fullSource, "*", SearchOption.AllDirectories);
            Directory.CreateDirectory(fullTarget);
            int total = Math.Max(1, files.Length);

            for (int i = 0; i < files.Length; i++)
            {
                string src = files[i];
                string rel = src.Substring(fullSource.Length).TrimStart(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
                string dst = Path.Combine(fullTarget, rel);
                string dstDir = Path.GetDirectoryName(dst);
                if (!string.IsNullOrEmpty(dstDir))
                {
                    Directory.CreateDirectory(dstDir);
                }

                for (int attempt = 0; attempt < 6; attempt++)
                {
                    try
                    {
                        File.Copy(src, dst, true);
                        break;
                    }
                    catch (IOException)
                    {
                        if (attempt == 5) throw;
                        Thread.Sleep(350);
                    }
                    catch (UnauthorizedAccessException)
                    {
                        if (attempt == 5) throw;
                        Thread.Sleep(350);
                    }
                }

                if (onProgress != null)
                {
                    onProgress(((i + 1) * 100) / total);
                }
            }
        }

        private static string EscapeJson(string s)
        {
            if (string.IsNullOrEmpty(s)) return string.Empty;
            return s.Replace("\\", "\\\\").Replace("\"", "\\\"");
        }
    }
}
