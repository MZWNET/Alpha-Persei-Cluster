# Windows 启动壳指南

`LocalServer.exe` 是 WinUI 3 桌面宿主，负责启动和停止 Python 服务、显示运行日志，并打开 Web 控制面板。

## 使用

1. 从 [GitHub Releases](https://github.com/Mint-ARK/Alpha-Persei-Cluster/releases) 下载并解压 Windows 便携包。
2. 运行 `LocalServer.exe`。程序清单要求管理员权限，用于监听所需端口、修改 HOSTS 和部署证书。
3. 在首页初始化并启动服务，等待端口与守护状态就绪。
4. 按界面提示检查并部署本地根证书，配置游戏客户端路径、HOSTS 重定向和资源缓存。
5. 打开管理控制台或运行日志页面进行操作。

Windows 安装器在选择证书任务时，或启动壳准备启动服务时，会在本机生成或复用证书，发行包不预置证书材料。按界面检查并部署即可；更新叶证书会保持现有 Root CA 不变，已信任该根的客户端无需重新安装证书。

关闭启动壳前，按其提供的生命周期设置停止或保留服务。进程托管实现见 [`launcher/ServerSupervisor.cs` 的 `ServerSupervisor`](../launcher/ServerSupervisor.cs)，证书检查与部署见 [`launcher/CertificateManager.cs` 的 `CertificateManager`](../launcher/CertificateManager.cs)。

控制面板密码与 HTTPS 源要求见 [认证指南](admin-auth.md)。

## 源码开发

需要 Windows、.NET 10 SDK 和项目文件声明的 Windows App SDK 依赖。在仓库根目录构建：

```powershell
dotnet build launcher/LocalServer.csproj
```

目标框架、平台与打包设置以 [`launcher/LocalServer.csproj`](../launcher/LocalServer.csproj) 为准。界面与 HOSTS 操作入口位于 [`launcher/MainPage.xaml.cs` 的 `MainPage`](../launcher/MainPage.xaml.cs)。
