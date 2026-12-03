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

## 官服登录采集与转档

`python -m server.main capture`（实现位于 [`server/capture/cli.py`](../server/capture/cli.py) 与 [`server/tools/capture/convert.py`](../server/tools/capture/convert.py)）用于采集一次官服游戏 TCP 登录或导入已有抓包文件并转档为本地存档：

```sh
# 手动 TCP 中转（客户端需连接本机监听地址）
python -m server.main capture <上游地址> <上游端口> --listen-host 127.0.0.1 --listen-port 18105

# 导入已有 .bin 或 .backhome.bin 文件（需指定未占用的本地 UID）
python -m server.main capture --import-file <文件.bin> --uid <本地UID>
```

常用可选参数：

- `--name` / `--uid`：指定生成存档的名称与本地 UID；实时采集省略 `--uid` 时沿用抓包中的官服 UID。
- `--with-backhome`：仅用于实时采集，在收到登录结束帧 `10201` 后保持连接进入后宅，合并 `58003` 数据后再转档。
- `--master`：指定只读参考库，默认使用数据目录下的 `account.db`。
- `--capture-file`：指定尚未使用的 `.bin` 保存路径，默认保存在数据目录的 `logs/captures/` 下。
- `--auto-tcp`：仅用于 Windows 管理员终端，自动识别本机 PC 客户端游戏 TCP。

完整参数通过 `python -m server.main capture --help` 查看。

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

## NixOS 与 nix-darwin

仓库根目录的 [`flake.nix`](../flake.nix) 提供 `packages.<system>.default`（服务端）、`packages.<system>.web`（控制面板构建产物）、`overlays.default`、`nixosModules.default` 和 `darwinModules.default`，并在 `nixConfig` 中配置了二进制缓存。

两个模块共用 `services.alpha-persei-cluster` 选项和以下行为：

- **可用选项与默认值**：端口、监听地址、CDN 模式、内置 DNS 等选项及默认值见 [`modules/common.nix`](../modules/common.nix) 的 `options`；NixOS 独有的 `openFirewall` 见 [`modules/nixos.nix`](../modules/nixos.nix)。
- **控制面板登录**：设置 `admin.passwordFile`（纯文本密码文件，如由 agenix 或 sops-nix 管理）与 `admin.origin`（访问控制面板的 `https://` 源），可选 `admin.trustedProxies`。服务每次启动时据此生成认证文件，密码长度及反向代理要求见 [控制面板认证](admin-auth.md)。
- **状态目录与证书**：服务通过 `AG_STATE_DIR` 将存档、证书、日志、配置和备份统一保存在 `/var/lib/alpha-persei-cluster`。客户端需安装的根证书位于 `/var/lib/alpha-persei-cluster/server/network/data/sdk_ca.crt`（证书说明见 [客户端证书](#客户端证书)）。

### NixOS

在系统 Flake 中引入本仓库并导入 `nixosModules.default`：

```nix
{
  inputs.alpha-persei-cluster.url = "github:Mint-ARK/Alpha-Persei-Cluster";

  outputs = {nixpkgs, alpha-persei-cluster, ...}: {
    nixosConfigurations.my-server = nixpkgs.lib.nixosSystem {
      modules = [
        alpha-persei-cluster.nixosModules.default
        {
          services.alpha-persei-cluster = {
            enable = true;
            openFirewall = true;
            admin.passwordFile = "/run/secrets/admin-password";
            admin.origin = "https://panel.example.com";
          };
        }
      ];
    };
  };
}
```

- **服务**：模块注册以 `DynamicUser` 运行的 `alpha-persei-cluster` systemd 服务，通过 `CAP_NET_BIND_SERVICE` 绑定低位端口；服务配置了 `Restart=on-failure`，控制面板可重启内核。
- **密码文件**：`admin.passwordFile` 通过 systemd 凭据读取，文件可仅限 root 读取；认证文件写入 `/run/alpha-persei-cluster/admin_auth.json`。
- **防火墙放行**：开启 `openFirewall` 时，模块会自动放行 HTTPS、HTTP、游戏 TCP 端口、32 个网关端口、战斗 UDP 端口，以及启用 `dns` 时的 53 端口（TCP/UDP）。

### nix-darwin

在 nix-darwin 系统 Flake 中导入 `darwinModules.default`，选项与 NixOS 相同，但没有 `openFirewall`：

```nix
{
  inputs = {
    darwin.url = "github:nix-darwin/nix-darwin";
    alpha-persei-cluster.url = "github:Mint-ARK/Alpha-Persei-Cluster";
  };

  outputs = {darwin, alpha-persei-cluster, ...}: {
    darwinConfigurations.my-mac = darwin.lib.darwinSystem {
      modules = [
        alpha-persei-cluster.darwinModules.default
        {
          services.alpha-persei-cluster = {
            enable = true;
            admin.passwordFile = "/run/secrets/admin-password";
            admin.origin = "https://panel.example.com";
          };
        }
      ];
    };
  };
}
```

- **服务**：模块注册 launchd 守护进程 `alpha-persei-cluster`，以 `run --supervised` 运行，控制面板可重启内核；运行日志写入 `/var/lib/alpha-persei-cluster/launchd.log`。
- **运行用户**：服务以专用用户和组 `_alpha-persei-cluster` 运行，uid 与 gid 默认均为 550，与现有账户冲突时通过 `users.users._alpha-persei-cluster.uid` 和 `users.groups._alpha-persei-cluster.gid` 修改。
- **密码文件**：macOS 没有 systemd 凭据，`admin.passwordFile` 必须可被 `_alpha-persei-cluster` 读取；认证文件写入 `/var/lib/alpha-persei-cluster/admin_auth.json`。

### 直接运行

不通过系统模块部署时，也可以直接运行与 `scripts/server.sh` 相同的管理入口（子命令与运行参数见 [启动与检查](#启动与检查)）：

```sh
nix run github:Mint-ARK/Alpha-Persei-Cluster -- run ...
```

未设置 `AG_STATE_DIR` 时，包装后的 `alpha-persei-cluster` 命令（[`package.nix`](../package.nix)）默认将 `AG_STATE_DIR` 设为 `${XDG_DATA_HOME:-$HOME/.local/share}/alpha-persei-cluster`，因此 `nix run` 会把存档和证书保存在该目录；显式设置 `AG_STATE_DIR` 可覆盖这一路径。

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
