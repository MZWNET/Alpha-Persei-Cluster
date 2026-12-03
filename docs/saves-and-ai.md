# 存档与 AI 指南

## 创建、选择与删除存档

游戏选区的“新建存档”提供完整开荒、跳过序章和快速体验三种预设。快速体验从 70 级开始并预通前五章。各存档使用独立 UID 和数据库，预设参数见 [`server/storage/save_presets.py` 的 `PRESET_SLOTS`](../server/storage/save_presets.py)。

进入新建模式后，重新获取区服列表，再选择预设。创建或删除后，也重新获取区服列表。列表查询只读取状态，不执行创建或删除；远程客户端快速连续查询时，服务会等待后续网关动作，客户端应等待该响应再继续操作。

Web 顶部用于切换当前管理的存档，“存档管理”可按预设或自定义参数生成新档。自定义项包括名称、UID、等级、昵称、剧情与功能引导、预通关、新手任务和助力邮件。未启用且非待重启或下次启动目标的存档支持重命名（[`save_slot_manager.rename_save()`](../server/storage/save_slot_manager.py)、[`RenameSaveDialog`](../server/web/src/features/saves/SavePreview.tsx)），重命名会保留 `.db` 后缀与选区槽位，并先备份存档与槽位注册表；删除会先备份，再移入回收区。

GM 控制台发送的邮件与派发审计记录均保存在当前存档中（[`MailService.send_audited_mail()`](../server/domains/mail/service.py)），按当前存档展示历史与信箱状态。

## 命令行生成

以下命令在仓库或发行包根目录执行：

```sh
python -m server.storage.save_generator --name "新的旅程"
python -m server.storage.save_generator --name "进阶开局" --level 70 --skip-intro --skip-feature-guides --clear-through 5 --noob-tasks-ready
```

`--preview` 只预览，不创建数据库；`--uid`、`--nick` 和 `--no-support-mail` 分别指定 UID、昵称和关闭助力邮件。等级范围为 1—100，UID 为 1—12 位正整数。保留 501 剧情时，在游戏中取名。完整参数通过 `python -m server.storage.save_generator --help` 查看。

直接启动 Python 服务时用 `python -m server.main --db "存档名.db"` 挂载指定存档；Linux 保存配置或临时覆盖使用 `sh scripts/server.sh run --db "存档名.db"`。

## 旧档升级

先停止正在使用目标数据库的服务。在仓库根目录预览升级，`--db` 传入 `server/` 下的存档文件名：

```sh
python -m server.tools.saves.upgrade_legacy_saves --db account.db
```

确认报告后执行：

```sh
python -m server.tools.saves.upgrade_legacy_saves --db account.db --apply
```

`--apply` 会先备份再写入。只有显式传入 `--legacy-config` 或 `--legacy-env` 时才导入旧 AI 配置。工具会保留既有业务数据，不向输出打印密钥。

## AI 配置与问候

在“AI 修正者”中新建或编辑 API 配置并保存，再选择当前存档的默认 API；角色可跟随默认配置或单独绑定。配置和密钥存入对应存档，新档不会继承其他存档的密钥。

- **模型池、模型列表与试聊**：每个 API 配置可维护可选模型池，支持向服务商 `/models` 接口拉取可用模型（[`bot_service.list_models()`](../server/domains/ai/bot_service.py)）并在对话界面按角色快速切换；配置页提供「独立模型试聊」（`/api/gm/aichat/test_chat`、[`bot_service.test_plain_chat()`](../server/domains/ai/bot_service.py)），使用已保存配置做单次连通试聊而不写入角色会话。
- **表情与游戏邮件工具**：对话界面支持搜索并发送原生游戏表情，可选表情按当前账号解锁状态过滤（[`stickers.py`](../server/domains/ai/stickers.py)）；当玩家在对话中请求补给或物品时，AI 可调用游戏邮件工具按物品白名单与限额校验后向当前存档投递带附件邮件并记录审计回执（[`game_tools.py`](../server/domains/ai/game_tools.py)、[`MailService.send_ai_chat_mail()`](../server/domains/mail/service.py)）。
- **上下文预算与摘要压缩**：对话按配置的 `context_window_tokens` 预算裁剪提示词与历史消息（[`bot_service.fit_context()`](../server/domains/ai/bot_service.py)）；对话界面可查看实时 Token 占用并手动触发上下文压缩（[`compaction.py`](../server/domains/ai/compaction.py)、`/api/gm/aichat/context`、`/api/gm/aichat/compact`），摘要按所覆盖消息的 SHA-256 指纹校验，仅在会话历史变化或清空后失效重算。

角色问候策略包括：

- `all`：每日首次登录以及符合角色设置的特殊日期。
- `birthday`：生日。
- `holiday`：节日和节气。
- `none`：关闭主动问候。

同一天符合多个事件时可合并为一条角色私聊。除登录与日历问候外，关卡通过/首次通关、十连/单抽 S 级、角色解锁/换装/誓约、好感提升与后宅互动等近期局内事件会写入内存观察队列（[`event_memory.py`](../server/domains/ai/event_memory.py)），在未启用免打扰且角色策略允许时按事件冷却时间触发主动私聊（[`proactive_service.submit_event_greeting()`](../server/domains/ai/proactive_service.py)）。未配置所需凭据时不会发起模型请求。策略与事件选择见 [`server/domains/ai/proactive_service.py` 的 `greeting_plan()`](../server/domains/ai/proactive_service.py)。

客户端聊天 JSONL 是用户可见历史的首选来源，当前存档数据库用于补缺和去重。服务端只读取客户端历史目录，不同步、清空或修复这些文件。聊天历史读取见 [`server/domains/ai/history_manager.py`](../server/domains/ai/history_manager.py)。
