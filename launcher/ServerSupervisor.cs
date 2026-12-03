using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using Microsoft.Win32;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;

namespace LocalServer;

public sealed class ServerSupervisor : IDisposable
{
    private static readonly Lazy<ServerSupervisor> _instance = new(() => new ServerSupervisor());
    public static ServerSupervisor Instance => _instance.Value;

    private Process? _serverProcess;
    private JobObject? _jobObject;
    private readonly object _lock = new();

    public bool IsRunning => _serverProcess != null && !_serverProcess.HasExited;
    public int? CurrentPid => IsRunning ? _serverProcess?.Id : null;
    public bool IsAttached { get; private set; }

    public string? LastResolvedServerDir { get; private set; }
    public string? CustomServerDir { get; set; }
    public Uri ConsoleBaseUri { get; private set; } = new("http://127.0.0.1");

    public event Action<string>? LogReceived;
    public event Action<bool>? StateChanged;

    private ServerSupervisor()
    {
        try
        {
            // 构造 JobObject，killOnClose 为 false，由上层生命周期策略按需管理
            _jobObject = new JobObject(killOnClose: false);
        }
        catch (Exception ex)
        {
            Debug.WriteLine($"[JobObject Init Warning] {ex.Message}");
        }
    }

    public string FindPythonPath()
    {
        // 1. 优先查找应用目录下的独立嵌入式运行时 (便携/安装包优先)
        string appBase = AppDomain.CurrentDomain.BaseDirectory;
        string[] bundledCandidates = [
            Path.Combine(appBase, "runtime", "python", "python.exe"),
            Path.Combine(appBase, "runtime", "python.exe"),
            Path.Combine(appBase, "python", "python.exe"),
            Path.Combine(appBase, "python_embed", "python.exe")
        ];

        foreach (var candidate in bundledCandidates)
        {
            if (File.Exists(candidate))
            {
                return candidate;
            }
        }

        // 便携版随附 Python 3.14，开发环境优先使用在本机注册的同版解释器。
        var standardCandidates = new List<string>();
        try
        {
            using var machine = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64);
            using var installPath = machine.OpenSubKey(@"SOFTWARE\Python\PythonCore\3.14\InstallPath");
            string? executablePath = installPath?.GetValue("ExecutablePath") as string;
            string? installDirectory = installPath?.GetValue(null) as string;
            if (!string.IsNullOrWhiteSpace(executablePath))
                standardCandidates.Add(Environment.ExpandEnvironmentVariables(executablePath.Trim('"')));
            if (!string.IsNullOrWhiteSpace(installDirectory))
                standardCandidates.Add(Path.Combine(Environment.ExpandEnvironmentVariables(installDirectory.Trim('"')), "python.exe"));
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException
            or System.Security.SecurityException or ArgumentException)
        {
            Debug.WriteLine($"[Python] 无法读取系统安装记录：{error.Message}");
        }

        string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        standardCandidates.AddRange((string[])[
            Path.Combine(localAppData, "Python", "bin", "python.exe"),
            Path.Combine(localAppData, "Programs", "Python", "Python314", "python.exe"),
            Path.Combine(localAppData, "Programs", "Python", "Python313", "python.exe"),
            Path.Combine(localAppData, "Programs", "Python", "Python312", "python.exe"),
            Path.Combine(localAppData, "Programs", "Python", "Python311", "python.exe"),
            Path.Combine(localAppData, "Programs", "Python", "Python310", "python.exe"),
            @"C:\Program Files\Python314\python.exe",
            @"C:\Program Files\Python313\python.exe",
            @"C:\Program Files\Python312\python.exe",
            @"C:\Program Files\Python311\python.exe",
            @"C:\Program Files\Python310\python.exe"
        ]);

        foreach (var candidate in standardCandidates)
        {
            if (Path.IsPathFullyQualified(candidate) && File.Exists(candidate))
            {
                try
                {
                    if (new FileInfo(candidate).Length > 0)
                        return candidate;
                }
                catch { }
            }
        }

        // 3. 查找环境变量中的 python (严格过滤 WindowsApps 假别名与空文件)
        string? envPath = Environment.GetEnvironmentVariable("PATH");
        if (!string.IsNullOrEmpty(envPath))
        {
            foreach (string p in envPath.Split(Path.PathSeparator))
            {
                string dirTrimmed = p.Trim();
                if (dirTrimmed.Contains("WindowsApps", StringComparison.OrdinalIgnoreCase))
                {
                    continue;
                }
                string candidate = Path.Combine(dirTrimmed, "python.exe");
                if (File.Exists(candidate))
                {
                    try
                    {
                        if (new FileInfo(candidate).Length > 0)
                            return candidate;
                    }
                    catch { }
                }
            }
        }

        return "python.exe";
    }

    public string? FindServerDir()
    {
        // 1. 若外部显式指定了路径
        if (!string.IsNullOrWhiteSpace(CustomServerDir) && Directory.Exists(CustomServerDir) && File.Exists(Path.Combine(CustomServerDir, "main.py")))
        {
            LastResolvedServerDir = Path.GetFullPath(CustomServerDir);
            return LastResolvedServerDir;
        }

        string current = AppDomain.CurrentDomain.BaseDirectory;

        // 2. 优先检查本地同级发布目录（打包发布安装的标准形态）
        string[] localCandidates = [
            Path.Combine(current, "server"),
            Path.GetFullPath(Path.Combine(current, @"..\server"))
        ];

        foreach (var c in localCandidates)
        {
            if (Directory.Exists(c) && File.Exists(Path.Combine(c, "main.py")))
            {
                LastResolvedServerDir = Path.GetFullPath(c);
                return LastResolvedServerDir;
            }
        }

        // 3. 向上逐级回溯寻找源码工作区（开发与调试形态）
        DirectoryInfo? dir = new DirectoryInfo(current);
        for (int i = 0; i < 7 && dir != null; i++)
        {
            string probeServer = Path.Combine(dir.FullName, "server");
            if (Directory.Exists(probeServer) && File.Exists(Path.Combine(probeServer, "main.py")))
            {
                LastResolvedServerDir = Path.GetFullPath(probeServer);
                return LastResolvedServerDir;
            }

            string probeAlpha = Path.Combine(dir.FullName, "AlphaPerseiCluster", "server");
            if (Directory.Exists(probeAlpha) && File.Exists(Path.Combine(probeAlpha, "main.py")))
            {
                LastResolvedServerDir = Path.GetFullPath(probeAlpha);
                return LastResolvedServerDir;
            }

            dir = dir.Parent;
        }

        // 4. 环境变量指定的自定义路径兜底
        string? envServer = Environment.GetEnvironmentVariable("AETHERGAZER_SERVER_DIR");
        if (!string.IsNullOrWhiteSpace(envServer) && Directory.Exists(envServer) && File.Exists(Path.Combine(envServer, "main.py")))
        {
            LastResolvedServerDir = Path.GetFullPath(envServer);
            return LastResolvedServerDir;
        }

        return null;
    }

    /// <summary>
    /// 尝试发现并接管已在后台运行中的服务进程
    /// </summary>
    public bool TryAttachExistingServer()
    {
        lock (_lock)
        {
            if (IsRunning) return true;

            var recorded = AppConfigManager.LoadServerState();
            string? serverDir = FindServerDir();
            if (recorded.pid is not > 0) return false;
            Process? proc = null;
            try
            {
                proc = Process.GetProcessById(recorded.pid.Value);
                if (!MatchesRecordedOwner(proc, serverDir, recorded))
                {
                    proc.Dispose();
                    return false;
                }
                int targetPid = proc.Id;
                _serverProcess = proc;
                IsAttached = true;
                LastResolvedServerDir = serverDir;
                ConsoleBaseUri = GetConsoleBaseUri(serverDir!);

                proc.EnableRaisingEvents = true;
                proc.Exited += (_, _) =>
                {
                    LogReceived?.Invoke($"[ServerSupervisor] 接管的后台服务主进程 (PID: {targetPid}) 已退出。");
                    AppConfigManager.ClearServerState();
                    IsAttached = false;
                    _serverProcess = null;
                    StateChanged?.Invoke(false);
                };

                LogReceived?.Invoke($"[ServerSupervisor] 成功自动接管后台运行中的 Python 服务端 (PID: {targetPid})。");
                StateChanged?.Invoke(true);
                return true;
            }
            catch (Exception ex)
            {
                proc?.Dispose();
                Debug.WriteLine($"[TryAttachExistingServer Error] {ex.Message}");
            }

            return false;
        }
    }

    /// <summary>
    /// 解除对当前服务进程的界面托管，使其在后台独立继续运行
    /// </summary>
    public void DetachServer()
    {
        lock (_lock)
        {
            if (_serverProcess != null && !_serverProcess.HasExited)
            {
                int pid = _serverProcess.Id;
                AppConfigManager.SaveServerState(pid, LastResolvedServerDir ?? "", _serverProcess.StartTime);
                LogReceived?.Invoke($"[ServerSupervisor] 用户选择在后台保留服务，正在解除与进程 (PID: {pid}) 的界面托管...");

                try
                {
                    _serverProcess.EnableRaisingEvents = false;
                }
                catch { }

                _serverProcess = null;
                IsAttached = false;
            }
        }
    }

    private void KillOwnedPortHolders()
    {
        (int Pid, string Protocol, int Port)[] bindings;
        try
        {
            bindings = ScanListeners(ServerPortPlan.Read(FindServerDir()));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException or InvalidDataException
                                   or InvalidOperationException or TimeoutException or System.ComponentModel.Win32Exception)
        {
            LogReceived?.Invoke($"[PortManager] 端口扫描失败，已跳过残留进程清理: {ex.Message}");
            return;
        }
        foreach (int pid in bindings.Select(binding => binding.Pid).Distinct())
        {
            if (pid <= 4 || pid == Environment.ProcessId) continue;
            try
            {
                using var proc = Process.GetProcessById(pid);
                if (_jobObject?.Contains(proc) != true) continue;
                LogReceived?.Invoke($"[PortManager] 正在终止占用服务端口的进程: {proc.ProcessName} (PID: {pid})...");
                proc.Kill(entireProcessTree: true);
                proc.WaitForExit(1500);
                LogReceived?.Invoke($"[PortManager] 进程 (PID: {pid}) 已终止，端口占用已释放。");
            }
            catch (Exception ex)
            {
                Debug.WriteLine($"[KillOwnedPortHolders] PID {pid} 清理跳过: {ex.Message}");
            }
        }
    }

    public int RecoverRecordedServer()
    {
        string? serverDir = FindServerDir();
        var bindings = ScanListeners(ServerPortPlan.Read(serverDir));
        bool isRunning = IsRunning;
        var recorded = AppConfigManager.LoadServerState();
        int killedCount = 0;
        foreach (int pid in bindings.Select(binding => binding.Pid).Distinct())
        {
            string endpoints = string.Join(", ", bindings.Where(binding => binding.Pid == pid).Select(binding => $"{binding.Protocol} {binding.Port}"));
            if (pid <= 4 || pid == Environment.ProcessId)
            {
                LogReceived?.Invoke($"[PortManager] {endpoints} 被进程 (PID: {pid}) 占用。");
                continue;
            }
            try
            {
                using var proc = Process.GetProcessById(pid);
                LogReceived?.Invoke($"[PortManager] {endpoints} 被 {proc.ProcessName} (PID: {pid}) 占用。");
                _ = proc.SafeHandle; // Pin the process so Kill cannot target a reused PID
                if (isRunning || !MatchesRecordedOwner(proc, serverDir, recorded)) continue;
                LogReceived?.Invoke($"[PortManager] 正在终止占用服务端口的进程: {proc.ProcessName} (PID: {pid})...");
                proc.Kill(entireProcessTree: true);
                proc.WaitForExit(1500);
                killedCount++;
                LogReceived?.Invoke($"[PortManager] 进程 (PID: {pid}) 已终止，端口占用已释放。");
            }
            catch (Exception ex)
            {
                Debug.WriteLine($"[RecoverRecordedServer] PID {pid} 清理跳过: {ex.Message}");
            }
        }
        return killedCount;
    }

    private static bool MatchesRecordedOwner(Process process, string? serverDir,
        (int? pid, string? serverDir, DateTimeOffset? processStartTime) recorded)
    {
        return process.Id > 4 && process.Id != Environment.ProcessId && !process.HasExited &&
            recorded.pid == process.Id && recorded.processStartTime is { } time &&
            process.StartTime.ToUniversalTime() == time.UtcDateTime &&
            (process.ProcessName.Equals("python", StringComparison.OrdinalIgnoreCase) ||
             process.ProcessName.Equals("pythonw", StringComparison.OrdinalIgnoreCase)) &&
            !string.IsNullOrEmpty(serverDir) && !string.IsNullOrEmpty(recorded.serverDir) &&
            string.Equals(Path.TrimEndingDirectorySeparator(Path.GetFullPath(serverDir)),
                Path.TrimEndingDirectorySeparator(Path.GetFullPath(recorded.serverDir)), StringComparison.OrdinalIgnoreCase);
    }

    private static (int Pid, string Protocol, int Port)[] ScanListeners(ServerPortPlan plan)
    {
        using var scanner = Process.Start(new ProcessStartInfo
        {
            FileName = Path.Combine(Environment.SystemDirectory, "netstat.exe"),
            Arguments = "-ano",
            RedirectStandardOutput = true,
            UseShellExecute = false,
            CreateNoWindow = true
        }) ?? throw new InvalidOperationException("无法启动端口扫描。");
        Task<string> output = scanner.StandardOutput.ReadToEndAsync();
        if (!scanner.WaitForExit(4000))
        {
            scanner.Kill();
            throw new TimeoutException("端口扫描超时，请重试。");
        }
        if (scanner.ExitCode != 0) throw new InvalidOperationException("端口扫描失败，请重试。");
        return plan.ParseListeners(output.GetAwaiter().GetResult());
    }

    public Task<bool> StartServerAsync(IEnumerable<string>? arguments = null) =>
        StartOwnedServer(arguments?.ToArray() ?? [], cleanOldPorts: true);

    private static Uri GetConsoleBaseUri(string serverDir)
    {
        try
        {
            var plan = ServerPortPlan.Read(serverDir);
            string host = plan.WebBind.Equals(IPAddress.Any) ? "127.0.0.1" : plan.WebBind.ToString();
            return new UriBuilder(plan.Http == 0 ? "https" : "http", host, plan.Http == 0 ? plan.Https : plan.Http).Uri;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException
                                   or InvalidOperationException or ArgumentException or InvalidDataException)
        {
            return new Uri("http://127.0.0.1");
        }
    }

    private Task<bool> StartOwnedServer(string[] arguments, bool cleanOldPorts)
    {
        lock (_lock)
        {
            if (IsRunning)
            {
                return Task.FromResult(true);
            }

            // 启动前先执行一次端口卫士守护，防止老残留进程霸占端口引发死锁
            if (cleanOldPorts)
            {
                KillOwnedPortHolders();
            }

            string pythonExe = FindPythonPath();
            string? srvDir = FindServerDir();

            if (string.IsNullOrEmpty(srvDir))
            {
                LogReceived?.Invoke("[ServerSupervisor ERROR] 未能定位到 server 服务包目录，请核实安装路径！");
                return Task.FromResult(false);
            }

            var startInfo = ServerProcessStartInfo.Create(pythonExe, "server.main", Path.GetDirectoryName(srvDir)!, arguments);
            startInfo.Environment["AG_LAUNCH_SUPERVISOR"] = "windows";
            ConsoleBaseUri = GetConsoleBaseUri(srvDir);

            try
            {
                _serverProcess = new Process { StartInfo = startInfo, EnableRaisingEvents = true };
                _serverProcess.OutputDataReceived += (_, e) =>
                {
                    if (e.Data != null)
                    {
                        LogReceived?.Invoke(e.Data);
                    }
                };
                _serverProcess.ErrorDataReceived += (_, e) =>
                {
                    if (e.Data != null)
                    {
                        LogReceived?.Invoke($"[STDERR] {e.Data}");
                    }
                };
                _serverProcess.Exited += (sender, eventArgs) =>
                {
                    var process = (Process)sender!;
                    lock (_lock)
                    {
                        if (!ReferenceEquals(_serverProcess, process)) return;
                        // main.py returns 75 after a panel-requested graceful shutdown.
                        bool restart = process.ExitCode == 75;
                        LogReceived?.Invoke($"[ServerSupervisor] 服务主进程 (PID: {process.Id}) 已退出。");
                        _serverProcess = null;
                        process.Dispose();
                        AppConfigManager.ClearServerState();
                        IsAttached = false;
                        StateChanged?.Invoke(false);
                        if (restart)
                            _ = StartOwnedServer(arguments, cleanOldPorts: false);
                    }
                };

                bool started = _serverProcess.Start();
                if (started)
                {
                    IsAttached = false;
                    AppConfigManager.SaveServerState(_serverProcess.Id, srvDir, _serverProcess.StartTime);

                    // 绑定到 Windows Job Object
                    _jobObject?.AddProcess(_serverProcess);

                    _serverProcess.BeginOutputReadLine();
                    _serverProcess.BeginErrorReadLine();

                    LogReceived?.Invoke($"[ServerSupervisor] 服务进程已启动，PID: {_serverProcess.Id}，工作目录: {srvDir}");
                    StateChanged?.Invoke(true);
                    return Task.FromResult(true);
                }

                return Task.FromResult(false);
            }
            catch (Exception ex)
            {
                LogReceived?.Invoke($"[ServerSupervisor ERROR] 启动服务进程异常: {ex.Message}");
                return Task.FromResult(false);
            }
        }
    }

    public void StopServer()
    {
        lock (_lock)
        {
            if (IsAttached)
            {
                DetachServer();
            }
            else
            {
                var process = _serverProcess;
                // WaitForExit 会在当前线程同步触发 Exited，回调会把字段置空
                _serverProcess = null;
                if (process != null)
                {
                    AppConfigManager.ClearServerState();
                    if (!process.HasExited)
                    {
                        try
                        {
                            LogReceived?.Invoke("[ServerSupervisor] 正在停止服务端进程树...");
                            process.Kill(entireProcessTree: true);
                            process.WaitForExit(3000);
                        }
                        catch (Exception ex)
                        {
                            LogReceived?.Invoke($"[ServerSupervisor WARNING] 终止主进程异常: {ex.Message}");
                        }
                    }
                    process.Dispose();
                }

                // 联动「端口管理」清理本面板作业内残留的孤儿进程
                KillOwnedPortHolders();
            }

            StateChanged?.Invoke(false);
        }
    }

    public void Dispose()
    {
        StopServer();
        _jobObject?.Dispose();
        _jobObject = null;
    }
}
