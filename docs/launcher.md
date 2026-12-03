# Windows 启动壳指南

`LocalServer.exe` 是 WinUI 3 桌面宿主，负责启动和停止 Python 服务、显示运行日志，并打开 Web 控制面板。

## 使用

1. 从 [GitHub Releases](https://github.com/Mint-ARK/Alpha-Persei-Cluster/releases) 下载并解压 Windows 便携包。
2. 运行 `LocalServer.exe`。程序清单要求管理员权限，用于监听所需端口、修改 HOSTS 和部署证书。
3. 在首页初始化并启动服务，等待端口与守护状态就绪。
4. 按界面提示检查并部署本地根证书，配置游戏客户端路径、HOSTS 重定向和资源缓存。
5. 打开管理控制台、运行日志或「官服登录采集」页面进行操作。

Windows 安装器在选择证书任务时，或启动壳准备启动服务时，会在本机生成或复用证书，发行包不预置证书材料。按界面检查并部署即可；更新叶证书会保持现有 Root CA 不变，已信任该根的客户端无需重新安装证书。

启动壳会持久化记录托管服务进程的 PID、启动时间与服务端目录（[`AppConfigManager.SaveServerState()`](../launcher/AppConfigManager.cs)）。在重新附着或执行端口回收前，[`ServerSupervisor`](../launcher/ServerSupervisor.cs) 会根据配置的监听端口计划扫描当前 TCP/UDP 监听并报告占用进程名称与 PID（[`ServerPortPlan`](../launcher/ServerPortPlan.cs)），仅在核验进程身份与已登记记录一致时终止对应进程；附着外部实例仍保持解除托管而不强杀。关闭启动壳前，按其提供的生命周期设置停止或保留服务。证书检查与部署见 [`launcher/CertificateManager.cs` 的 `CertificateManager`](../launcher/CertificateManager.cs)。

## 官服登录采集

左侧「官服登录采集」页面（[`CaptureSupervisor`](../launcher/CaptureSupervisor.cs)、[`MainPage`](../launcher/MainPage.xaml.cs)）封装了 `python -m server.main capture`，支持三种模式并会在完成后转档为本地存档：

- **自动 TCP**：自动探测本机 PC 客户端的官服游戏 TCP 连接（需要管理员权限）。
- **手动 TCP 中转**：指定官服上游地址/端口与本机监听地址/端口，并将客户端游戏 TCP 指向该本机地址。
- **导入已有抓包文件**：选择已有的 `.bin` 或 `.backhome.bin` 文件并填写本地 UID 进行离线转档。

实时采集模式下可勾选「同时采集后宅数据」以在登录完成后继续等待并合并后宅 `58003` 快照。参数与目录规则见 [Linux 部署指南中的官服登录采集说明](linux.md#官服登录采集与转档)。

控制面板密码与 HTTPS 源要求见 [认证指南](admin-auth.md)。

## 源码开发

需要 Windows、.NET 10 SDK 和项目文件声明的 Windows App SDK 依赖。在仓库根目录构建：

```powershell
dotnet build launcher/LocalServer.csproj
```

目标框架、平台与打包设置以 [`launcher/LocalServer.csproj`](../launcher/LocalServer.csproj) 为准。界面与 HOSTS 操作入口位于 [`launcher/MainPage.xaml.cs` 的 `MainPage`](../launcher/MainPage.xaml.cs)。
