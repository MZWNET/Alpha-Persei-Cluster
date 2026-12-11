import os
import sys
from functools import lru_cache

from server import SERVER_ROOT

# server_net/core desc is filled from the live ports
SERVICE_MODULES = (
    # 网关与分发链路
    dict(
        id="server_net",
        module="network.server",
        layer="gateway",
        code="网关与客户端握手分流",
        desc=None,
    ),
    dict(
        id="core",
        module="engine.core",
        layer="gateway",
        code="TCP 主循环与网络中枢",
        desc=None,
    ),
    dict(
        id="login",
        module="network.login",
        layer="gateway",
        code="登录洪流与会话管线 (LoginPipeline)",
        desc="10043/10001/10011 登录洪流突发调度",
    ),
    dict(
        id="battle_server",
        module="network.battle",
        layer="gateway",
        code="UDP 物理战斗服 (KCP)",
        desc="20B对称无conv · 局内同步与战毕结算",
    ),
    dict(
        id="https_sdk",
        module="network.http.routes",
        layer="gateway",
        code="HTTPS 原生 SDK 直通鉴权",
        desc="免密直通/区服列表/适龄提示/公告接管",
    ),
    dict(
        id="bilibili_sdk",
        module="network.http.bilibili_sdk",
        layer="gateway",
        code="Bilibili PC SDK 离线适配",
        desc="B 服 SDK 与官方启动器网站接口",
    ),
    dict(
        id="photo_storage",
        module="network.http.photo_storage",
        layer="gateway",
        code="HTTPS 照片上传与本地存储",
        desc="后宅封面与誓约照片本地存取",
    ),
    dict(
        id="cdn_proxy",
        module="resource_delivery.cdn.proxy",
        layer="gateway",
        code="官方 CDN 智能穿透抓包网关",
        desc="双向流式零内存代理落盘",
    ),
    dict(
        id="dns_server",
        module="network.dns",
        layer="gateway",
        code="本地轻量 UDP:53 DNS 服务",
        desc="局域网域名解析与无感劫持",
    ),
    dict(
        id="server_daemon",
        module="admin.daemon",
        layer="gateway",
        code="双进程守护与崩溃自愈巡检",
        desc="心跳保活/异常捕获/崩溃自愈重启机制",
    ),
    dict(
        id="resource_manifests",
        module="resource_delivery.manifests",
        layer="gateway",
        code="多端资源分发与原生清单仓库",
        desc="PC/Android/iOS 分发策略与派生清单生成",
    ),
    dict(
        id="resource_storage",
        module="resource_delivery.storage",
        layer="gateway",
        code="服务器共享资源根目录存储引擎",
        desc="动态存储根切换与历史只读兼容",
    ),
    dict(
        id="cdn_download_queue",
        module="resource_delivery.cdn.download_queue",
        layer="gateway",
        code="全局持久下载队列与去重执行组",
        desc="跨存档共享对象池与队列调度",
    ),
    dict(
        id="cdn_active_downloads",
        module="resource_delivery.cdn.active_downloads",
        layer="gateway",
        code="主动下载并发调度与带宽限速控制",
        desc="动态并发窗口与总限速令牌控制",
    ),
    dict(
        id="cdn_download_index",
        module="resource_delivery.cdn.download_index",
        layer="gateway",
        code="资源与语音预检索引校验",
        desc="不可变资源计划与本地库存预检",
    ),
    dict(
        id="cdn_integrity",
        module="resource_delivery.cdn.integrity",
        layer="gateway",
        code="CDN 分片完整性校验与原子发布",
        desc="校验回读与 .part 原子落盘保护",
    ),
    dict(
        id="cdn_transfer_control",
        module="resource_delivery.cdn.transfer_control",
        layer="gateway",
        code="被动回源优先锁与传输协同",
        desc="客户端被动回源抢占与进程锁协调",
    ),
    dict(
        id="client_version",
        module="network.client_version",
        layer="gateway",
        code="客户端底包与资源版本协商",
        desc="版本对齐与协议兼容性检查",
    ),
    dict(
        id="res_version_manager",
        module="resource_delivery.versions",
        layer="gateway",
        code="渠道资源版本与兼容基线调度",
        desc="Theme 43/44 热切换与版本约束",
    ),
    dict(
        id="http_streaming",
        module="network.http.streaming",
        layer="gateway",
        code="大文件流式 HTTP 传输支撑",
        desc="断点续传与流式分块转发支持",
    ),
    # 中枢引擎与存档数据
    dict(
        id="generator",
        module="engine.generator",
        layer="core_data",
        code="全协议响应生成器与动态组帧引擎",
        desc="业务查库/动态序列化/响应帧装配调度",
    ),
    dict(
        id="codec",
        module="network.protocol.codec",
        layer="core_data",
        code="协议编解码中枢 (Protobuf/结构体)",
        desc="200+ 协议双向序列化与动态逆向组包",
    ),
    dict(
        id="reserve_codec",
        module="network.protocol.reserve_codec",
        layer="core_data",
        code="预备编队与出战队伍编解码",
        desc="sc_63005/cs_63000 编队持久化",
    ),
    dict(
        id="account_db",
        module="storage.account_db",
        layer="core_data",
        code="SQLite 核心数据层",
        desc="每线程独立连接/事务管控/原子持久化",
    ),
    dict(
        id="operations",
        module="engine.operations",
        layer="core_data",
        code="CS协议操作码与业务逻辑分发",
        desc="操作类注册/协议分发/逻辑落库调度",
    ),
    dict(
        id="middleware",
        module="engine.middleware",
        layer="core_data",
        code="会话状态拦截与通用中间件管线",
        desc="上下文保存点管理与响应后置钩子",
    ),
    dict(
        id="save_slot_manager",
        module="storage.save_slot_manager",
        layer="core_data",
        code="多存档槽位与游戏内选服状态机",
        desc="存档切换/选服入口映射与安全锁控制",
    ),
    dict(
        id="save_generator",
        module="storage.save_generator",
        layer="core_data",
        code="标准与自定义开局存档构建器",
        desc="初始账号资产生成与数据库初始化",
    ),
    dict(
        id="save_presets",
        module="storage.save_presets",
        layer="core_data",
        code="预设存档模板库与快速建档配置",
        desc="SDK 选服新建存档模板集合",
    ),
    dict(
        id="gm_api",
        module="admin.api",
        layer="core_data",
        code="Web 控制面板 REST 接口网关",
        desc="控制台全量管理 API 与鉴权路由",
    ),
    dict(
        id="gm_reader",
        module="storage.gm_reader",
        layer="core_data",
        code="只读多维视图聚合与状态读取器",
        desc="总览/背包/角色/存档状态无损投影",
    ),
    dict(
        id="event_bus",
        module="engine.event_bus",
        layer="core_data",
        code="全局事件总线引擎 (EventBus)",
        desc="STAGE_PASS/HERO_UP/ITEM_CHANGE核心广播",
    ),
    dict(
        id="task_listener",
        module="engine.task_listener",
        layer="core_data",
        code="日常与周常任务驱动监听器",
        desc="任务目标判定/进度更新/一键领奖",
    ),
    dict(
        id="illustrated_listener",
        module="domains.heroes.illustrated",
        layer="core_data",
        code="图鉴全量解锁与动态索引体系",
        desc="自机立绘/怪物/神系情报实时穿透",
    ),
    dict(
        id="lazy_timer",
        module="engine.lazy_timer",
        layer="core_data",
        code="跨日刷新与周期惰性定时引擎",
        desc="自然日刷新判定/心跳脉冲/跨周重置",
    ),
    dict(
        id="timer_listeners",
        module="engine.timer_listeners",
        layer="core_data",
        code="周期事件触发与定时回调总线",
        desc="定时重置任务调度与周期事件分发",
    ),
    # 养成、背包与经济系统
    dict(
        id="hero_service",
        module="domains.heroes.service",
        layer="economy",
        code="修正者养成与神格重构系统",
        desc="角色星级、等级、突破与跃迁",
    ),
    dict(
        id="equip_service",
        module="domains.inventory.equipment",
        layer="economy",
        code="刻印赋能与专属钥从同调",
        desc="刻印品阶与神系重构",
    ),
    dict(
        id="servant_service",
        module="domains.heroes.servants",
        layer="economy",
        code="钥从觉醒与沉睡之子召唤系统",
        desc="沉睡之子唤醒/神系专属钥从超越",
    ),
    dict(
        id="chip_service",
        module="domains.inventory.chips",
        layer="economy",
        code="修正者神格芯片管理系统",
        desc="芯片插槽/方案配置/词条自检",
    ),
    dict(
        id="cooperation_skill_server",
        module="network.cooperation",
        layer="economy",
        code="连携奥义与组合技能中枢",
        desc="连携出场计量/熟练度进度/奥义组合",
    ),
    dict(
        id="team_server",
        module="network.team",
        layer="economy",
        code="预设编队与助战派遣服务",
        desc="编队增量记录/关卡推荐阵容持久化",
    ),
    dict(
        id="cultivate_hero_service",
        module="domains.heroes.cultivation",
        layer="economy",
        code="修正者限期委培进度与领奖服务",
        desc="分存档限期委培阶段还原与结算",
    ),
    dict(
        id="inventory_service",
        module="domains.inventory.service",
        layer="economy",
        code="背包物资与全道具资产管理",
        desc="物品、自选箱与表情差量",
    ),
    dict(
        id="shop_service",
        module="domains.commerce.shop",
        layer="economy",
        code="采购商城与计费货架交易系统",
        desc="限购管控与周期重置",
    ),
    dict(
        id="recharge_service",
        module="domains.commerce.recharge",
        layer="economy",
        code="充值发货与累计充值服务中枢",
        desc="计费档位验证/首充双倍与累充结算",
    ),
    dict(
        id="paid_entitlement_service",
        module="domains.commerce.entitlements",
        layer="economy",
        code="付费权益、周卡战令与漏签补发",
        desc="分存档权益策略/月卡与战令游标维护",
    ),
    dict(
        id="mail_service",
        module="domains.mail.service",
        layer="economy",
        code="全服邮件与系统奖励分发",
        desc="补偿/附件/全局邮件分发通道",
    ),
    dict(
        id="fatigue_service",
        module="domains.fatigue.service",
        layer="economy",
        code="体力自然恢复与消耗结算服务",
        desc="360秒滴答递增/耐力药剂核销/溢出暂存",
    ),
    dict(
        id="periodic_gift_service",
        module="domains.commerce.periodic_gifts",
        layer="economy",
        code="周期连续时间礼包与月卡",
        desc="7日/14日/月卡周期订阅管理",
    ),
    dict(
        id="sign_service",
        module="domains.activities.sign",
        layer="economy",
        code="常规签到与累计登录弹窗资格",
        desc="签到表驱动奖励与累计登录判定",
    ),
    dict(
        id="birthday_service",
        module="domains.activities.birthday",
        layer="economy",
        code="年度生日邮件、纪念物与档案补录",
        desc="生日触发邮件派发与纪念道具补回",
    ),
    dict(
        id="support_cosmetic_service",
        module="domains.peripherals.cosmetics",
        layer="economy",
        code="应援邮件装扮附件分发服务",
        desc="按版本增量下发应援外观附件",
    ),
    # 抽卡、主线与常驻挑战
    dict(
        id="draw_service",
        module="domains.gacha.draw",
        layer="gameplay",
        code="4大保底抽卡与防歪机制",
        desc="卡池配置与保底计数",
    ),
    dict(
        id="skin_draw_service",
        module="domains.gacha.skin_draw",
        layer="gameplay",
        code="有限皮肤与场景扭蛋池引擎",
        desc="分层卡池进度追踪与登录态快照",
    ),
    dict(
        id="stage_service",
        module="domains.chapters.stage",
        layer="gameplay",
        code="关卡章节与挑战进度预设",
        desc="主线/困难/支线三表体系/一键全通",
    ),
    dict(
        id="chapter_v2_map_service",
        module="domains.chapters.v2_map",
        layer="gameplay",
        code="章节探索地图进度与回放游标",
        desc="关卡/线索推进映射与临时回放隔离",
    ),
    dict(
        id="chapter_star_reward_service",
        module="domains.chapters.star_rewards",
        layer="gameplay",
        code="章节星级宝箱事务级发奖",
        desc="章节宝箱领取回执与出站状态原子同步",
    ),
    dict(
        id="chapter19_service",
        module="domains.chapters.chapter19",
        layer="gameplay",
        code="第 19 章探测器、档案与观测状态",
        desc="探测器信号与独立观测档案管理",
    ),
    dict(
        id="plot_progress_service",
        module="domains.chapters.plot",
        layer="gameplay",
        code="章节剧情完成统计映射服务",
        desc="持久化通关驱动剧情进度计数",
    ),
    dict(
        id="teach_service",
        module="domains.chapters.teach",
        layer="gameplay",
        code="教学关卡结算与进度记录",
        desc="复用章节持久化记录维护教学通关态",
    ),
    dict(
        id="polyhedron_service",
        module="domains.polyhedron.service",
        layer="gameplay",
        code="多维变量 (肉鸽玩法) 状态机",
        desc="信标选择/终端强化/记忆宝藏探索",
    ),
    dict(
        id="rogueteam_service",
        module="domains.rogueteam.service",
        layer="gameplay",
        code="虚构推演 (肉鸽小队/88xxx) 状态机",
        desc="28科技树/7列分支地图生成与多维掉落",
    ),
    dict(
        id="weekly_challenge_service",
        module="domains.challenges.weekly",
        layer="gameplay",
        code="历战轮回与黑区净化周常中枢",
        desc="梦境再构/黑区异变/周期积分结算",
    ),
    dict(
        id="boss_challenge_cycle",
        module="domains.challenges.boss.cycle",
        layer="gameplay",
        code="梦境挑战周期时钟、队锁与重置",
        desc="东八区周四刷新时钟与原生错误恢复",
    ),
    dict(
        id="mythic_normal_service",
        module="domains.challenges.mythic.normal",
        layer="gameplay",
        code="常规黑区条件星与半周轮换领奖",
        desc="条件星校验与同轮跨难度共享领奖",
    ),
    dict(
        id="mythic_final_service",
        module="domains.challenges.mythic.final",
        layer="gameplay",
        code="失序深区配置队列与挑战代次",
        desc="深区词缀队列与开战身份锁定",
    ),
    dict(
        id="abyss_service",
        module="domains.challenges.abyss.service",
        layer="gameplay",
        code="深渊单人挑战",
        desc="深渊关卡、编队与结算单机化",
    ),
    dict(
        id="equip_explore_service",
        module="domains.challenges.equip_explore.service",
        layer="gameplay",
        code="刻印探索单人挑战",
        desc="刻印探索关卡进度与结算单机化",
    ),
    dict(
        id="heart_demon_service",
        module="domains.challenges.heart_demon.service",
        layer="gameplay",
        code="心魔挑战单人化",
        desc="心魔编队与战斗记录保存",
    ),
    dict(
        id="rank_service",
        module="domains.challenges.rank",
        layer="gameplay",
        code="排行榜本地查询",
        desc="通用与活动排行榜本地投影",
    ),
    dict(
        id="hodur_service",
        module="domains.minigames.hodur.service",
        layer="gameplay",
        code="霍德尔常规探索与任务状态快照",
        desc="探索增量持久化与任务进度投影",
    ),
    dict(
        id="hodur_challenge",
        module="domains.minigames.hodur.challenge",
        layer="gameplay",
        code="霍德尔四首领连战与评分计算",
        desc="原生血量继承与校准积分结算",
    ),
    dict(
        id="enchantment_challenge",
        module="domains.challenges.enchantment",
        layer="gameplay",
        code="联合特训三组关卡刷新与持久化",
        desc="42xxx 联训关卡组词条抽取与刷新",
    ),
    dict(
        id="core_special_challenge",
        module="domains.challenges.core.special",
        layer="gameplay",
        code="迭代特训版本轮换挑战调度",
        desc="面向原版客户端的活动期轮换计算",
    ),
    dict(
        id="core_mode4_reward_service",
        module="domains.challenges.core.mode4_rewards",
        layer="gameplay",
        code="迭代特训 Mode4 奖励护栏",
        desc="有界奖励校验与每队积分模型衔接",
    ),
    dict(
        id="enemy_kill_service",
        module="domains.chapters.enemy_kills",
        layer="gameplay",
        code="战斗记录分类击杀统计服务",
        desc="从客户端战报计数器汇聚分类击杀",
    ),
    dict(
        id="ash_service",
        module="domains.minigames.ash.service",
        layer="gameplay",
        code="灰烬射击首通胶片与永久进度",
        desc="原生关卡增量与永久收集统计",
    ),
    # 活动玩法、沙盘与休闲社交
    dict(
        id="activity_content_service",
        module="domains.activities.content",
        layer="activities",
        code="原生精选活动内容与档案状态隔离",
        desc="官方活动结构加载与存档进度隔离",
    ),
    dict(
        id="activity_lottery",
        module="domains.activities.lottery",
        layer="activities",
        code="限时活动扭蛋与抽奖奖池引擎",
        desc="活动代币消耗/分级奖池与大奖轮换",
    ),
    dict(
        id="autochess_service",
        module="domains.autochess.service",
        layer="activities",
        code="决斗王自走棋 PVE/PVP 对弈",
        desc="自走棋对弈状态机与羁绊结算",
    ),
    dict(
        id="minigame_service",
        module="domains.minigames.service",
        layer="activities",
        code="常驻小游戏与活动玩法调度",
        desc="浮光绎曲音乐会/鸣律探微等",
    ),
    dict(
        id="minigame_point_service",
        module="domains.minigames.points",
        layer="activities",
        code="活动积分奖励统一领奖契约",
        desc="ActivityPointReward 原生领奖统一实现",
    ),
    dict(
        id="warchess_service",
        module="domains.minigames.warchess.service",
        layer="activities",
        code="p49 战棋探索格点与事件队列",
        desc="格点状态确认与确定性事件执行校验",
    ),
    dict(
        id="summer_board_service",
        module="domains.summer.board.service",
        layer="activities",
        code="夏日棋盘探索、奇遇与 NPC 路由",
        desc="六边形步进、奇遇触发与服务端 NPC 规划",
    ),
    dict(
        id="summer_pub_service",
        module="domains.summer.pub",
        layer="activities",
        code="夏日酒馆经营进度同步中枢",
        desc="酒馆经营事实落库与客户端回调对齐",
    ),
    dict(
        id="quanzhou_service",
        module="domains.quanzhou.service",
        layer="activities",
        code="刺桐沙盘航行探索与图鉴收集",
        desc="船员解锁、支线写真与 84/85 专战处理",
    ),
    dict(
        id="osiris_service",
        module="domains.minigames.osiris.service",
        layer="activities",
        code="欧西里斯研究沙盘与增量任务",
        desc="研究进度增量与保存点事务一致性",
    ),
    dict(
        id="skuld_service",
        module="domains.minigames.skuld.service",
        layer="activities",
        code="诗蔻蒂节点追踪与标记变更",
        desc="在线节点变更校验与剧情记忆锚点维护",
    ),
    dict(
        id="skuld_travel_service",
        module="domains.minigames.skuld.travel",
        layer="activities",
        code="空白之梦出游日记与结局结算",
        desc="出游行程属性累计、结局解锁、里程碑领奖与遗留状态自动结算",
    ),
    dict(
        id="pinball_service",
        module="domains.minigames.pinball.service",
        layer="activities",
        code="海拉常驻弹珠台与关卡桥接",
        desc="常驻弹珠台进度与战斗阶段联动",
    ),
    dict(
        id="rogue_card_service",
        module="domains.rogue_card.service",
        layer="activities",
        code="卡牌肉鸽生命周期状态服务",
        desc="前端驱动牌局的后端生命周期管理",
    ),
    dict(
        id="pt_scroll_service",
        module="domains.activities.pt_scroll",
        layer="activities",
        code="联防协议战斗奖励与积分进度",
        desc="联防协议关卡战利品与账号累积进度",
    ),
    dict(
        id="sphero_battle_service",
        module="domains.minigames.sphero.battle",
        layer="activities",
        code="SP Hero 关卡、日常休闲与委托",
        desc="每日战利额度/小游戏与定时委托调度",
    ),
    dict(
        id="vehicle_ball_service",
        module="domains.minigames.vehicle_ball.service",
        layer="activities",
        code="乌洛载体球进度与图鉴奖励",
        desc="载体球任务语义解析与图鉴收藏发放",
    ),
    dict(
        id="admin_cat_explore_service",
        module="domains.admin_cat.explore",
        layer="activities",
        code="弥弥尔猫咪远征探索与日志投影",
        desc="观察站派遣、远征事件审计与叙事日志",
    ),
    dict(
        id="kadas_race_service",
        module="domains.minigames.kadas.service",
        layer="activities",
        code="卡达斯竞速状态与奖励隔离",
        desc="局外竞速配置与常驻/活动奖励隔离",
    ),
    dict(
        id="new_player_service",
        module="domains.new_player.service",
        layer="activities",
        code="新手引导与累计/等级/签到奖励",
        desc="实验性新档引导与普通档新手阶段领奖",
    ),
    dict(
        id="backhome_service",
        module="domains.backhome.service",
        layer="activities",
        code="游园街委托与后宅烹饪经营",
        desc="游园街委托/全菜谱研发/好感度",
    ),
    dict(
        id="idol_service",
        module="domains.backhome.idol_ops",
        layer="activities",
        code="后宅偶像出战选择",
        desc="偶像出战修正者设置",
    ),
    dict(
        id="trust_service",
        module="domains.heroes.trust",
        layer="activities",
        code="修正者好感度与心境羁绊系统",
        desc="信物交互/心境物语/剧情语音解锁",
    ),
    dict(
        id="oath_service",
        module="domains.commerce.oath",
        layer="activities",
        code="修正者誓约系统与专属婚书",
        desc="纯爱信物交付/誓约仪式/婚书落盘",
    ),
    dict(
        id="peripheral_service",
        module="domains.peripherals.service",
        layer="activities",
        code="外围系统与个性化偏好配置",
        desc="大厅场景/音乐切换/名片装扮",
    ),
    dict(
        id="archive_service",
        module="domains.activities.archive",
        layer="activities",
        code="图鉴档案与剧情画廊收集系统",
        desc="敌兵图鉴/插画原画/音乐唱片收藏",
    ),
    dict(
        id="resident_music_service",
        module="domains.activities.music",
        layer="activities",
        code="常驻音游完成度与任务映射",
        desc="音游曲目完成事实校验与历史补发",
    ),
    dict(
        id="worldview_service",
        module="domains.chapters.worldview",
        layer="activities",
        code="世界观词条目录与安全下发",
        desc="默认开放世界观图鉴与客户端投影",
    ),
    # AI 智能中枢与成就
    dict(
        id="ai_bot_service",
        module="domains.ai.bot_service",
        layer="ai_suite",
        code="AI 修正者大语言对话中枢",
        desc="多模型大语言交互与人设拟真",
    ),
    dict(
        id="ai_worldbook",
        module="domains.ai.worldbook",
        layer="ai_suite",
        code="AI 世界书提示词组装",
        desc="世界书、人设与角色名册注入",
    ),
    dict(
        id="ai_api_profiles",
        module="domains.ai.api_profiles",
        layer="ai_suite",
        code="分存档隔离的 AI 模型配置档案",
        desc="独立凭据托管与接口档位切换",
    ),
    dict(
        id="ai_calendar",
        module="domains.ai.calendar",
        layer="ai_suite",
        code="本地万年历与节日/节气/生日引擎",
        desc="公农历节气解算与修正者生日联动",
    ),
    dict(
        id="ai_translator",
        module="domains.ai.translator",
        layer="ai_suite",
        code="多线程节日与生日问候转译调度",
        desc="异步邮件问候文案生成与推送队列",
    ),
    dict(
        id="ai_proactive_service",
        module="domains.ai.proactive_service",
        layer="ai_suite",
        code="每日登录主动问候与触发器",
        desc="登录触发修正者私信主动问候推送",
    ),
    dict(
        id="ai_history_manager",
        module="domains.ai.history_manager",
        layer="ai_suite",
        code="客户端会话日志只读解析与补全",
        desc="优先对齐客户端 friend 会话日志文件",
    ),
    dict(
        id="achievement_service",
        module="domains.achievement.service",
        layer="ai_suite",
        code="成就动态自愈引擎中枢",
        desc="成就进度与弹窗事件",
    ),
)


@lru_cache(maxsize=1)
def _kernel_module_files():
    files = {}
    for path in SERVER_ROOT.rglob("*.py"):
        parts = path.relative_to(SERVER_ROOT).with_suffix("").parts
        if parts[0] in ("tests", "tools", "web"):
            continue
        if parts[-1] == "__init__":
            parts = parts[:-1]
        files[os.path.normcase(str(path.resolve()))] = ".".join(("server", *parts))
    return files


def kernel_module_runtime():
    files = _kernel_module_files()
    loaded = set()
    for module in sys.modules.copy().values():
        filename = getattr(module, "__file__", None)
        if isinstance(filename, str) and not getattr(
            getattr(module, "__spec__", None), "_initializing", False
        ):
            name = files.get(os.path.normcase(os.path.abspath(filename)))
            if name:
                loaded.add(name)
    return dict(available=sorted(files.values()), loaded=sorted(loaded))


def service_module_rows(runtime, *, sdk_state, battle_port, sdk_desc, game_desc):
    available = set(runtime["available"])
    loaded = set(runtime["loaded"])
    rows = []
    for row in SERVICE_MODULES:
        module = f"server.{row['module']}"
        if row["id"] == "https_sdk" and sdk_state == "ready":
            state, status, tone = "serving", "监听就绪", "success"
        elif row["id"] == "https_sdk" and sdk_state == "error":
            state, status, tone = "error", "监听失败", "danger"
        elif row["id"] == "battle_server" and battle_port == 0:
            state, status, tone = "disabled", "已关闭", "default"
        elif module in loaded:
            state, status, tone = "loaded", "已加载", "success"
        elif module in available:
            state, status, tone = "available", "待加载", "default"
        else:
            state, status, tone = "unknown", "状态未上报", "default"
        desc = {"server_net": sdk_desc, "core": game_desc}.get(row["id"], row["desc"])
        rows.append(
            dict(
                row,
                name=row["module"],
                desc=desc,
                runtime_state=state,
                status=status,
                tone=tone,
            )
        )
    return rows
