# Web 控制面板指南

控制面板用于管理存档、账号、资源、AI 配置和服务运行参数。源码位于 `server/web/`，服务端入口为 `/web/`。

## 使用

启动服务后，通过服务地址访问：

```text
https://服务器地址:端口/web/
```

Linux 向导会在配置完成时输出实际地址。启用密码认证后，先登录再使用管理接口；HTTPS 源、会话和反向代理要求见 [认证指南](admin-auth.md)。

页签可通过 URL hash 直接打开，例如 `#accounts`、`#battlepass`。外观参数使用 `?theme=dark` 或 `?theme=system`；在「其他设置」中还可配置控制台皮肤预设、强调色、圆角、卡片透明度与模糊度以及渐变、点阵或自定义壁纸背景（配置存于浏览器 `localStorage` 的 `gm_skin_config`，壁纸文件存于 IndexedDB `gm_skin_assets`）。操作反馈统一采用右上角 Toast 通知与原生确认弹窗。

- **状态总览**：[`ModuleMatrix`](../server/web/src/features/overview/ModuleMatrix.tsx) 从后端 [`gm_service_modules.py`](../server/storage/gm_service_modules.py) 获取模块目录，支持按分层计数筛选、关键词搜索与实时端口监听状态展示。
- **战令信息**：独立的 [`BattlePassPanel`](../server/web/src/features/battlepass/BattlePassPanel.tsx)（`#battlepass`）提供战令档位、月卡权益与充值状态重设。
- **开发信息与贡献者图表**：[`AgreementPanel`](../server/web/src/features/agreement/AgreementPanel.tsx) 的「开发信息」页签支持在页面内增改、调整排序并重置 IDE 与模型贡献者图表，自定义结果仅在编辑后写入浏览器 `localStorage`。

## 开发

前端使用 SolidJS 2、`@solidjs/web` 和 `@lucide/solid`，样式使用 Tailwind CSS 4，开发服务器与构建由 Vite 提供。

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

格式化、静态检查、未使用代码检查与测试：

```sh
pnpm format
pnpm format:check
pnpm lint
pnpm lint:fix
pnpm knip
pnpm test
```

严格 TypeScript 选项见 [`tsconfig.json` 的 `compilerOptions`](../server/web/tsconfig.json)，TypeScript 7 的 `typescript-native-bridge` 映射由 [`pnpm-workspace.yaml` 的 `catalog` 和 `overrides`](../server/web/pnpm-workspace.yaml) 配置。oxlint 在 [`oxlint.config.ts`](../server/web/oxlint.config.ts) 中启用 `@mzwing/oxc-config` 的 SolidJS 和 TypeScript 配置，`pnpm lint` 通过 `--tsconfig` 运行类型感知检查。

构建写入 `server/web/dist/`，Vite 会清空并重建该目录。`server/web/public/` 存放需保留的静态资源，Vite 会将其复制到构建输出。构建只产出一个入口 `index.html`，服务端在 `/web/` 和 `/web/agreement.html` 都返回它，后者由前端渲染游戏客户端使用的关于与协议页。

`pnpm preview` 等命令以 [`server/web/package.json` 的 `scripts`](../server/web/package.json) 为准。

### 源码职责

- 页面按 `src/features/<feature>/` 组织，例如 [`GachaPanel`](../server/web/src/features/gacha/GachaPanel.tsx)；共享组件位于 `src/components/`，按 `shell`、`layout`、`ui`、`items`、`feedback` 分组。
- 管理 API 按领域拆分在 `src/api/`，共享请求入口为 [`apiRequest`](../server/web/src/api/client.ts)。
- `src/state/` 提供主题（`theme.tsx`）、皮肤（`skin.tsx`）与全局通知（`toast.tsx`）Provider，`src/components/feedback/ConfirmDialog.tsx` 提供确认弹窗；`src/hooks/`、`src/lib/` 与 `src/data/` 分别存放通用 hooks、辅助函数和静态数据目录。
