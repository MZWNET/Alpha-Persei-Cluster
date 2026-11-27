# 控制面板认证

## 启用方式

Linux 配置向导会要求设置控制面板密码，并生成 `linux_admin_auth.json`。`sh scripts/server.sh run` 和生成的 systemd unit 会通过 `AG_ADMIN_PASSWORD_FILE` 挂载该文件。

自定义部署使用该环境变量指向独立 JSON 文件：

```json
{
  "schema": 1,
  "password_hash": "由 server.admin.session_auth.hash_password 生成的摘要",
  "origin": "https://panel.example.com",
  "session_seconds": 3600,
  "trusted_proxies": []
}
```

`origin` 是浏览器实际使用的单一 HTTPS 源，可带非默认端口，不能包含路径、凭据或通配符。会话有效期范围为 300—86400 秒。密码至少 12 个字符、最多 1024 个 UTF-8 字节；摘要使用带随机盐的 PBKDF2-SHA256。生成摘要时使用隐藏输入，不要把密码放入命令行、URL 或日志。

认证文件必须位于静态 Web 目录之外。POSIX 权限必须为 `0600`，Windows 部署者需限制文件及父目录 ACL。文件缺失、损坏或权限变宽时，管理请求返回 503，不会退回免认证。有效替换会撤销已有会话。

旧模式使用 `AG_ADMIN_AUTH_FILE` 提供用户名和 HTTP Basic 凭据。两个环境变量不能同时设置；单密码会话接口不接受 Basic 凭据。两个变量都未设置时，密码会话接口报告未启用，旧 Basic 守卫也不启用。实现入口见 [`server/admin/access.py` 的 `install_admin_guard()` 和 `validate_environment()`](../server/admin/access.py)。

## 会话接口

| 方法与路径 | 要求 | 成功结果 |
| --- | --- | --- |
| `POST /api/gm/auth/login` | JSON 正文仅含 `password`，`Origin` 与配置一致 | 返回 `csrf_token`、`expires_at`，设置会话 cookie |
| `GET /api/gm/auth/session` | 携带 cookie | 返回启用与登录状态；已登录时返回 CSRF 和到期时间 |
| `POST /api/gm/auth/logout` | 有效会话、`Origin`、`X-Admin-CSRF` | 撤销本会话并清除 cookie |
| `POST /api/gm/auth/password` | 有效会话、`Origin`、`X-Admin-CSRF`，正文仅含 `current_password`、`new_password` | 原子替换摘要，撤销全部会话，返回 `reauthenticate: true` |

cookie 名为 `__Host-v5_admin`，具有 `Secure`、`HttpOnly`、`SameSite=Strict` 和 `Path=/` 属性。服务端只保存令牌摘要和独立 CSRF 值；会话在进程内保存，重启后需重新登录，绝对有效期不随轮询延长。

前端先请求 `session`，登录后把 CSRF 值保存在页面内存中。所有管理 API 方法都携带 cookie 和 `X-Admin-CSRF`，包括具有写副作用的 GET。非 GET/HEAD 请求还要求正确的 `Origin`。认证路径不接受查询参数。

401 表示需要重新登录，403 表示来源或 CSRF 校验失败，429 按 `Retry-After` 等待，503 表示认证配置不可用。不要自动重试无法确定结果的改密或资产写操作。

## 保护范围与限制

应用级守卫覆盖 `/api/gm`、GM 蓝图及函数别名、旧资源版本入口和管理页面。控制台页面可加载登录界面，但管理数据与写操作仍受保护。SDK、游戏协议和普通游戏资源不使用该会话。

每个 IP 每 60 秒最多 5 次口令验证，全局每 60 秒最多 30 次，同时最多执行 2 次 PBKDF2 验证。活跃会话最多 64 个，超出时撤销最旧会话。常量和预算预占逻辑见 [`server/admin/session_auth.py` 的 `AuthState.reserve_attempt()`](../server/admin/session_auth.py)。

改密会在认证文件旁保留旧摘要备份，再通过私有临时文件原子替换。备份仍应按秘密保护。会话与限流状态只在同一进程内共享，不能作为多 worker 的共享认证存储或网络层 DDoS 防护。

## 反向代理

默认不信任转发头。代理必须保留真实外部 `Host`，设置 `X-Forwarded-Proto`，并追加真实 `X-Forwarded-For`；只有 `trusted_proxies` 明确列出的直连代理地址才能提供这些信息。

只填写实际代理的 CIDR，例如 `127.0.0.1/32` 或 `::1/128`，不要填写整个客户端网段。服务从右向左处理 XFF，忽略伪造的左侧前缀，不使用 `X-Forwarded-Host`。客户端不能直接访问受信代理的内部入口。

启用后只接受配置的 HTTPS 源，直接 HTTP 管理请求会被拒绝。CORS 只允许匹配源、凭据和明确声明的请求头，认证与管理响应使用 `Cache-Control: no-store`。完整检查顺序见 [`server/admin/session_auth.py` 的 `install()`](../server/admin/session_auth.py)。
