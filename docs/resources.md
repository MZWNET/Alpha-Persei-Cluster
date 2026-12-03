# 资源分发与下载

## 选择分发方案

Web 控制面板的资源分发页分为「渠道分发」「资源下载」「清单与更新」三个页签（[`ResourcesPanel`](../server/web/src/features/resources/ResourcesPanel.tsx)）。在「渠道分发」中分别设置 PC、Android 和 iOS 的清单与保险方案，每个渠道独立保存选择，应用渠道选择后才生效。

各渠道默认选项 `auto` 会选用同渠道最新已就绪的原生清单。在 Windows 服务端上，「启动配置」提供「PC 游戏安装目录」设置及快捷方式探测/目录校验（[`versions.find_client_installations()`](../server/resource_delivery/versions.py)、[`LaunchForm`](../server/web/src/features/launch-settings/LaunchForm.tsx)）；当本机 PC 客户端连接服务端时，若该目录中的 `AssetHash_Info.bytes` 摘要与已登记的原生 PC 清单匹配，`auto` 会优先选用匹配的原生 PC 清单（[`manifests._selection()`](../server/resource_delivery/manifests.py)）。

在「清单与更新」中生成兼容副本时，选择同渠道已核验的原生 BASE，填写目标安装包版本、资源版本和名称，先预览再生成。派生副本复用 BASE 的语音内容，不能再次作为 BASE；生成副本不会自动改变渠道选择。副本可移入回收区或恢复，回收区中的派生副本可进一步确认「彻底删除」以清理对应的生成目录与回收记录（[`manifests.delete_manifest()`](../server/resource_delivery/manifests.py)）。仓库同时内置了恢复的 iOS 229（`native-ios-29e8f745e8ec`）与 PC 227（`native-pc-4af2a0111d06`）等原生清单快照（登记清单见 [`native_manifest_sources.json`](../server/resource_delivery/data/native_manifest_sources.json)）。

以下事实直接从代码读取，不在文档中复制版本或文件名清单：

- 当前业务版本与版本配置：[`versions.get_current_version()` 和 `get_version_config()`](../server/resource_delivery/versions.py)。
- 官方版本探测、清单下载与差异：[`versions.probe_official_latest()`、`download_official_manifest()` 和 `calculate_manifest_diff()`](../server/resource_delivery/versions.py)。
- 渠道选择、有效清单与客户端分发条目：[`manifests.get_status()`、`get_platform_config()` 和 `distribution_entries()`](../server/resource_delivery/manifests.py)。
- 派生文件名与内容摘要：[`manifests.preview_profile()`](../server/resource_delivery/manifests.py)。

## 资源存储位置

资源分发页的“资源存储位置”浏览和保存的是**运行服务端的机器**上的路径。保存后使用 `pc/`、`android/`、`ios/` 子目录，旧根目录保留为只读来源，不会自动搬迁整库资源。

切换目录前应暂停并等待传输与索引结束。`CDN_CACHE_DIR` 或各平台目录环境变量具有覆盖作用；存在覆盖时，先在环境中移除覆盖再使用面板配置。路径解析、历史目录与保存规则见 [`storage.Storage`](../server/resource_delivery/storage.py)。

## 主动下载

在「资源下载」页签的“主动下载管理”中选择渠道、清单和范围：

- **必须**：主清单中的非延迟资源。
- **扩展**：清单声明的延迟资源。
- **全部**：所选资源与附加语音的完整范围。

“分析并加入队列”只准备任务，确认开始后才会下载。主清单入队时会自动检查并补全缺失的语音清单索引（[`download_index.voice_manifest_status()`](../server/resource_delivery/cdn/download_index.py)、[`download_queue`](../server/resource_delivery/cdn/download_queue.py)）。队列支持暂停、继续、取消、重试、排序、调整并行任务数和文件并发数。客户端被动回源优先，主动任务让出传输后，会根据已验证缓存恢复。只有通过完整性校验的文件才进入可复用缓存，下载与回源通过资源目录下的 `.cdn-asset-locks.v1.lock` 协调并发写入（[`integrity.py`](../server/resource_delivery/cdn/integrity.py)）。

被动回源模式由服务启动参数或控制面板显式设置，模式含义见 [Linux 指南](linux.md#启动与检查)。

## 命令行

以下命令在仓库或发行包根目录执行。默认连接本机运行中的服务端：

```sh
python -m server.tools.assets.download_assets --platform pc --scope all
python -m server.tools.assets.download_assets --platform ios --profile "方案短ID" --scope extended --analyze
python -m server.tools.assets.download_assets --platform pc --profile "方案短ID" --voice zh --voice ja --scope all --analyze
python -m server.tools.assets.download_assets --platform ios --manifest "完整清单名.bytes" --manifest-only --voice zh --voice ja
```

无运行中的服务端时，显式使用独立模式：

```sh
python -m server.tools.assets.download_assets --standalone --platform android --manifest "完整清单名.bytes" --scope required
```

`--voice-only` 必须与至少一个 `--voice` 一起使用；`--server-url` 指定其他服务端，`--workers` 设置文件并发窗口。独立模式与在线服务共用队列目录和跨进程门控。Ctrl+C 暂停任务，保留完整缓存。

完整参数以 `python -m server.tools.assets.download_assets --help` 和 [`server/tools/assets/download_assets.py` 的参数解析器](../server/tools/assets/download_assets.py) 为准。
