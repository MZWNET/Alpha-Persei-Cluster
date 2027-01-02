# 资源分发与下载

## 资源清单与分发

Web 控制面板的资源分发页（[`ResourcesPanel`](../server/web/src/features/resources/ResourcesPanel.tsx)）统一管理 PC、Android 和 iOS 的主动下载任务与资源存储位置，服务端对外固定分发内置的单版本资源清单（`versions.BUILD_334_CONFIG`）。

以下事实直接从代码读取，不在文档中复制版本或文件名清单：

- 业务版本与静态配置：[`versions.CURRENT_VERSION`、`BUILD_334_CONFIG`、`get_current_version()` 和 `get_version_config()`](../server/resource_delivery/versions.py)。
- 内置清单元数据、渠道配置与客户端分发条目：[`manifests.native_source()`、`get_platform_config()` 和 `distribution_entries()`](../server/resource_delivery/manifests.py)，原始记录见 [`native_manifest_sources.json`](../server/resource_delivery/data/native_manifest_sources.json)。
- 清单下载状态与语音清单准备：[`versions.manifest_download_status()`、`download_official_manifest()` 和 `prepare_voice_manifests()`](../server/resource_delivery/versions.py)。

## 资源存储位置

资源分发页的“资源存储位置”浏览和保存的是**运行服务端的机器**上的路径。保存后使用 `pc/`、`android/`、`ios/` 子目录，旧根目录保留为只读来源，不会自动搬迁整库资源。

切换目录前应暂停并等待传输与索引结束。`CDN_CACHE_DIR` 或各平台目录环境变量具有覆盖作用；存在覆盖时，先在环境中移除覆盖再使用面板配置。路径解析、历史目录与保存规则见 [`storage.Storage`](../server/resource_delivery/storage.py)。

## 主动下载

在资源分发页的“主动下载管理”中选择渠道、清单（留空时默认使用对应渠道的内置清单）和范围：

- **必须**：主清单中的非延迟资源。
- **扩展**：清单声明的延迟资源。
- **全部**：所选资源与附加语音的完整范围。

“分析并加入队列”只准备任务，确认开始后才会下载。主清单入队时会自动检查并补全缺失的语音清单索引（[`download_index.voice_manifest_status()`](../server/resource_delivery/cdn/download_index.py)、[`download_queue`](../server/resource_delivery/cdn/download_queue.py)）。队列支持暂停、继续、取消、重试、排序、调整并行任务数和文件并发数。客户端被动回源优先，主动任务让出传输后，会根据已验证缓存恢复。只有通过完整性校验的文件才进入可复用缓存，下载与回源通过资源目录下的 `.cdn-asset-locks.v1.lock` 协调并发写入（[`integrity.py`](../server/resource_delivery/cdn/integrity.py)）。

被动回源模式由服务启动参数或控制面板显式设置，模式含义见 [Linux 指南](linux.md#启动与检查)。

## 命令行

以下命令在仓库或发行包根目录执行。默认连接本机运行中的服务端：

```sh
python -m server.tools.assets.download_assets --platform pc --scope all
python -m server.tools.assets.download_assets --platform ios --scope extended --analyze
python -m server.tools.assets.download_assets --platform pc --voice zh --voice ja --scope all --analyze
python -m server.tools.assets.download_assets --platform ios --manifest "完整清单名.bytes" --manifest-only --voice zh --voice ja
```

无运行中的服务端时，显式使用独立模式：

```sh
python -m server.tools.assets.download_assets --standalone --platform android --manifest "完整清单名.bytes" --scope required
```

`--voice-only` 必须与至少一个 `--voice` 一起使用；`--server-url` 指定其他服务端，`--workers` 设置文件并发窗口。独立模式与在线服务共用队列目录和跨进程门控。Ctrl+C 暂停任务，保留完整缓存。

完整参数以 `python -m server.tools.assets.download_assets --help` 和 [`server/tools/assets/download_assets.py` 的参数解析器](../server/tools/assets/download_assets.py) 为准。
