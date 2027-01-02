# 多维变量周刷新协议

## 周期与活动帧

多维历程使用东八区每周一 05:00:00 作为周期边界，每周期持续七天，与宿主机时区无关。周期开始时间戳同时作为周期水位，结束时间为下一周期开始时间。

| 协议 | 数据契约 |
| --- | --- |
| `11001` | 活动全量列表中的多维活动使用本周期 `start_time`、`stop_time` 和配置中的活动 ID |
| `11003` | 活动增量使用与全量列表相同的活动生成器和周期值 |
| `18001` | 多维总览携带当前存档的历程、终端和局内状态 |

活动 ID 由静态配置提供，见 [`weekly.get_polyhedron_activity()`](../../server/domains/challenges/weekly.py) 和 [`versions.get_version_config()`](../../server/resource_delivery/versions.py)。

## 存档刷新规则

[`PolyhedronRunManager.check_and_refresh_policy_cycle()`](../../server/domains/polyhedron/service.py) 在事务内维护周期水位：

- 首次建立基线时保留已有历程经验和领取记录。
- 跨越周期时清零货币 `45` 的历程经验，并删除 `polyhedron_policy_claimed` 中的历程领取记录。
- 货币 `46` 的终端经验、终端培养、角色与信标解锁、难度记录和当前局内对局不因周刷新重置。
- 时钟回退不会降低水位或重新开放已领取奖励。
- 任一步骤或必要响应帧编码失败时，事务与通知一起回滚。

## 在线跨周通知

在线跨周事件按以下顺序准备必要帧：

1. `11003`：新周期活动。
2. `17023`：货币变化。
3. `18001`：刷新后的多维总览。

尚未建立玩法元数据的存档不因时间事件收到初始化帧。定时入口与通知提交见 [`timer_listeners.on_polyhedron_weekly_reset()`](../../server/engine/timer_listeners.py)。
