# 英仙座α星团（Alpha Persei Cluster）

**简体中文** | [English](README.md)

《深空之眼》本地仿真服务端，包含 Python 游戏服务、Windows 桌面启动壳和 Web 控制面板，用于非商业研究、协议学习与本地游玩。

## 获取与运行

从 [GitHub Releases](https://github.com/Mint-ARK/Alpha-Persei-Cluster/releases) 下载所需发行包。

- **Windows**：解压便携包，运行 `LocalServer.exe`。启动壳提供服务启停、证书与 HOSTS 配置、日志和控制面板入口。
- **Linux**：解压 Linux Core 包，在发行包根目录运行 `sh scripts/server.sh setup`，再运行 `sh scripts/server.sh run`。依赖准备、证书、Nginx 和 systemd 配置见 [Linux 部署指南](docs/linux.md)。
- **NixOS / nix-darwin**：通过 Flake 的 `nixosModules.default` 或 `darwinModules.default` 启用 `services.alpha-persei-cluster` 服务，或使用 `nix run` 直接运行，详见 [Linux 部署指南中的 NixOS 与 nix-darwin 一节](docs/linux.md#nixos-与-nix-darwin)。

## 源码开发

开发环境使用 devenv 和 uv（配置 Shell 集成后可运行 `devenv allow`，或直接运行 `devenv shell`）：

```sh
devenv shell -- uv sync
```

目录说明、格式化、静态检查和测试命令见 [开发指南](docs/development.md)。

## 使用指南

- [Windows 启动壳](docs/launcher.md)
- [Web 控制面板](docs/web.md)
- [资源分发与下载](docs/resources.md)
- [存档与 AI](docs/saves-and-ai.md)
- [控制面板认证](docs/admin-auth.md)

协议参考位于 `docs/protocol/`。

## 贡献与许可

贡献者及角色见 [CONTRIBUTORS.md](CONTRIBUTORS.md)。更新记录见 [CHANGELOG_CN.md](CHANGELOG_CN.md)。

本项目采用非商业研究许可证，完整条款见 [LICENSE](LICENSE)。
