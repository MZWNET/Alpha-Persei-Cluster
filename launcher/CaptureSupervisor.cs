using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace LocalServer;

public sealed record CaptureStartOptions(
    string UpstreamHost,
    int UpstreamPort,
    string ListenHost,
    int ListenPort,
    bool WithBackhome,
    string? Name,
    long? Uid,
    bool AutoTcp = false,
    string? ImportPath = null);

public sealed record CaptureState(bool Running, string Message, string[] Logs);

public sealed class CaptureSupervisor : IDisposable
{
    private static readonly Lazy<CaptureSupervisor> _instance = new(() => new CaptureSupervisor());
    public static CaptureSupervisor Instance => _instance.Value;

    private static readonly Regex OutputLineRegex = new(@"^存档已生成：(?<path>.+?)（UID\s+(?<uid>\d+)）$", RegexOptions.Compiled);
    private static readonly Regex GameConnectionRegex = new(@"^已识别游戏 TCP：(?<host>[\d.]+):(?<port>\d+)（(?<adapter>.*)）$", RegexOptions.Compiled);
    private const int MaxCaptureLogs = 160;

    private readonly object _lock = new();
    private JobObject? _jobObject;
    private Process? _process;
    private Task<bool>? _stopTask;
    private bool _stopRequested;

    private string _phase = "idle";
    private bool _autoTcp;
    private bool _isImport;
    private string _message = "尚未启动官服登录抓包中转";
    private string _outputPath = "";
    private string _lastError = "";
    private readonly List<string> _logs = new();

    public event Action<CaptureState>? StateChanged;

    private CaptureSupervisor()
    {
        try
        {
            _jobObject = new JobObject(killOnClose: true);
        }
        catch (Exception ex)
        {
            Debug.WriteLine($"[CaptureSupervisor JobObject Warning] {ex.Message}");
        }
    }

    private CaptureState BuildSnapshotLocked() => new(
        _process is { } process && (_stopTask is not null || !process.HasExited), _message, _logs.ToArray());

    public (bool Started, string? Reason) StartCapture(CaptureStartOptions options)
    {
        string? importPath = options.ImportPath;
        bool fromFile = importPath is not null;
        bool relay = !fromFile && !options.AutoTcp;
        if (importPath is not null)
        {
            if (!Path.IsPathFullyQualified(importPath) ||
                !string.Equals(Path.GetExtension(importPath), ".bin", StringComparison.OrdinalIgnoreCase) ||
                !File.Exists(importPath))
                return (false, "请选择存在的 .bin 或 .backhome.bin 文件");
            if (options.Uid is null)
                return (false, "导入抓包文件需要填写本地 UID");
        }
        string upstreamHost = (options.UpstreamHost ?? "").Trim();
        var listenIp = IPAddress.Loopback;
        if (relay)
        {
            if (string.IsNullOrWhiteSpace(upstreamHost) || upstreamHost.Any(char.IsWhiteSpace) || upstreamHost.Any(char.IsControl))
                return (false, "请填写有效的官服上游地址（IP 或域名）");

            if (options.UpstreamPort is < 1 or > 65535)
                return (false, "官服上游端口必须在 1–65535 之间");

            string listenHostText = string.IsNullOrWhiteSpace(options.ListenHost) ? "127.0.0.1" : options.ListenHost.Trim();
            if (!IPAddress.TryParse(listenHostText, out var requestedListenIp) ||
                requestedListenIp.AddressFamily != AddressFamily.InterNetwork ||
                requestedListenIp.Equals(IPAddress.Any) ||
                IsMulticastIPv4(requestedListenIp))
            {
                return (false, "本机监听地址必须为有效的非通配 IPv4 地址（如 127.0.0.1 或局域网 IP）");
            }
            listenIp = requestedListenIp;
            if (options.ListenPort is < 1 or > 65535)
                return (false, "本机监听端口必须在 1–65535 之间");
        }

        string? cleanName = string.IsNullOrWhiteSpace(options.Name) ? null : options.Name.Trim();
        if (cleanName is not null)
        {
            string stem = cleanName.EndsWith(".db", StringComparison.OrdinalIgnoreCase)
                ? cleanName[..^3]
                : cleanName;
            if (string.IsNullOrWhiteSpace(stem) || stem.Length > 32 ||
                cleanName.IndexOfAny(['<', '>', ':', '"', '/', '\\', '|', '?', '*']) >= 0)
            {
                return (false, "存档名称无效（最多 32 字符，且不能包含路径或特殊字符）");
            }
            if (stem.StartsWith('.') || stem.StartsWith('_') ||
                stem.StartsWith("test_", StringComparison.OrdinalIgnoreCase) ||
                stem.Contains("_bak_", StringComparison.OrdinalIgnoreCase) ||
                stem.Contains("_backup_", StringComparison.OrdinalIgnoreCase))
            {
                return (false, "请使用可在区服列表显示的存档名称（不能以 . / _ / test_ 开头）");
            }
        }

        if (options.Uid is long uidVal && (uidVal < 1 || uidVal > 999_999_999_999))
            return (false, "UID 必须为 1–12 位正整数");

        string? srvDir = ServerSupervisor.Instance.FindServerDir();
        if (string.IsNullOrEmpty(srvDir))
            return (false, "未能定位到 server 服务包目录");

        string pythonExe = ServerSupervisor.Instance.FindPythonPath();

        if (relay && IsTcpPortOccupied(listenIp, options.ListenPort))
        {
            return (false, $"本机端口 {listenIp}:{options.ListenPort} 已被占用，请更换监听端口或停止冲突进程");
        }

        var args = new List<string> { "capture" };
        if (importPath is not null)
            args.AddRange(["--import-file", importPath]);
        else if (options.AutoTcp)
            args.Add("--auto-tcp");
        else
            args.AddRange([
                upstreamHost,
                options.UpstreamPort.ToString(),
                "--listen-host",
                listenIp.ToString(),
                "--listen-port",
                options.ListenPort.ToString(),
            ]);
        if (!fromFile && options.WithBackhome)
            args.Add("--with-backhome");
        if (cleanName is not null)
        {
            args.Add("--name");
            args.Add(cleanName);
        }
        if (options.Uid is long targetUid)
        {
            args.Add("--uid");
            args.Add(targetUid.ToString());
        }

        var startInfo = ServerProcessStartInfo.Create(pythonExe, "server.main", Path.GetDirectoryName(srvDir)!, args);
        startInfo.Environment["PYTHONUNBUFFERED"] = "1";

        string route = importPath is not null
            ? $"导入文件 {Path.GetFileName(importPath)}"
            : options.AutoTcp ? "自动 TCP" : $"{listenIp}:{options.ListenPort} -> {upstreamHost}:{options.UpstreamPort}";
        CaptureState snapshot;
        Process process = new() { StartInfo = startInfo };

        lock (_lock)
        {
            if (_stopTask is not null || (_process is not null && !_process.HasExited))
                return (false, "当前已有官服采集或导入任务正在运行");

            _stopRequested = false;
            _phase = fromFile ? "converting" : "waiting_login";
            _autoTcp = !fromFile && options.AutoTcp;
            _isImport = fromFile;
            _message = fromFile ? "正在导入抓包文件" : _autoTcp
                ? "正在准备自动 TCP 采集"
                : options.WithBackhome
                    ? $"等待客户端连接 {listenIp}:{options.ListenPort}，登录后将提示进入后宅"
                    : $"等待客户端连接 {listenIp}:{options.ListenPort}，收到 10201 后自动转档";
            _outputPath = "";
            _lastError = "";
            _logs.Clear();

            process.OutputDataReceived += (_, e) =>
            {
                if (e.Data != null) HandleProcessLine(process, e.Data, isError: false);
            };
            process.ErrorDataReceived += (_, e) =>
            {
                if (e.Data != null) HandleProcessLine(process, e.Data, isError: true);
            };
            process.Exited += (sender, eventArgs) =>
            {
                var exited = (Process)sender!;
                _ = Task.Run(async () =>
                {
                    try { await exited.WaitForExitAsync().ConfigureAwait(false); }
                    catch (InvalidOperationException) { return; }
                    HandleProcessExited(exited);
                });
            };

            try
            {
                if (!process.Start())
                {
                    process.Dispose();
                    _phase = "failed";
                    _message = "无法启动抓包进程";
                    snapshot = BuildSnapshotLocked();
                    StateChanged?.Invoke(snapshot);
                    return (false, _message);
                }
                _process = process;
                _jobObject?.AddProcess(process);
                process.BeginOutputReadLine();
                process.BeginErrorReadLine();
                process.EnableRaisingEvents = true;

                AppendLogLocked(fromFile
                    ? $"[Host] {route}"
                    : $"[Host] 启动官服抓包：{route}" + (options.WithBackhome ? "（含后宅 58003）" : "（仅登录）"));
                snapshot = BuildSnapshotLocked();
            }
            catch (Exception ex)
            {
                if (ReferenceEquals(_process, process)) _process = null;
                process.Dispose();
                _phase = "failed";
                _message = $"启动抓包进程异常：{ex.Message}";
                _lastError = _message;
                AppendLogLocked($"[ERROR] {_message}");
                snapshot = BuildSnapshotLocked();
                StateChanged?.Invoke(snapshot);
                return (false, _message);
            }
        }

        StateChanged?.Invoke(snapshot);
        return (true, null);
    }

    public Task<bool> StopCaptureAsync()
    {
        lock (_lock)
        {
            if (_stopTask is { } runningStop)
            {
                return runningStop.ContinueWith(_ => true, TaskScheduler.Default);
            }
            if (_process is not Process process || process.HasExited)
            {
                if (_process is not null)
                {
                    _process.Dispose();
                    _process = null;
                }
                if (_phase is "waiting_login" or "waiting_backhome" or "converting")
                {
                    _phase = "stopped";
                    _message = "采集已停止";
                }
                var snap = BuildSnapshotLocked();
                StateChanged?.Invoke(snap);
                return Task.FromResult(true);
            }

            _stopRequested = true;
            _stopTask = Task.Run(() => StopOwnedProcess(process));
            return _stopTask;
        }
    }

    private bool StopOwnedProcess(Process process)
    {
        bool stopped = false;
        try
        {
            if (!process.HasExited)
            {
                try { process.Kill(entireProcessTree: true); }
                catch (InvalidOperationException) when (process.HasExited) { }
            }
            stopped = process.WaitForExit(3000);
        }
        catch (Exception ex) when (ex is InvalidOperationException or Win32Exception or AggregateException)
        {
            stopped = process.HasExited;
        }
        finally
        {
            CaptureState snapshot;
            lock (_lock)
            {
                if (ReferenceEquals(_process, process) && (stopped || process.HasExited))
                {
                    _process = null;
                    if (_phase is "waiting_login" or "waiting_backhome" or "converting")
                    {
                        _phase = "stopped";
                        _message = "已手动停止采集";
                    }
                    else if (_phase == "completed")
                    {
                        _message = "已完成抓包转档并关闭中转监听";
                    }
                    stopped = true;
                    try { process.Dispose(); } catch { }
                }
                _stopTask = null;
                snapshot = BuildSnapshotLocked();
            }
            StateChanged?.Invoke(snapshot);
        }
        return stopped;
    }

    private void HandleProcessLine(Process sender, string rawLine, bool isError)
    {
        string line = rawLine.Trim();
        if (string.IsNullOrEmpty(line)) return;

        CaptureState? updated = null;

        lock (_lock)
        {
            if (!ReferenceEquals(_process, sender)) return;
            AppendLogLocked(isError ? $"[STDERR] {line}" : line);

            if (line.StartsWith("等待客户端连接", StringComparison.Ordinal) ||
                line.StartsWith("自动 TCP 已就绪", StringComparison.Ordinal))
            {
                _phase = "waiting_login";
                _message = line;
            }
            else if (GameConnectionRegex.IsMatch(line))
            {
                _message = line;
            }
            else if (line.Contains("账号快照已保存", StringComparison.Ordinal) && line.Contains("后宅", StringComparison.Ordinal))
            {
                _phase = "waiting_backhome";
                _message = "账号快照已完成，请在游戏内进入自己的后宅捕获 58003";
            }
            else if (line.Contains("开始合并转档", StringComparison.Ordinal) || line.Contains("开始转档", StringComparison.Ordinal))
            {
                _phase = "converting";
                _message = line;
            }
            else if (OutputLineRegex.Match(line) is { Success: true } m)
            {
                _outputPath = m.Groups["path"].Value.Trim();
                _phase = "completed";
                _message = _isImport ? "文件导入已完成"
                    : _autoTcp ? "自动采集与转档已完成" : "抓包转档已完成；TCP 中转保持连接，可随时停止";
            }
            else if (line.StartsWith("转档失败：", StringComparison.Ordinal) ||
                     line.StartsWith("登录中转结束：", StringComparison.Ordinal) ||
                     line.StartsWith("自动采集结束：", StringComparison.Ordinal))
            {
                _lastError = line;
                if (_phase != "completed")
                {
                    _phase = "failed";
                    _message = line;
                }
            }
            else if (isError && _phase != "completed" && string.IsNullOrEmpty(_lastError))
            {
                _lastError = line;
            }

            updated = BuildSnapshotLocked();
        }

        if (updated is not null) StateChanged?.Invoke(updated);
    }

    private void HandleProcessExited(Process exitedProcess)
    {
        CaptureState? updated = null;
        lock (_lock)
        {
            if (_stopTask is not null || !ReferenceEquals(_process, exitedProcess)) return;

            int exitCode = 0;
            try { exitCode = exitedProcess.ExitCode; } catch { }

            _process = null;
            if (_stopRequested)
            {
                if (_phase is "waiting_login" or "waiting_backhome" or "converting")
                {
                    _phase = "stopped";
                    _message = "已手动停止采集";
                }
                else if (_phase == "completed")
                {
                    _message = "已完成抓包转档并结束中转";
                }
            }
            else if (_phase == "completed")
            {
                _message = _isImport ? "文件导入已完成"
                    : _autoTcp ? "自动采集与转档已完成" : "已完成抓包转档，TCP 中转已正常关闭";
            }
            else if (exitCode == 0 && !string.IsNullOrEmpty(_outputPath))
            {
                _phase = "completed";
                _message = "抓包转档已完成";
            }
            else
            {
                _phase = "failed";
                _message = !string.IsNullOrWhiteSpace(_lastError)
                    ? _lastError
                    : $"抓包进程已退出（退出码 {exitCode}）";
            }

            AppendLogLocked($"[Host] 抓包进程退出（code={exitCode}，phase={_phase}）");
            try { exitedProcess.Dispose(); } catch { }
            updated = BuildSnapshotLocked();
        }

        if (updated is not null) StateChanged?.Invoke(updated);
    }

    private void AppendLogLocked(string line)
    {
        _logs.Add(line);
        if (_logs.Count > MaxCaptureLogs)
            _logs.RemoveRange(0, _logs.Count - MaxCaptureLogs);
    }

    private static bool IsMulticastIPv4(IPAddress ip)
    {
        byte first = ip.GetAddressBytes()[0];
        return first is >= 224 and <= 239;
    }

    private static bool IsTcpPortOccupied(IPAddress listenIp, int port)
    {
        try
        {
            foreach (var ep in IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners())
            {
                if (ep.Port != port) continue;
                if (ServerPortPlan.Overlaps(ep.Address, listenIp)) return true;
            }
        }
        catch { }
        return false;
    }

    public void Dispose()
    {
        try
        {
            lock (_lock)
            {
                if (_process is { } process && !process.HasExited)
                {
                    try { process.Kill(entireProcessTree: true); } catch { }
                }
                _process?.Dispose();
                _process = null;
            }
        }
        catch { }
        _jobObject?.Dispose();
        _jobObject = null;
    }
}
