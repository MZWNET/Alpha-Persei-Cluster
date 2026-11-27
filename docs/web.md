# Web 控制面板指南

控制面板用于管理存档、账号、资源、AI 配置和服务运行参数。源码位于 `server/web/`，服务端入口为 `/web/gm_console.html`。

## 使用

启动服务后，通过服务地址访问：

```text
https://服务器地址:端口/web/gm_console.html
```

Linux 向导会在配置完成时输出实际地址。启用密码认证后，先登录再使用管理接口；HTTPS 源、会话和反向代理要求见 [认证指南](admin-auth.md)。

页签可通过 URL hash 直接打开，例如 `#accounts`。外观参数使用 `?theme=dark` 或 `?theme=system`。

## 开发

在前端目录安装锁定依赖并启动开发服务器：

```sh
cd server/web
pnpm install --frozen-lockfile
pnpm dev
```

开发服务器端口与 API 代理见 [`server/web/vite.config.ts` 的 `server`](../server/web/vite.config.ts)。

类型检查与构建：

```sh
pnpm check
pnpm build
```

构建写入 `server/web_static/`。Vite 生成页面后，`scripts/inline.mjs` 同时生成可直接打开的单文件 `control-panel.html` 和服务端入口 `gm_console.html`，不会清空目录中的其他静态资产。

`pnpm preview` 和 `pnpm shot` 等命令以 [`server/web/package.json` 的 `scripts`](../server/web/package.json) 为准。页面通过 [`server/web/src/lib/api.ts`](../server/web/src/lib/api.ts) 调用管理 API。
