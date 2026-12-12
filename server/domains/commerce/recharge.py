"""
recharge_service.py — 充值发货与累计充值服务中枢 (Recharge & Pay Domain Service)

职责：
1. 充值发货处理：精准识别 PaymentCfg 商品类型，移转之辉/月卡/礼包真实发货入库，支持首充双倍；
2. 累计充值积分：根据支付金额（分）自动累加并持久化到 user_recharge 表；
3. 登录洪流驱动：为 sc_34007 (累充状态) 与 sc_34021 (首充状态) 提供实时数据库动态下发；
4. 累充档位领奖：处理 cs_34012 -> sc_34013 (常驻累充) 与 cs_34118 -> sc_34119 (版本限时累充)，
   自动按照 TotalRechargeCfg 发放道具/修正凭证/高级材料，记录已领档位并防重复领取。
"""

import contextlib
import copy
import json
import logging
import os
import re
import threading
import time
from types import SimpleNamespace
from typing import Any

from server import SERVER_ROOT

logger = logging.getLogger("recharge_service")

_PAYMENT_SPECS: tuple[tuple[int, int, int, int, str, str, int], ...] = (
    # Shifted Flowers (Type 1)
    (1, 600, 6, 1, "com.yongshi.tenojo.diamond01", "60移转之花", 60),
    (2, 3000, 30, 1, "com.yongshi.tenojo.diamond02", "300移转之花", 300),
    (3, 9800, 98, 1, "com.yongshi.tenojo.diamond03", "980移转之花", 980),
    (4, 19800, 198, 1, "com.yongshi.tenojo.diamond04", "1980移转之花", 1980),
    (5, 32800, 328, 1, "com.yongshi.tenojo.diamond05", "3280移转之花", 3280),
    (6, 64800, 648, 1, "com.yongshi.tenojo.diamond06", "6480移转之花", 6480),
    # Monthly Card (Type 2)
    (7, 3000, 30, 2, "com.yongshi.tenojo.monthcard", "月卡", 300),
    (101, 3000, 30, 2, "com.yongshi.tenojo.monthlycard", "恒定观测", 300),
    (
        111,
        2100,
        21,
        2,
        "com.yongshi.tenojo.monthlycardreturn",
        "恒定观测-特权折扣",
        300,
    ),
    (241, 2700, 27, 2, "com.yongshi.tenojo.monthlycardsale01", "恒定观测-9折", 300),
    (242, 2400, 24, 2, "com.yongshi.tenojo.monthlycardsale02", "恒定观测-8折", 300),
    (243, 2100, 21, 2, "com.yongshi.tenojo.monthlycardsale03", "恒定观测-7折", 300),
    # Battle Pass (Type 3)
    (8, 6800, 68, 3, "com.yongshi.tenojo.passport01", "基础合约", 0),
    (9, 12800, 128, 3, "com.yongshi.tenojo.passport02", "进阶合约", 0),
    (201, 6800, 68, 3, "com.yongshi.tenojo.battlepass01", "进阶合约", 0),
    (202, 12800, 128, 3, "com.yongshi.tenojo.battlepass02", "深度合约", 0),
    (203, 6000, 60, 3, "com.yongshi.tenojo.battlepass03", "进阶合约升级", 0),
    (211, 4700, 47, 3, "com.yongshi.tenojo.battlepassreturn01", "进阶合约-特权折扣", 0),
    (212, 8900, 89, 3, "com.yongshi.tenojo.battlepassreturn02", "深度合约-特权折扣", 0),
    (
        213,
        4200,
        42,
        3,
        "com.yongshi.tenojo.battlepassreturn03",
        "进阶合约升级-特权折扣",
        0,
    ),
    (221, 4700, 47, 3, "com.yongshi.tenojo.battlepasscollab01", "联动进阶合约", 0),
    (222, 10700, 107, 3, "com.yongshi.tenojo.battlepasscollab02", "联动深度合约", 0),
    (223, 6000, 60, 3, "com.yongshi.tenojo.battlepasscollab03", "联动进阶合约升级", 0),
    (
        231,
        3200,
        32,
        3,
        "com.yongshi.tenojo.battlepasscollabreturn01",
        "联动进阶合约-回归",
        0,
    ),
    (
        232,
        7400,
        74,
        3,
        "com.yongshi.tenojo.battlepasscollabreturn02",
        "联动深度合约-回归",
        0,
    ),
    (
        233,
        4200,
        42,
        3,
        "com.yongshi.tenojo.battlepasscollabreturn03",
        "联动进阶合约升级-回归",
        0,
    ),
    (251, 6100, 61, 3, "com.yongshi.tenojo.battlepasssale01", "进阶合约-9折", 0),
    (252, 5400, 54, 3, "com.yongshi.tenojo.battlepasssale02", "进阶合约-8折", 0),
    (253, 4700, 47, 3, "com.yongshi.tenojo.battlepasssale03", "进阶合约-7折", 0),
    (
        261,
        11500,
        115,
        3,
        "com.yongshi.tenojo.battlepasshighlevelsale01",
        "深度合约-9折",
        0,
    ),
    (
        262,
        10200,
        102,
        3,
        "com.yongshi.tenojo.battlepasshighlevelsale02",
        "深度合约-8折",
        0,
    ),
    (
        263,
        8900,
        89,
        3,
        "com.yongshi.tenojo.battlepasshighlevelsale03",
        "深度合约-7折",
        0,
    ),
    (
        271,
        5400,
        54,
        3,
        "com.yongshi.tenojo.battlepassupgradesale01",
        "进阶合约升级-9折",
        0,
    ),
    (
        272,
        4800,
        48,
        3,
        "com.yongshi.tenojo.battlepassupgradesale02",
        "进阶合约升级-8折",
        0,
    ),
    (
        273,
        4200,
        42,
        3,
        "com.yongshi.tenojo.battlepassupgradesale03",
        "进阶合约升级-7折",
        0,
    ),
    # Regression & New Server Battle Pass (Type 6 / 7)
    (601, 3000, 30, 6, "com.yongshi.tenojo.battlepass04", "回归福利", 0),
    (701, 3000, 30, 7, "com.yongshi.tenojo.battlepass05", "进阶补给", 0),
    # Skins & Giftboxes (Type 4)
    (
        1037011,
        12800,
        128,
        4,
        "com.yongshi.tenojo.skin1037011",
        "夜之寄生·霍德尔女仆皮肤折后价",
        0,
    ),
    (
        1037012,
        19800,
        198,
        4,
        "com.yongshi.tenojo.skin1037012",
        "夜之寄生·霍德尔女仆皮肤原价",
        0,
    ),
    (4000068, 6800, 68, 4, "com.yongshi.tenojo.skin4000068", "68元皮肤券", 0),
    (4000098, 9800, 98, 4, "com.yongshi.tenojo.skin4000098", "98元皮肤券", 0),
    (4000128, 12800, 128, 4, "com.yongshi.tenojo.skin4000128", "128元皮肤券", 0),
    (4000168, 16800, 168, 4, "com.yongshi.tenojo.skin4000168", "168元皮肤券", 0),
    (4000198, 19800, 198, 4, "com.yongshi.tenojo.skin4000198", "198元皮肤券", 0),
    (4100006, 600, 6, 4, "com.yongshi.tenojo.giftbox4100006", "6元礼包", 0),
    (4100012, 1200, 12, 4, "com.yongshi.tenojo.giftbox4100012", "12元礼包", 0),
    (4100030, 3000, 30, 4, "com.yongshi.tenojo.giftbox4100030", "30元礼包", 0),
    (4100060, 6000, 60, 4, "com.yongshi.tenojo.giftbox4100060", "60元礼包", 0),
    (4100068, 6800, 68, 4, "com.yongshi.tenojo.giftbox4100068", "68元礼包", 0),
    (4100098, 9800, 98, 4, "com.yongshi.tenojo.giftbox4100098", "98元礼包", 0),
    (4100128, 12800, 128, 4, "com.yongshi.tenojo.giftbox4100128", "128元礼包", 0),
    (4100168, 16800, 168, 4, "com.yongshi.tenojo.giftbox4100168", "168元礼包", 0),
    (4100198, 19800, 198, 4, "com.yongshi.tenojo.giftbox4100198", "198元礼包", 0),
    (4100328, 32800, 328, 4, "com.yongshi.tenojo.giftbox4100328", "328元礼包", 0),
    (9000039, 3900, 39, 4, "com.yongshi.tenojo.test1", "付费商店原价显示", 0),
    (9000061, 6100, 61, 4, "com.yongshi.tenojo.test2", "付费商店原价显示", 0),
    (9000100, 10000, 100, 4, "com.yongshi.tenojo.test5", "付费商店原价显示", 0),
    (9000170, 17000, 170, 4, "com.yongshi.tenojo.test6", "付费商店原价显示", 0),
    (9000200, 20000, 200, 4, "com.yongshi.tenojo.test3", "付费商店原价显示", 0),
    (9000280, 28000, 280, 4, "com.yongshi.tenojo.test7", "付费商店原价显示", 0),
    (9000400, 40000, 400, 4, "com.yongshi.tenojo.test8", "付费商店原价显示", 0),
    (9000540, 54000, 540, 4, "com.yongshi.tenojo.test4", "付费商店原价显示", 0),
    (9000600, 60000, 600, 4, "com.yongshi.tenojo.test9", "付费商店原价显示", 0),
    (16000041, 6800, 68, 4, "com.yongshi.tenojo.giftbox16000041", "测试礼包折后价", 0),
    (16000042, 9800, 98, 4, "com.yongshi.tenojo.giftbox16000042", "测试礼包原价", 0),
    # AppStore Pack (Type 5) & Oath Rings (Type 8)
    (5000001, 600, 6, 5, "com.yongshi.tenojo.cdkey1", "AppStore专属礼包", 0),
    (4171001, 4900, 49, 8, "com.yongshi.tenojo.ring", "誓约之戒", 0),
    (4171002, 2900, 29, 8, "com.yongshi.tenojo.ringsale01", "誓约之戒折扣价", 0),
)

DEFAULT_PAYMENT_CFG: dict[int, dict[str, Any]] = {
    pid: {
        "id": pid,
        "cost": cost,
        "total_point": total_point,
        "type": ptype,
        "product_id": product_id,
        "name": name,
        "diamond": diamond,
    }
    for pid, cost, total_point, ptype, product_id, name, diamond in _PAYMENT_SPECS
}

_FULL_BATTLEPASS_PAYMENT_IDS = frozenset((9, 202, 212, 222, 232, 261, 262, 263))
_UPGRADE_BATTLEPASS_PAYMENT_IDS = frozenset((203, 213, 223, 233, 271, 272, 273))
_ORDER_PLATFORM = {"ios": (7, 2), "pc": (9, 4)}
MAX_RECHARGE_POINTS = 9_999_999


def _credit_paid_flowers(db, uid: int, amount: int, client_platform: str | None) -> int:
    flower_id = 30 if client_platform == "ios" else 31
    db.add_currency(uid, flower_id, amount)
    db.set_currency(
        uid,
        5,
        db.get_item_num(uid, 30) + db.get_item_num(uid, 31) + db.get_item_num(uid, 32),
    )
    return flower_id


# 基础内置累计充值档位配置（对齐官方 TotalRechargeCfg.lua）
DEFAULT_TOTAL_RECHARGE_CFG = {
    1: {
        "id": 1,
        "num": 6,
        "reward": [
            {"id": 5, "num": 1},
            {"id": 22001, "num": 5},
            {"id": 40102, "num": 5},
        ],
    },
    2: {
        "id": 2,
        "num": 30,
        "reward": [
            {"id": 2450002, "num": 1},
            {"id": 22002, "num": 5},
            {"id": 40202, "num": 5},
        ],
    },
    3: {
        "id": 3,
        "num": 100,
        "reward": [
            {"id": 510001, "num": 1},
            {"id": 520001, "num": 1},
            {"id": 530001, "num": 1},
        ],
    },
    4: {
        "id": 4,
        "num": 500,
        "reward": [
            {"id": 540002, "num": 1},
            {"id": 550002, "num": 1},
            {"id": 560002, "num": 1},
        ],
    },
    5: {
        "id": 5,
        "num": 1000,
        "reward": [
            {"id": 5, "num": 10},
            {"id": 40301, "num": 500},
            {"id": 40103, "num": 10},
        ],
    },
    6: {
        "id": 6,
        "num": 2000,
        "reward": [
            {"id": 19, "num": 10},
            {"id": 40701, "num": 15},
            {"id": 40203, "num": 10},
        ],
    },
    7: {
        "id": 7,
        "num": 3000,
        "reward": [
            {"id": 38, "num": 15},
            {"id": 41002, "num": 30},
            {"id": 40803, "num": 10},
        ],
    },
    8: {
        "id": 8,
        "num": 5000,
        "reward": [
            {"id": 19, "num": 25},
            {"id": 40603, "num": 10},
            {"id": 40701, "num": 20},
        ],
    },
    9: {
        "id": 9,
        "num": 7500,
        "reward": [
            {"id": 30022, "num": 1},
            {"id": 40603, "num": 15},
            {"id": 41201, "num": 10},
        ],
    },
    10: {
        "id": 10,
        "num": 10000,
        "reward": [
            {"id": 2709, "num": 1},
            {"id": 40603, "num": 20},
            {"id": 41201, "num": 15},
        ],
    },
}


class RechargeService:
    """充值发货与累计充值服务单例。"""

    _instance = None
    _lock = threading.Lock()

    def __init__(self, db=None):
        self.db = db
        self.payment_cfg = copy.deepcopy(DEFAULT_PAYMENT_CFG)
        self.total_recharge_cfg = copy.deepcopy(DEFAULT_TOTAL_RECHARGE_CFG)
        self.version_recharge_cfg: dict[int, dict] = {}
        self._load_configs_from_lua()

    @classmethod
    def get_instance(cls, db=None):
        with cls._lock:
            if cls._instance is None:
                cls._instance = cls(db=db)
            elif db is not None:
                cls._instance.db = db
            return cls._instance

    @staticmethod
    def _load_tier_snapshot(filename: str) -> dict[int, dict]:
        snapshot_path = os.path.join(
            os.path.dirname(os.path.abspath(__file__)),
            "data",
            filename,
        )
        if not os.path.isfile(snapshot_path):
            return {}
        try:
            with open(snapshot_path, encoding="utf-8") as f:
                snapshot = json.load(f)
            if int(snapshot.get("source", {}).get("version") or 0) != 2:
                raise ValueError(f"{filename} version must be 2")
            snapshot_cfg = {}
            for tier in snapshot.get("tiers") or []:
                rid = int(tier["id"])
                num = int(tier["num"])
                rewards = tier["reward"]
                if rid <= 0 or num < 0 or not isinstance(rewards, list):
                    raise ValueError(f"invalid recharge tier in {filename}: {rid}")
                normalized_rewards = []
                for item in rewards:
                    iid = int(item["id"])
                    inum = int(item["num"])
                    if iid <= 0 or inum < 0:
                        raise ValueError(f"invalid reward in {filename} tier: {rid}")
                    normalized_rewards.append({"id": iid, "num": inum})
                snapshot_cfg[rid] = {
                    "id": rid,
                    "num": num,
                    "reward": normalized_rewards,
                }
            if not snapshot_cfg:
                raise ValueError(f"{filename} contains no tiers")
            return snapshot_cfg
        except Exception as exc:
            logger.warning("加载包内 %s 失败: %s", filename, exc)
            return {}

    @staticmethod
    def _load_tier_lua(decomp_dir: str, filenames: tuple[str, ...]) -> dict[int, dict]:
        lua_path = next(
            (
                os.path.join(decomp_dir, name)
                for name in filenames
                if os.path.isfile(os.path.join(decomp_dir, name))
            ),
            None,
        )
        if not lua_path:
            return {}
        parsed = {}
        try:
            with open(lua_path, encoding="utf-8", errors="ignore") as f:
                content = f.read()
            for block in re.split(r"\n\s*\{\s*\n\s*version\s*=", content)[1:]:
                id_m = re.search(r"id\s*=\s*(\d+)", block)
                num_m = re.search(r"num\s*=\s*(\d+)", block)
                rew_match = re.search(
                    r"reward\s*=\s*\{((?:[^{}]|\{[^{}]*\})*)\}",
                    block,
                    re.DOTALL,
                )
                if id_m and num_m and rew_match:
                    rid = int(id_m.group(1))
                    items = re.findall(
                        r"\{\s*(\d+)\s*,\s*(\d+)\s*\}", rew_match.group(1)
                    )
                    parsed[rid] = {
                        "id": rid,
                        "num": int(num_m.group(1)),
                        "reward": [
                            {"id": int(it[0]), "num": int(it[1])} for it in items
                        ],
                    }
        except Exception:
            pass
        return parsed

    def _load_configs_from_lua(self):
        """加载包内累充快照，再兼容开发树中的 Lua 配置。"""
        decomp_dir = os.path.join(
            SERVER_ROOT.parent, "decompiled_v2", "x64", "game", "config"
        )

        # 包内快照是安装包没有 decompiled_v2 时的权威配置来源
        self.total_recharge_cfg.update(
            self._load_tier_snapshot("total_recharge_cfg.json")
        )
        self.version_recharge_cfg.update(
            self._load_tier_snapshot("version_recharge_cfg.json")
        )
        self.total_recharge_cfg.update(
            self._load_tier_lua(
                decomp_dir, ("TotalRechargeCfg.lua", "totalrechargecfg.lua")
            )
        )
        self.version_recharge_cfg.update(
            self._load_tier_lua(
                decomp_dir, ("VersionRechargeCfg.lua", "versionrechargecfg.lua")
            )
        )

        # 2. 加载 PaymentCfg.lua
        pay_path = os.path.join(decomp_dir, "PaymentCfg.lua")
        if os.path.isfile(pay_path):
            try:
                with open(pay_path, encoding="utf-8", errors="ignore") as f:
                    content = f.read()
                blocks = re.split(r"\n\s*\{\s*\n\s*cost\s*=", content)[1:]
                for block in blocks:
                    cost_m = re.search(r"^(\d+)", block.strip())
                    id_m = re.search(r"id\s*=\s*(\d+)", block)
                    type_m = re.search(r"type\s*=\s*(\d+)", block)
                    pid_m = re.search(r'product_id\s*=\s*"([^"]+)"', block)
                    total_pt_m = re.search(r"total_point\s*=\s*(\d+)", block)
                    name_m = re.search(r'name\s*=\s*"([^"]+)"', block)
                    if id_m and cost_m:
                        pid = int(id_m.group(1))
                        cost = int(cost_m.group(1))
                        ptype = int(type_m.group(1)) if type_m else 1
                        name = name_m.group(1) if name_m else ""
                        d_amount = 0
                        if ptype in (1, 2):
                            dm = re.search(r"(\d+)", name)
                            if dm:
                                d_amount = 300 if ptype == 2 else int(dm.group(1))
                        if pid not in self.payment_cfg:
                            self.payment_cfg[pid] = {
                                "id": pid,
                                "cost": cost,
                                "type": ptype,
                                "product_id": pid_m.group(1) if pid_m else "",
                                "total_point": int(total_pt_m.group(1))
                                if total_pt_m
                                else (cost // 100),
                                "name": name,
                                "diamond": d_amount,
                            }
            except Exception:
                pass

    def get_payment_cfg(self, goods_id: int) -> dict:
        """获取商品配置，无则提供智能兜底。"""
        gid = int(goods_id or 1)
        if gid in self.payment_cfg:
            return copy.deepcopy(self.payment_cfg[gid])
        # 兜底
        return {
            "id": gid,
            "cost": 600,
            "type": 1,
            "product_id": f"com.yongshi.tenojo.goods_{gid}",
            "total_point": 6,
            "name": f"直购商品_{gid}",
            "diamond": 60,
        }

    def get_total_recharge_tier(self, tier_id: int) -> dict:
        """获取累充档位配置。"""
        tid = int(tier_id or 1)
        if tid in self.total_recharge_cfg:
            return copy.deepcopy(self.total_recharge_cfg[tid])
        return {"id": tid, "num": 999999, "reward": []}

    def handle_pay_order(
        self,
        db,
        uid: int,
        goods_id: int,
        num: int = 1,
        shop_id: int = 0,
        buy_id: int = 0,
        log=print,
        *,
        ctx=None,
        client_platform: str | None = None,
        tickets=None,
    ) -> dict:
        import uuid

        now_ts = int(time.time())
        num = max(1, int(num or 1))
        cfg = self.get_payment_cfg(goods_id)
        order_id = f"ORDER_{now_ts}_{uuid.uuid4().hex[:12]}"
        unit_cents = int(cfg.get("cost") or 600)
        cost_cents = unit_cents * num
        platform = (
            client_platform
            if client_platform is not None
            else getattr(ctx, "client_platform", None)
        )

        recharge_data = db.get_user_recharge(uid)
        first_ids = set(recharge_data.get("first_recharge_ids") or [])
        buy_id_int = int(buy_id or 0)
        is_first = (
            buy_id_int <= 0 and goods_id not in first_ids and cfg.get("type") == 1
        )

        rewards = []
        extra_frames = []
        target_pay_level = 0

        if buy_id_int > 0:
            from server.domains.commerce.shop import ShopService

            shop_ctx = (
                ctx
                if ctx is not None
                else SimpleNamespace(db=db, client_platform=platform, log=log)
            )
            fulfilled = ShopService.get_instance(db=db).fulfill_rmb_goods(
                shop_ctx,
                uid,
                shop_id=int(shop_id or 0),
                buy_id=buy_id_int,
                buy_num=num,
                tickets=tickets,
            )
            rewards.extend(fulfilled["rewards"])
            extra_frames.extend(fulfilled["extra_frames"])
        elif cfg.get("type") == 1:
            base_diamond = int(cfg.get("diamond") or 60) * num
            if is_first:
                bonus_diamond = base_diamond
                total_diamond = base_diamond + bonus_diamond
                first_ids.add(goods_id)
                recharge_data["first_recharge_ids"] = sorted(first_ids)
                log(
                    f"[PAY] 触发首充双倍！商品 goods_id={goods_id}, 基础={base_diamond}, 首充额外={bonus_diamond}, 总计={total_diamond} 移转之花"
                )
            else:
                total_diamond = base_diamond
                log(
                    f"[PAY] 充值直购发货: goods_id={goods_id}, 到账 {total_diamond} 移转之花"
                )

            flower_id = _credit_paid_flowers(db, uid, total_diamond, platform)
            rewards.append({"id": flower_id, "num": total_diamond})

            try:
                n_act = db.get_newbie_activity(uid)
                n_up = {}
                if n_act.get("fr_first_gear") == 0:
                    n_up["fr_first_gear"] = 1
                    n_up["fr_new6"] = 1
                cur_pts = int(recharge_data.get("total_recharge_num") or 0)
                this_pts = int(cfg.get("total_point") or (unit_cents // 100)) * num
                if (
                    this_pts >= 18 or cur_pts + this_pts >= 18 or cost_cents >= 1800
                ) and not n_act.get("fr_second_gear"):
                    n_up["fr_second_gear"] = 1
                    n_up["fr_new18"] = 1
                if n_up:
                    db.save_newbie_activity(uid, n_up)
            except Exception as _ne:
                log(f"[PAY] 新手首充联动异常: {_ne}")

        elif cfg.get("type") == 2:
            from server.domains.commerce.entitlements import before_small_purchase

            before_small_purchase(db, uid, now_ts)
            card_diamond = int(cfg.get("diamond") or 300) * num
            flower_id = _credit_paid_flowers(db, uid, card_diamond, platform)
            rewards.append({"id": flower_id, "num": card_diamond})

            m_rows = db.query("SELECT * FROM month_card WHERE uid=?", (uid,))
            cur_dead = (
                int(m_rows[0].get("monthly_card_timestamp") or 0) if m_rows else 0
            )
            base_ts = cur_dead if cur_dead > now_ts else now_ts
            new_dead = base_ts + 30 * 86400 * num
            db.upsert(
                "month_card",
                uid,
                {
                    "monthly_card_num": 1,
                    "monthly_card_timestamp": new_dead,
                    "is_sign": int(m_rows[0].get("is_sign") or 0) if m_rows else 0,
                    "update_ts": int(m_rows[0].get("update_ts") or 0) if m_rows else 0,
                },
            )
            log(
                f"[PAY] 月卡充值成功: 到账 {card_diamond} 移转之花({flower_id}), 月卡有效期延长至 {new_dead}"
            )

            try:
                n_act = db.get_newbie_activity(uid)
                if not n_act.get("mc_flag"):
                    db.save_newbie_activity(
                        uid, {"mc_flag": 1, "mc_role_flag": 0, "mc_new_role": 1}
                    )
            except Exception as _me:
                log(f"[PAY] 新手月卡联动异常: {_me}")

        elif cfg.get("type") == 3:
            is_full = goods_id in _FULL_BATTLEPASS_PAYMENT_IDS
            is_upgrade = goods_id in _UPGRADE_BATTLEPASS_PAYMENT_IDS
            target_pay_level = 202 if (is_full or is_upgrade) else 201
            from server.domains.commerce.entitlements import update_rights

            update_rights(db, uid, {"pay_level": target_pay_level}, now_ts)
            log(f"[PAY] 战令/合约购买成功: pay_level 设置为 {target_pay_level}")

            if is_full or is_upgrade:
                log("[PAY] 深度合约本期额外赠礼由邮件发放，同期只发一次")

            try:
                n_act = db.get_newbie_activity(uid)
                if n_act.get("bp_reward") == 0:
                    db.save_newbie_activity(uid, {"bp_reward": 1, "bp_new": 1})
            except Exception as _be:
                log(f"[PAY] 新手战令联动异常: {_be}")

        else:
            base_diamond = int(cfg.get("diamond") or 0) * num
            if base_diamond > 0:
                db.add_currency(uid, 1, base_diamond)
                rewards.append({"id": 1, "num": base_diamond})

        unit_pt = int(cfg.get("total_point") or (unit_cents // 100))
        total_pt = unit_pt * num
        recharge_data["total_recharge_num"] += total_pt
        recharge_data["time_limit_recharge_num"] += total_pt
        db.save_user_recharge(uid, recharge_data)
        log(
            f"[PAY] 累计充值更新: +{total_pt} 积分(元), 当前累充总额={recharge_data['total_recharge_num']} 积分(元)"
        )

        try:
            from server.engine.event_bus import Events, bus

            bus.emit(
                Events.RECHARGE_SUCCESS,
                ctx=ctx,
                uid=uid,
                goods_id=goods_id,
                cost_cents=cost_cents,
                recharge_type=cfg.get("type", 1),
                rewards=rewards,
            )
            if is_first:
                bus.emit(
                    Events.FIRST_RECHARGE_TRIGGER,
                    ctx=ctx,
                    uid=uid,
                    goods_id=goods_id,
                    cost_cents=cost_cents,
                )
            if buy_id_int <= 0 and cfg.get("type") == 2:
                bus.emit(
                    Events.MONTHLY_CARD_TRIGGER,
                    ctx=ctx,
                    uid=uid,
                    goods_id=goods_id,
                    days=30,
                )
            if buy_id_int <= 0 and cfg.get("type") == 3:
                bus.emit(
                    Events.PASSPORT_BUY_TRIGGER,
                    ctx=ctx,
                    uid=uid,
                    goods_id=goods_id,
                    pay_level=target_pay_level,
                )
        except Exception as _ee:
            log(f"[PAY] EventBus 广播异常: {_ee}")

        channel, order_platform = _ORDER_PLATFORM.get(platform or "", (7, 0))
        order_struct = {
            "order_id": order_id,
            "goods_id": goods_id,
            "num": num,
            "value": int(cost_cents or 0),
            "sign": "sandbox_mock_sign",
            "state": 1,
            "channel": channel,
            "platform": order_platform,
            "create_timestamp": now_ts,
            "extra_data": "{}",
            "shop_id": int(shop_id or 0),
            "shop_goods_id": buy_id_int,
            "is_web_recharge": True,
        }

        return {
            "result": 0,
            "order": order_struct,
            "reward": rewards,
            "extra_frames": extra_frames,
            "total_recharge_num": recharge_data["total_recharge_num"],
            "first_recharge_ids": recharge_data["first_recharge_ids"],
            "goods_type": cfg.get("type", 1),
            "goods_id": goods_id,
        }

    def reset_recharge_data(self, db, uid: int, scope: str = "all", log=print) -> dict:
        """
        重置玩家充值与付费状态（供 GM 控制面板及测试调用）：
        scope 可选：
          - "all": 重置全部付费数据
          - "first_recharge": 仅重置首充双倍标记
          - "battlepass": 仅重置战令购买状态
          - "noob_welfare": 仅重置首充/月卡新手福利及18元小签到
          - "total_recharge": 仅重置累充总额与已领档位
        """
        uid = int(uid)
        result = {"uid": uid, "reset_scopes": []}
        recharge_data = db.get_user_recharge(uid)

        # 1. 首充双倍重置
        if scope in ("all", "first_recharge"):
            recharge_data["first_recharge_ids"] = []
            db.save_user_recharge(uid, recharge_data)
            result["reset_scopes"].append("first_recharge")
            log(f"[GM] UID={uid} 首充双倍标记已重置清空")

        # 2. 战令购买状态重置
        if scope in ("all", "battlepass"):
            from server.domains.commerce.entitlements import ensure_battlepass

            ensure_battlepass(db, uid)
            db.set_battlepass_pay_level(uid, 0)
            with contextlib.suppress(Exception):
                db.save_newbie_activity(uid, {"bp_reward": 0, "bp_new": 0})
            result["reset_scopes"].append("battlepass")
            log(f"[GM] UID={uid} 战令已重置为未开通 (pay_level=0)")

        # 3. 新手首充/18元签到福利重置
        if scope in ("all", "noob_welfare"):
            n_reset = {
                "fr_first_gear": 0,
                "fr_second_gear": 0,
                "fr_now_sign": 0,
                "fr_last_sign_ts": 0,
                "fr_new6": 0,
                "fr_new18": 0,
                "mc_flag": 0,
                "mc_role_flag": 0,
                "mc_sign_times": 0,
                "mc_sign_reward": 0,
                "mc_new_role": 0,
                "mc_new_sign": 0,
            }
            with contextlib.suppress(Exception):
                db.save_newbie_activity(uid, n_reset)
            result["reset_scopes"].append("noob_welfare")
            log(f"[GM] UID={uid} 新手首充与18元签到福利已重置")

        # 4. 累充金额与档位重置
        if scope in ("all", "total_recharge"):
            recharge_data["total_recharge_num"] = 0
            recharge_data["claimed_total_bonus"] = []
            recharge_data["time_limit_recharge_num"] = 0
            recharge_data["claimed_limit_bonus"] = []
            db.save_user_recharge(uid, recharge_data)
            result["reset_scopes"].append("total_recharge")
            log(f"[GM] UID={uid} 累充总额与已领档位已清零")

        return result

    def set_recharge_points(
        self,
        db,
        uid: int,
        *,
        total_recharge_num: int | None = None,
        time_limit_recharge_num: int | None = None,
        log=print,
    ) -> dict:
        """设置玩家常驻累充或版本限时累充积分"""
        updates = {
            key: value
            for key, value in (
                ("total_recharge_num", total_recharge_num),
                ("time_limit_recharge_num", time_limit_recharge_num),
            )
            if value is not None
        }
        if not updates:
            raise ValueError("请至少提供一项累充积分参数")

        for key, value in updates.items():
            if type(value) is not int:
                raise ValueError(f"{key} 必须为整数")
            if value < 0 or value > MAX_RECHARGE_POINTS:
                raise OverflowError(f"{key} 必须在 0 ~ {MAX_RECHARGE_POINTS} 之间")

        uid = int(uid)
        recharge_data = db.get_user_recharge(uid)
        recharge_data.update(updates)
        db.save_user_recharge(uid, recharge_data)
        saved = db.get_user_recharge(uid)
        log(
            f"[GM] UID={uid} 累充积分已更新: total={saved['total_recharge_num']}, "
            f"time_limit={saved['time_limit_recharge_num']}"
        )
        return saved

    def build_59009_payload(self, db, uid: int) -> dict:
        """构建当前玩家的 sc_59009 (新手首充/月卡/战令状态更新) 报文。"""
        return self.project_59009_payload(db.get_newbie_activity(uid))

    @staticmethod
    def project_59009_payload(n_act: dict) -> dict:
        """纯状态投影；失败恢复使用现有行，不触发新手活动初始化。"""
        return {
            "newbie_recharge_reward": {
                "first_recharge_reward": {
                    "first_gear_recharge_reward": int(n_act.get("fr_first_gear") or 0),
                    "second_gear_recharge_flag": bool(n_act.get("fr_second_gear") or 0),
                    "now_sign_times": int(n_act.get("fr_now_sign") or 0),
                    "last_sign_timestamp": int(n_act.get("fr_last_sign_ts") or 0),
                    "is_new_recharge_6": bool(n_act.get("fr_new6") or 0),
                    "is_new_recharge_18": bool(n_act.get("fr_new18") or 0),
                },
                "first_monthly_card_reward": {
                    "flag": bool(n_act.get("mc_flag") or 0),
                    "role_reward_flag": bool(n_act.get("mc_role_flag") or 0),
                    "sign_times": int(n_act.get("mc_sign_times") or 0),
                    "sign_reward_flag": bool(n_act.get("mc_sign_reward") or 0),
                    "is_new_tag_role_reward": bool(n_act.get("mc_new_role") or 0),
                    "is_new_tag_sign_reward": bool(n_act.get("mc_new_sign") or 0),
                },
                "first_battlepass_reward": {
                    "first_battlepass_reward": int(n_act.get("bp_reward") or 0),
                    "is_new_battlepass_reward": bool(n_act.get("bp_new") or 0),
                },
            }
        }

    def build_34007_payload(self, db, uid: int) -> dict:
        """为 generator.py 构建当前玩家的 sc_34007 (累计充值状态) 动态下发报文。"""
        recharge_data = db.get_user_recharge(uid)
        tot_ver = int(recharge_data.get("total_recharge_version") or 2)
        if tot_ver < 2:
            tot_ver = 2
        lim_ver = int(recharge_data.get("time_limit_version") or 2)
        if lim_ver < 2:
            lim_ver = 2
        return {
            "total_recharge_num": int(recharge_data.get("total_recharge_num") or 0),
            "receive_total_recharge_list": [
                int(x) for x in (recharge_data.get("claimed_total_bonus") or [])
            ],
            "total_recharge_version": tot_ver,
            "time_limit_recharge_num": int(
                recharge_data.get("time_limit_recharge_num") or 0
            ),
            "now_time_limit_version": lim_ver,
            "receive_time_limit_recharge_list": [
                int(x) for x in (recharge_data.get("claimed_limit_bonus") or [])
            ],
        }

    def build_34021_payload(self, db, uid: int) -> dict:
        """为 generator.py 构建当前玩家的 sc_34021 (首充双倍标记) 动态下发报文。"""
        recharge_data = db.get_user_recharge(uid)
        return {
            "first_recharge_id_list": [
                int(x) for x in (recharge_data.get("first_recharge_ids") or [])
            ],
        }

    def _claim_bonus_tiers(
        self,
        db,
        uid: int,
        id_list: list,
        *,
        cfg: dict[int, dict],
        points_key: str,
        claimed_key: str,
        response_key: str,
        source: str,
        log_label: str,
        log=print,
        ctx=None,
    ) -> dict:
        from server.domains.inventory.service import InventoryService

        recharge_data = db.get_user_recharge(uid)
        claimed = set(recharge_data.get(claimed_key) or [])
        cur_points = int(recharge_data.get(points_key) or 0)

        success_ids = []
        all_rewards = []
        grant_pairs = []

        for item_id in id_list:
            try:
                bid = int(item_id)
            except (TypeError, ValueError):
                continue
            if bid in claimed or bid not in cfg:
                continue
            tier = cfg[bid]
            if tier["num"] <= cur_points:
                claimed.add(bid)
                success_ids.append(bid)
                for it in tier["reward"]:
                    iid = int(it["id"])
                    inum = int(it["num"])
                    all_rewards.append({"id": iid, "num": inum})
                    grant_pairs.append((iid, inum))

        if grant_pairs:
            InventoryService.grant_items(
                ctx if ctx is not None else db,
                uid,
                grant_pairs,
                source=source,
            )

        if success_ids:
            recharge_data[claimed_key] = sorted(claimed)
            db.save_user_recharge(uid, recharge_data)
            log(
                f"[RECHARGE_CLAIM] 成功领取{log_label}档位: {success_ids}, 发放奖励 {len(all_rewards)} 项"
            )

        return {
            "result": 0,
            "reward_list": all_rewards,
            response_key: sorted(claimed),
        }

    def handle_claim_total_bonus(
        self, db, uid: int, id_list: list, log=print, *, ctx=None
    ) -> dict:
        """处理常驻累计充值领奖：cs_34012 {id_list} -> sc_34013 {result, reward_list, id_list}。"""
        return self._claim_bonus_tiers(
            db,
            uid,
            id_list,
            cfg=self.total_recharge_cfg,
            points_key="total_recharge_num",
            claimed_key="claimed_total_bonus",
            response_key="receive_total_recharge_list",
            source="total_recharge_bonus",
            log_label="常驻累充",
            log=log,
            ctx=ctx,
        )

    def handle_claim_version_bonus(
        self, db, uid: int, id_list: list, log=print, *, ctx=None
    ) -> dict:
        """处理版本限时累计充值领奖：cs_34118 {id_list} -> sc_34119。"""
        return self._claim_bonus_tiers(
            db,
            uid,
            id_list,
            cfg=self.version_recharge_cfg,
            points_key="time_limit_recharge_num",
            claimed_key="claimed_limit_bonus",
            response_key="receive_time_limit_recharge_list",
            source="version_recharge_bonus",
            log_label="版本限时累充",
            log=log,
            ctx=ctx,
        )


# 全局单例便捷访问
recharge_service = RechargeService.get_instance()
