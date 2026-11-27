# 开发指南

## 目录职责

| 路径 | 职责 |
| --- | --- |
| `scripts/server.sh` | Linux 部署、配置与服务管理入口 |
| `server/` | Python 业务包，入口为 `server/main.py`，按 `engine`、`network`、`storage`、`admin`、`resource_delivery` 和 `domains` 分层 |
| `server/tools/` | 资源、存档、导出、发布和诊断工具 |
| `launcher/` | WinUI 3 桌面启动壳及 Python 服务进程托管 |
| `server/web/` | Web 控制面板的 SolidJS 2 与 TypeScript 源码 |
| `server/web/public/` | 前端静态资源源文件 |
| `server/web/dist/` | 生成且不入 Git 的构建产物，由服务端发布 |
| `server/resources/` | 资源清单及客户端资源数据 |
| `server/domains/heroes/data/templates/` | 角色静态模板数据 |
| `server/tests/` | 单元测试、集成检查和可独立运行的 `verify_*.py` 专项脚本 |

依赖声明与锁定版本分别见 [`pyproject.toml`](../pyproject.toml) 和 [`uv.lock`](../uv.lock)。前端脚本见 [`server/web/package.json` 的 `scripts`](../server/web/package.json)。

## 准备环境

安装 direnv 和 devenv，在仓库根目录执行：

```sh
direnv allow
devenv shell -- uv sync
```

[`devenv.nix`](../devenv.nix) 定义 Python、uv、Node.js、pnpm、.NET 10 SDK 和相关语言工具。依赖变化后重新执行 `uv sync`。

## 格式化与静态检查

在仓库根目录执行：

```sh
devenv shell -- ruff format
devenv shell -- ruff check . --fix
devenv shell -- ty check . --fix
```

## 测试

运行服务端单元测试：

```sh
devenv shell -- python -m unittest discover -s server/tests -t .
```

`verify_*.py` 专项脚本可单文件运行，例如：

```sh
devenv shell -- python -m server.tests.verify_polyhedron_weekly
```

将示例模块名替换为 `server.tests` 中需要检查的目标模块。

## 构建发布包

在 Windows 的仓库根目录构建标准发布包或全量分发包：

```bat
scripts/build-release.bat
scripts/build-distributions.bat
```

## 组件开发

- Windows 启动壳的环境与构建入口见 [启动壳指南](launcher.md#源码开发)。
- 控制面板的安装、开发服务器和构建命令见 [Web 指南](web.md#开发)。
