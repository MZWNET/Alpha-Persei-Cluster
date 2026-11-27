# Linux 部署指南

## 安装与配置

从 [GitHub Releases](https://github.com/Mint-ARK/Alpha-Persei-Cluster/releases) 下载并解压 Linux Core 包，进入发行包根目录。普通 Linux 需要 Python 3.10+、SQLite 3.24+ 和 uv；缺少 Python 依赖时先执行：

```sh
sh scripts/server.sh prepare
```

`prepare` 使用 `uv sync` 和锁文件准备运行环境，再用以下命令进入交互式向导：

```sh
sh scripts/server.sh setup
```

从源码部署时，在克隆后的仓库根目录执行：

```sh
cd Alpha-Persei-Cluster
sh scripts/server.sh prepare
sh scripts/server.sh setup
```

向导依次检查环境和端口，选择本机、局域网或公网模式，配置 Web 与 Nginx、游戏端口、CDN 模式、存档和控制面板密码，最后写入 `linux_config.json`。密码摘要写入 `linux_admin_auth.json`，不要把该文件随源码或发行包传播。认证契约见 [控制面板认证](admin-auth.md)。

重复执行 `setup` 可修改保存的配置。可通过 `PYTHON_BIN` 指定 Python 3.10+ 解释器。

## 启动与检查

```sh
sh scripts/server.sh environment
sh scripts/server.sh check
sh scripts/server.sh run
```

`check` 会检查完整端口池，应在服务停止后执行。`run` 在前台运行，按 Ctrl+C 退出。需要由控制面板重启内核时使用：

```sh
sh scripts/server.sh run --supervised
```

附加参数只覆盖当次运行，不写回向导保存的配置，例如：

```sh
sh scripts/server.sh run --db '新存档_01.db' --https-port 18443 --http-port 1880
sh scripts/server.sh run --cdn-mode relay
sh scripts/server.sh run --cdn-mode cache
```

CDN 的 `off`、`relay` 和 `cache` 分别表示关闭被动回源、只穿透、穿透并存盘。主动下载是独立操作，见 [资源指南](resources.md)。云服务器还需在系统和云平台防火墙中放行实际配置的端口。

全部管理命令和运行参数通过以下命令查看：

```sh
sh scripts/server.sh help
```

## 客户端证书

证书材料由普通服务首次启动或 Linux/Nginx 部署流程在本机生成，不随源码或发行包提供，默认保存在 `server/network/data/`。在仓库或发行包根目录，可手动检查、生成或更新证书：

```sh
python -m server.network.certificates --check
python -m server.network.certificates
python -m server.network.certificates --force
```

`--check` 只读检查证书状态。默认生成命令会在空目录中创建 Root CA 和服务端叶证书，并复用已有的可用证书。`--force` 复用现有 Root CA 和根私钥，仅更新叶证书，已信任该根的客户端无需重新安装证书。

游戏客户端必须信任服务端提供的 `sdk_ca.crt` 根证书，并通过 DNS、HOSTS 或流量转发访问配置的服务地址。客户端只需安装 `sdk_ca.crt`，不要把私钥复制到客户端。

更换 Root CA 后，所有客户端都必须重新安装并信任新的 `sdk_ca.crt`。Windows 启动壳也可执行证书检查与部署，见 [启动壳指南](launcher.md)。

## Nginx

向导支持三种 Web 接入方式：现有反向代理、向导管理标准 Nginx、服务直接监听。使用反向代理时，Python Web 后端绑定 `127.0.0.1` 和高位端口，游戏 TCP、网关池与战斗 UDP 仍由服务端监听。

- 标准 Nginx 管理模式会写入并校验配置，然后平滑重载。
- 已有面板或自定义站点时，按向导输出的路径包含生成的面板与游戏配置片段，并为面板域名配置 HTTPS 证书和续签。
- 应用前备份涉及的配置。手动应用后执行 `sudo nginx -t && sudo nginx -s reload`。
- `sh scripts/server.sh templates` 可在 `linux_generated/` 生成参考配置。

反向代理必须保留外部 `Host`，并正确传递 HTTPS 与客户端地址；受信代理规则见 [认证指南](admin-auth.md#反向代理)。

## systemd

先停止已有实例，再安装并启动服务：

```sh
sudo sh scripts/server.sh install-service
sh scripts/server.sh status
sh scripts/server.sh logs
```

其他管理命令：

```sh
sudo sh scripts/server.sh stop
sudo sh scripts/server.sh start
sudo sh scripts/server.sh restart
```

安装会写入并启用 `aethergazer.service`，记录部署目录、运行用户和 Python 解释器。移动目录或切换 Python 环境后重新安装。无 systemd 的环境使用前台运行。

## Termux

Termux 使用系统 Python 和原生密码学包，不执行 `prepare`：

```sh
pkg update
pkg install python python-pip python-cryptography
python -m pip install "Flask==3.1.3" "Werkzeug==3.1.8"
sh scripts/server.sh setup
```

向导为 Termux 使用本机地址、关闭内置 DNS 和 Nginx，并要求 HTTPS、HTTP 等 Web 监听使用高位端口。首次可采用 HTTPS `18443`、HTTP `1880`。

非 Root 设备需要通过流量转发工具把游戏请求的 80/443 转到所选高位端口；仅修改 DNS 不会改变目标端口。Termux 不使用 systemd 命令。
