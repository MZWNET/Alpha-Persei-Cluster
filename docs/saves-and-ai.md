# 存档与 AI 指南

## 创建、选择与删除存档

游戏选区的“新建存档”提供完整开荒、跳过序章和快速体验三种预设。快速体验从 70 级开始并预通前五章。各存档使用独立 UID 和数据库，预设参数见 [`server/storage/save_presets.py` 的 `PRESET_SLOTS`](../server/storage/save_presets.py)。

进入新建模式后，重新获取区服列表，再选择预设。创建或删除后，也重新获取区服列表。列表查询只读取状态，不执行创建或删除；远程客户端快速连续查询时，服务会等待后续网关动作，客户端应等待该响应再继续操作。

Web 顶部用于切换当前管理的存档，“存档管理”可按预设或自定义参数生成新档。自定义项包括名称、UID、等级、昵称、剧情与功能引导、预通关、新手任务和助力邮件。删除会先备份，再移入回收区。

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

角色问候策略包括：

- `all`：每日首次登录以及符合角色设置的特殊日期。
- `birthday`：生日。
- `holiday`：节日和节气。
- `none`：关闭主动问候。

同一天符合多个事件时可合并为一条角色私聊。未配置所需凭据时不会发起模型请求。策略与事件选择见 [`server/domains/ai/proactive_service.py` 的 `greeting_plan()`](../server/domains/ai/proactive_service.py)。

客户端聊天 JSONL 是用户可见历史的首选来源，当前存档数据库用于补缺和去重。服务端只读取客户端历史目录，不同步、清空或修复这些文件。聊天历史读取见 [`server/domains/ai/history_manager.py`](../server/domains/ai/history_manager.py)。
