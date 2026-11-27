"""
http_routes.py — V5 HTTPS SDK/静态/证书/CDN catch-all 路由层

由 server_net.build_https_app 末尾装配：Token/账密直通登录、原生 SDK 各接口、
静态 Web、证书下载、区服列表与官方 CDN 抓包代理的统一 catch-all。
不 import server_net，避免循环依赖。
"""

import collections
import contextlib
import json
import mimetypes
import os
import threading
import time
import uuid

from flask import Response, jsonify, redirect, request, send_file

import server.engine.generator as _gen
import server.network.certificates as gen_cert
import server.resource_delivery.cdn.proxy as cdn_proxy
from server import SERVER_ROOT
from server.engine.logger import log as _logger_log
from server.network.http.bilibili_sdk import (
    dispatch_bilibili_request,
    extract_mix_channel_login,
)

_LATEST_CLIENT_PLATFORM = ["pc"]
_PC_INSTALL_URLS = {
    "307": "https://packaging.ys4fun.com/packagepc/prod/307/AetherGazer_zh_cn_ali_prod_307_210_3_windows_limit_sdk_release_W12000000_5FF9A0158EA7C050D03D419F16DB8625.zip",
    "308": "https://packaging.ys4fun.com/packagepc/prod/308/AetherGazer_zh_cn_ali_prod_308_301_6_windows_limit_sdk_release_W12000000_5A998C200FB8FBDB86E4D28EE49B942A.zip",
}


def record_client_platform(plat: str):
    """记录客户端平台类型。"""
    if plat in ("ios", "android", "pc"):
        _LATEST_CLIENT_PLATFORM[0] = plat


def _resolve_static_web_file(static_web_dir, request_path):
    """Resolve a /web or /static_web asset without permitting path traversal."""
    if request_path.startswith("/web/"):
        relative = request_path[len("/web/") :]
    elif request_path.startswith("/static_web/"):
        relative = request_path[len("/static_web/") :]
    else:
        return None
    relative = relative.replace("\\", "/")
    root = os.path.realpath(static_web_dir)
    candidate = os.path.realpath(os.path.join(root, *relative.split("/")))
    try:
        if os.path.commonpath((root, candidate)) != root:
            return None
    except ValueError:
        return None

    if os.path.isfile(candidate):
        return candidate

    # 动态 WebP 透明回退与互转：若请求 .png / .jpg 文件但本地已瘦身为 .webp，透明返回 .webp
    lower_cand = candidate.lower()
    if lower_cand.endswith((".png", ".jpg", ".jpeg")):
        webp_candidate = os.path.splitext(candidate)[0] + ".webp"
        if os.path.isfile(webp_candidate):
            return webp_candidate
    elif lower_cand.endswith(".webp"):
        png_candidate = os.path.splitext(candidate)[0] + ".png"
        if os.path.isfile(png_candidate):
            return png_candidate
    return None


def register_http_routes(app, *, core, material, game_port, gw_port, host_ip):
    """装配 SDK/静态/证书/CDN catch-all 路由。lan_ip 由调用方传入已解析值。"""
    idx = (
        material.get("http_index") or {}
        if (material and isinstance(material, dict))
        else {}
    )
    lan_ip = host_ip
    pc_base_versions = collections.OrderedDict()
    pc_base_lock = threading.Lock()

    def pc_startup_peer():
        peer = request.remote_addr or ""
        local = gen_cert.is_loopback_ip(peer)
        forwarded = request.headers.get("X-Real-IP") if local else None
        return forwarded or peer, local and not forwarded and not request.headers.get(
            "X-Forwarded-For"
        )

    # SDK 账户与 Token 处理钩子（留空方法口子，方便未来对接真实注册/入库）
    def _verify_and_create_user(username, password=None):
        """账密校验与用户 Token 生成口子。当前不做校验，始终返回有效用户与 Token。"""
        uid = _gen.DEFAULT_UID
        token = f"{uuid.uuid4().hex[:32]}.{uid}"
        return {"uid": uid, "username": username or "Admin", "token": token}

    def _verify_token(token_str):
        """Token 消费与校验口子。当前不做校验，始终返回有效用户与 Token。"""
        uid = _gen.DEFAULT_UID
        token = token_str or f"{uuid.uuid4().hex[:32]}.{uid}"
        return {"uid": uid, "username": "Admin", "token": token}

    # 加载公告与适龄提示独立配置文件
    def _load_notice_cfg():
        cfg_path = os.path.join(
            SERVER_ROOT, "network", "protocol", "data", "notice_cfg.json"
        )
        if os.path.isfile(cfg_path):
            try:
                with open(cfg_path, encoding="utf-8") as f:
                    return json.load(f)
            except Exception:
                pass
        return {
            "age_tip": "【深空之眼 · 隐科组特别提示】\n1. 本节点为管理员专享高维模拟世界，已解除体力限制与算力封锁。\n2. 适度抽卡益脑，沉迷游戏伤身；请管理员合理安排战斗时间，与修正者们携手守护盖亚世界！",
            "login_notice": {
                "title": "隐科组最高指令：V5 自主节点已全面激活",
                "content": "亲爱的管理员，欢迎连接深空之眼本地自主节点！\n\n- 原生协议链路已全面自包含，零外部素材依赖；\n- 隐科组 GM 运维控制台已上线（点击右上角反馈即可随时呼出）；\n- 适龄提示与公告系统已由本地核心接管；\n- 祝您在盖亚世界的战斗与探索一切顺利！",
                "enable": True,
            },
        }

    @app.route(
        "/",
        defaults={"path": ""},
        methods=["GET", "POST", "PUT", "DELETE", "HEAD", "OPTIONS"],
    )
    @app.route(
        "/<path:path>", methods=["GET", "POST", "PUT", "DELETE", "HEAD", "OPTIONS"]
    )
    def dispatch_request(path):
        host = (request.headers.get("Host") or "").lower()
        qs = request.query_string.decode("utf-8", errors="replace")

        # 兼容处理 path
        if not path.startswith("/"):
            path = "/" + path

        raw_body = request.get_data()
        b_preview = raw_body[:300]
        client_ip = request.headers.get("X-Forwarded-For") or request.remote_addr or ""
        ua = request.headers.get("User-Agent", "")
        is_bili_sdk = (
            host.endswith((".biligame.com", ".biligame.net"))
            or host in ("biligame.com", "biligame.net")
            or path.startswith(
                (
                    "/api/pcg/",
                    "/api/agreement/",
                    "/api/external/",
                    "/app/pcg/",
                    "/collector/api/",
                    "/tool/pcgame/",
                    "/cg/api/",
                )
            )
        )
        body_decoded = raw_body.decode("utf-8", errors="ignore")
        if is_bili_sdk or "access_key=" in qs or "channelLoginRespInfo" in body_decoded:
            print(
                f"[HTTPS] [{request.method}] from={client_ip} host={host} path={path} (sdk redacted)",
                flush=True,
            )
        else:
            b_str = (
                f" body={b_preview.decode('utf-8', errors='ignore')}"
                if b_preview
                else ""
            )
            print(
                f"[HTTPS] [{request.method}] from={client_ip} host={host} path={path} qs={qs}{b_str}",
                flush=True,
            )

        # 详细抓取客户端日志上报（崩溃、初始化异常、埋点）
        if (
            not is_bili_sdk
            and "channelLoginRespInfo" not in body_decoded
            and not path.endswith(("/pass/user/login", "/pass/user/logout"))
            and (
                "log" in path
                or "report" in path
                or "client" in path
                or "ta.ys4fun" in host
            )
        ):
            with contextlib.suppress(Exception):
                print(
                    f"[CLIENT REPORT] path={path} host={host} UA={ua}\n  BODY={body_decoded}",
                    flush=True,
                )

        # 1. 处理 OPTIONS 预检请求
        if request.method == "OPTIONS":
            resp = Response("", status=200)
            resp.headers["Access-Control-Allow-Origin"] = "*"
            resp.headers["Access-Control-Allow-Methods"] = (
                "GET, POST, PUT, DELETE, OPTIONS, HEAD"
            )
            resp.headers["Access-Control-Allow-Headers"] = "*"
            return resp

        bili_req_json = request.get_json(silent=True) or {}
        bili_hit = dispatch_bilibili_request(
            host, path, request.args, request.form, bili_req_json
        )
        if bili_hit is not None:
            bili_status, bili_payload, bili_mime = bili_hit
            if isinstance(bili_payload, (bytes, bytearray)):
                return Response(bili_payload, status=bili_status, mimetype=bili_mime)
            bili_resp = jsonify(bili_payload)
            bili_resp.status_code = bili_status
            return bili_resp

        static_web_dir = os.path.join(SERVER_ROOT, "web", "dist")

        # 2. 静态 Web 页面服务（/web/* 与 /static_web/*）
        if path in ("/", "/web", "/web/"):
            return redirect("/web/gm_console.html", code=302)
        if path in ("/gm_console.html", "/control-panel.html"):
            return redirect("/web/gm_console.html", code=302)
        if path == "/agreement.html":
            return redirect("/web/agreement.html", code=302)

        if path.startswith("/web/") or path.startswith("/static_web/"):
            w_file = _resolve_static_web_file(static_web_dir, path)
            if w_file:
                mime_type = (
                    mimetypes.guess_type(w_file)[0] or "application/octet-stream"
                )
                resp = send_file(
                    w_file, mimetype=mime_type, conditional=True, max_age=0
                )
                resp.headers["Access-Control-Allow-Origin"] = "*"
                return resp
            return Response(status=404)

        # 3. 官方客服/反馈/工单外部链接拦截（soboten.com / ticketclient / feedback） -> 导向一体化随身安全与客服中枢
        if "ticketclient" in path or "soboten" in host or "feedback" in path:
            target_host = (
                host
                if (
                    host
                    and not host.startswith("127.")
                    and not host.startswith("localhost")
                )
                else f"{lan_ip}"
            )
            if "getVisitorAndHelpConfig" in path:
                return jsonify(
                    {
                        "code": "1000",
                        "data": {
                            "companyName": "隐科组总务部",
                            "robotName": "弥特尔",
                            "msg": "欢迎使用深空之眼随身安全与客服中枢",
                            "url": f"https://{target_host}/web/agreement.html?tab=support",
                        },
                    }
                )
            if ".action" in path:
                return jsonify(
                    {
                        "retCode": "000000",
                        "retMsg": "操作成功",
                        "items": [],
                        "data": {
                            "status": "1",
                            "appId": "c27c76bb5b6d4e2a8660b17e2d6cffa0",
                            "helpUrl": f"https://{target_host}/web/agreement.html?tab=support",
                        },
                    }
                )
            # 浏览器或客户端 Webview 直接访问，302 跳转到标准客服地址
            if request.method == "GET" and not path.endswith(
                (".js", ".css", ".png", ".jpg", ".svg", ".json")
            ):
                return redirect("/web/agreement.html?tab=support", code=302)
            w_file = os.path.join(static_web_dir, "agreement.html")
            if os.path.isfile(w_file):
                with open(w_file, encoding="utf-8") as f:
                    resp = Response(
                        f.read(), status=200, mimetype="text/html; charset=utf-8"
                    )
                    resp.headers["Access-Control-Allow-Origin"] = "*"
                    return resp

        # 4. 官方协议/隐私政策/条款拦截（ys4fun-prod-pub.ys4fun.com / terms / privacy） -> 导向管理员特权协议
        if (
            "privacy" in path or "terms" in path or "agreement" in path
        ) and not path.endswith("agreementupdate/getLatest"):
            sub_tab = (
                "terms"
                if "terms" in path
                else ("privacy" if "privacy" in path else "permission")
            )
            if request.method == "GET" and not path.endswith(
                (".js", ".css", ".png", ".jpg", ".svg", ".json")
            ):
                return redirect(f"/web/agreement.html?tab={sub_tab}", code=302)
            w_file = os.path.join(static_web_dir, "agreement.html")
            if os.path.isfile(w_file):
                with open(w_file, encoding="utf-8") as f:
                    resp = Response(
                        f.read(), status=200, mimetype="text/html; charset=utf-8"
                    )
                    resp.headers["Access-Control-Allow-Origin"] = "*"
                    return resp

        # 5. GM 控制台后端 API：发送邮件 (/api/gm/send_mail)
        if path == "/api/gm/send_mail":
            from server.domains.mail.service import gm_mail_attachment_restriction
            from server.storage.account_db import get_db

            db = get_db()
            data = request.get_json(silent=True) or {}
            target_uid = data.get("uid") or _gen.DEFAULT_UID
            title = data.get("title") or "【隐科组】战备物资补给"
            content = data.get("content") or "亲爱的管理员，物资已送达！"
            attachments = data.get("attachments") or []
            for it in attachments:
                aid = (
                    int(it.get("id") or it.get("item_id") or 0)
                    if isinstance(it, dict)
                    else (
                        int(it[0])
                        if isinstance(it, (list, tuple)) and len(it) > 0
                        else 0
                    )
                )
                reason = gm_mail_attachment_restriction(db, aid)
                if reason:
                    return jsonify({"code": 10001, "msg": reason})
            if db:
                mid = db.send_gm_mail(target_uid, title, content, attachments)
                print(
                    f"[GM] 成功向 UID {target_uid} 发送邮件 mid={mid}: {title} (附件={len(attachments)} 项)",
                    flush=True,
                )
                return jsonify({"code": 0, "msg": "success", "mail_id": mid})
            return jsonify({"code": 1, "msg": "db_not_ready"})

        # 6. GM 控制台后端 API：获取状态 (/api/gm/status) 与 切换抓包器 (/api/gm/toggle_capture)
        if path == "/api/gm/toggle_capture":
            data = request.get_json(silent=True) or {}
            if not isinstance(data, dict):
                return jsonify({"code": 1, "msg": "请求内容必须为对象"}), 400
            selected = request.args.get("mode")
            if selected is None:
                selected = data.get("mode")
            if selected is not None:
                try:
                    cdn_proxy.set_capture_mode(selected)
                except ValueError as error:
                    return jsonify({"code": 1, "msg": str(error)}), 400
            else:
                enabled = request.args.get("enabled")
                if enabled is None:
                    enabled = data.get("enabled")
                cdn_proxy.set_capture_enabled(
                    str(enabled).lower() in ("1", "true", "yes", "on")
                    if enabled is not None
                    else not cdn_proxy.is_capture_enabled()
                )
            return jsonify(
                {
                    "code": 0,
                    "msg": "success",
                    "capture_enabled": cdn_proxy.is_capture_enabled(),
                    "cdn_mode": cdn_proxy.get_capture_mode(),
                }
            )

        if path == "/api/gm/status":
            import server.resource_delivery.versions as res_version_manager

            return jsonify(
                {
                    "code": 0,
                    "data": {
                        "game_port": game_port,
                        "gw_port": gw_port,
                        "host_ip": lan_ip,
                        "capture_enabled": cdn_proxy.is_capture_enabled(),
                        "cdn_mode": cdn_proxy.get_capture_mode(),
                        "default_uid": _gen.DEFAULT_UID,
                        "server_time": int(time.time()),
                        "res_version": res_version_manager.get_current_version(),
                        "client_detection": res_version_manager.get_detected_client_info(),
                        "res_version_config": res_version_manager.get_version_config(),
                    },
                }
            )

        # 6.01 GM 控制台后端 API：开放 PAY 开关管理 (/api/gm/system/pay_switch 与 /api/gm/pay_switch)
        if path in ("/api/gm/system/pay_switch", "/api/gm/pay_switch"):
            import server.resource_delivery.manifests as resource_manifests

            curr_ver = resource_manifests.get_platform_config("ios")["version"]
            db = getattr(core, "db", None)
            if db is None:
                try:
                    from server.storage.account_db import get_db

                    db = get_db()
                except Exception:
                    pass
            plat = "ios"
            is_eligible = curr_ver == "229" and plat == "ios"
            if request.method == "POST":
                data = request.get_json(silent=True) or {}
                enabled = bool(data.get("enabled", False))
                if db:
                    db.set_system_config("ios_pay_enabled", "1" if enabled else "0")
                is_enabled = enabled
                msg = f"已{'开启' if enabled else '关闭'} iOS 229 PAY 功能"
                return jsonify(
                    {
                        "code": 0,
                        "msg": msg,
                        "data": {
                            "ios_pay_enabled": is_enabled,
                            "res_version": curr_ver,
                            "client_platform": plat,
                            "is_eligible": is_eligible,
                        },
                    }
                ), 200
            else:
                is_enabled = (
                    (db.get_system_config("ios_pay_enabled", "0") == "1")
                    if db
                    else False
                )
                return jsonify(
                    {
                        "code": 0,
                        "msg": "success",
                        "data": {
                            "ios_pay_enabled": is_enabled,
                            "res_version": curr_ver,
                            "client_platform": plat,
                            "is_eligible": is_eligible,
                        },
                    }
                ), 200

        # 6.0 GM 控制台后端 API：客户端资源版本管理与热切换 (/api/gm/system/res_version 与 /api/gm/res_version)
        if path in ("/api/gm/system/res_version", "/api/gm/res_version"):
            import server.resource_delivery.versions as res_version_manager

            if request.method == "POST":
                data = request.get_json(silent=True) or {}
                ver = data.get("version") or request.args.get("version")
                if not ver:
                    return jsonify({"code": 10001, "msg": "缺少 version 参数"}), 200
                ok, msg = res_version_manager.set_current_version(ver)
                if not ok:
                    return jsonify({"code": 10001, "msg": msg}), 200
                curr = res_version_manager.get_current_version()
                cfg = res_version_manager.get_version_config(curr)
                print(
                    f"[GM] 动态切换客户端资源版本 -> {curr} ({cfg['display_name']})",
                    flush=True,
                )
                return jsonify(
                    {
                        "code": 0,
                        "msg": msg,
                        "data": {
                            "current_version": curr,
                            "version_name": cfg.get("version_name", ""),
                            "display_name": cfg.get("display_name", ""),
                            "asset_hash": cfg.get("assethash", {}).get("pc", ""),
                            "voice_list_file": cfg.get("voice_package_list", ""),
                            "client_detection": res_version_manager.get_detected_client_info(),
                            "version_config": cfg,
                        },
                    }
                ), 200
            else:
                curr = res_version_manager.get_current_version()
                configs = res_version_manager.get_all_version_configs()
                curr_cfg = res_version_manager.get_version_config(curr)
                return jsonify(
                    {
                        "code": 0,
                        "msg": "success",
                        "data": {
                            "current_version": curr,
                            "version_name": curr_cfg.get("version_name", ""),
                            "display_name": curr_cfg.get("display_name", ""),
                            "asset_hash": curr_cfg.get("assethash", {}).get("pc", ""),
                            "voice_list_file": curr_cfg.get("voice_package_list", ""),
                            "supported_versions": res_version_manager.supported_versions(),
                            "client_detection": res_version_manager.get_detected_client_info(),
                            "version_details": configs,
                        },
                    }
                ), 200

        # 6.1 GM 控制台后端 API：切换关卡进度预设 (/api/gm/stage_preset)
        if path == "/api/gm/stage_preset":
            from server.domains.chapters.stage import StageService
            from server.storage.account_db import get_db

            db = get_db()
            mode = request.args.get("mode")
            if not mode:
                data = request.get_json(silent=True) or {}
                mode = data.get("mode") or "all_clear"
            target_uid = request.args.get("uid") or _gen.DEFAULT_UID
            svc = StageService.get_instance(db=db)
            ok, msg = svc.apply_stage_preset(int(target_uid), mode=mode)
            print(
                f"[GM] 切换关卡进度预设 UID={target_uid} mode={mode} 结果={ok} ({msg})",
                flush=True,
            )
            return jsonify(
                {"code": 0 if ok else 1, "msg": msg, "mode": mode, "uid": target_uid}
            )

        # 6.2 GM 控制台后端 API：卡池管理与预设切换 (/api/gm/draw/*)
        if path.startswith("/api/gm/draw/"):
            from server.domains.gacha.draw import POOL_PRESETS, DrawService
            from server.storage.account_db import get_db

            db = get_db()
            svc = DrawService.get_instance(db=db)
            sub = path[len("/api/gm/draw/") :]

            if sub == "pools":
                # 获取全量/在架卡池列表与安全评级
                data = svc.list_all_pools()
                return jsonify(
                    {"code": 0, "msg": "success", "total": len(data), "data": data}
                )

            if sub == "catalog":
                # 获取全量扩充/自选/限定卡池目录元数据
                cat_path = os.path.join(
                    SERVER_ROOT,
                    "domains",
                    "gacha",
                    "data",
                    "expansion_pools_catalog.json",
                )
                active_set = set(svc.get_active_pools())
                catalog = []
                if os.path.isfile(cat_path):
                    with open(cat_path, encoding="utf-8") as f:
                        raw_cat = json.load(f)
                        for item in raw_cat:
                            d = dict(item)
                            d["is_active"] = item["pool_id"] in active_set
                            d["is_selectable"] = svc.is_selectable_pool(item["pool_id"])
                            catalog.append(d)
                return jsonify(
                    {
                        "code": 0,
                        "msg": "success",
                        "total": len(catalog),
                        "data": catalog,
                    }
                )

            if sub == "active":
                # 获取当前活跃在架卡池及其详情
                active_ids = svc.get_active_pools()
                cat_path = os.path.join(
                    SERVER_ROOT,
                    "domains",
                    "gacha",
                    "data",
                    "expansion_pools_catalog.json",
                )
                catalog_map = {}
                if os.path.isfile(cat_path):
                    try:
                        with open(cat_path, encoding="utf-8") as f:
                            for it in json.load(f):
                                catalog_map[it["pool_id"]] = it
                    except Exception:
                        pass
                active_details = []
                for pid in active_ids:
                    if pid in catalog_map:
                        it = dict(catalog_map[pid])
                        it["is_active"] = True
                        active_details.append(it)
                    else:
                        active_details.append(
                            {
                                "pool_id": pid,
                                "is_active": True,
                                "pool_name": f"卡池 {pid}",
                            }
                        )
                return jsonify(
                    {
                        "code": 0,
                        "msg": "success",
                        "total": len(active_ids),
                        "active_pools": active_ids,
                        "pools": active_details,
                    }
                )

            if sub == "presets":
                # 获取可用卡池预设
                return jsonify({"code": 0, "msg": "success", "data": POOL_PRESETS})

            if sub == "set_active":
                # 动态设置当前在架卡池列表: POST/GET json or param
                body = request.get_json(silent=True) or {}
                pool_ids = body.get("pool_ids") or request.args.get("pool_ids")
                if isinstance(pool_ids, str):
                    pool_ids = [
                        int(x.strip())
                        for x in pool_ids.split(",")
                        if x.strip().isdigit()
                    ]
                if not pool_ids:
                    return jsonify({"code": 1, "msg": "pool_ids 不能为空"})
                ok, msg = svc.set_active_pools(pool_ids)
                print(
                    f"[GM] 设置在架卡池 pool_ids={pool_ids} 结果={ok} ({msg})",
                    flush=True,
                )
                return jsonify(
                    {
                        "code": 0 if ok else 1,
                        "msg": msg,
                        "active_pools": svc.get_active_pools(),
                    }
                )

            if sub in ("switch_preset", "apply_preset"):
                # 一键切换预设模板: POST/GET preset=xxx
                body = request.get_json(silent=True) or {}
                preset_key = (
                    body.get("preset_key")
                    or body.get("preset")
                    or request.args.get("preset")
                    or "classic_safe"
                )
                ok, msg = svc.apply_preset(preset_key)
                print(
                    f"[GM] 切换卡池预设 preset={preset_key} 结果={ok} ({msg})",
                    flush=True,
                )
                return jsonify(
                    {
                        "code": 0 if ok else 1,
                        "msg": msg,
                        "preset": preset_key,
                        "active_pools": svc.get_active_pools(),
                    }
                )

            if sub == "set_pity":
                # 设置玩家抽卡保底: uid, pool_group, since_ssr, is_up_guaranteed
                body = request.get_json(silent=True) or {}
                target_uid = int(
                    body.get("uid") or request.args.get("uid") or _gen.DEFAULT_UID
                )
                pool_group = (
                    body.get("pool_group")
                    or request.args.get("pool_group")
                    or "hero_precision_70"
                )
                since_ssr = int(
                    body.get("since_ssr") or request.args.get("since_ssr") or 0
                )
                is_up_guaranteed = body.get("is_up_guaranteed")
                if is_up_guaranteed is not None:
                    is_up_guaranteed = int(is_up_guaranteed)
                ok, msg = svc.set_pity(
                    target_uid, pool_group, since_ssr, is_up_guaranteed
                )
                print(
                    f"[GM] 调控保底 UID={target_uid} 系列={pool_group} since={since_ssr} 必UP={is_up_guaranteed} 结果={ok}",
                    flush=True,
                )
                return jsonify(
                    {
                        "code": 0 if ok else 1,
                        "msg": msg,
                        "uid": target_uid,
                        "state": svc.get_draw_state(target_uid, pool_group),
                    }
                )

            return jsonify({"code": 1, "msg": f"未知的抽卡 GM 接口: {path}"})

        # 6.3 GM 控制台后端 API：誓约系统管理与调试 (/api/gm/oath/*)
        if path.startswith("/api/gm/oath/"):
            from server.domains.commerce.oath import OathService
            from server.storage.account_db import get_db

            db = get_db()
            svc = OathService.get_instance()
            sub = path[len("/api/gm/oath/") :]
            body = request.get_json(silent=True) or {}
            target_uid = int(
                body.get("uid") or request.args.get("uid") or _gen.DEFAULT_UID
            )

            if sub == "status":
                data = svc.gm_get_status(db, target_uid)
                return jsonify(
                    {"code": 0, "msg": "success", "uid": target_uid, "data": data}
                )

            if sub == "ready":
                hid = int(body.get("hero_id") or request.args.get("hero_id") or 0)
                ok, msg = svc.gm_ready_oath(db, target_uid, hid)
                print(
                    f"[GM] 誓约就绪 UID={target_uid} hero={hid} 结果={ok} ({msg})",
                    flush=True,
                )
                return jsonify(
                    {
                        "code": 0 if ok else 1,
                        "msg": msg,
                        "uid": target_uid,
                        "hero_id": hid,
                    }
                )

            if sub == "unlock":
                hid = int(body.get("hero_id") or request.args.get("hero_id") or 0)
                ok, msg = svc.gm_unlock_oath(db, target_uid, hid)
                print(
                    f"[GM] 誓约解锁 UID={target_uid} hero={hid} 结果={ok} ({msg})",
                    flush=True,
                )
                return jsonify(
                    {
                        "code": 0 if ok else 1,
                        "msg": msg,
                        "uid": target_uid,
                        "hero_id": hid,
                    }
                )

            if sub == "set_level":
                hid = int(body.get("hero_id") or request.args.get("hero_id") or 0)
                level = int(body.get("level") or request.args.get("level") or 1)
                ok, msg = svc.gm_set_oath_level(db, target_uid, hid, level)
                print(
                    f"[GM] 誓约调级 UID={target_uid} hero={hid} level={level} 结果={ok} ({msg})",
                    flush=True,
                )
                return jsonify(
                    {
                        "code": 0 if ok else 1,
                        "msg": msg,
                        "uid": target_uid,
                        "hero_id": hid,
                        "level": level,
                    }
                )

            if sub == "reset":
                hid = int(body.get("hero_id") or request.args.get("hero_id") or 0)
                ok, msg = svc.gm_reset_oath(db, target_uid, hid)
                print(
                    f"[GM] 誓约重置 UID={target_uid} hero={hid} 结果={ok} ({msg})",
                    flush=True,
                )
                return jsonify(
                    {
                        "code": 0 if ok else 1,
                        "msg": msg,
                        "uid": target_uid,
                        "hero_id": hid,
                    }
                )

            if sub == "reset_tasks":
                hid = int(body.get("hero_id") or request.args.get("hero_id") or 0)
                ok, msg = svc.gm_reset_tasks(db, target_uid, hid)
                print(
                    f"[GM] 誓约任务重置 UID={target_uid} hero={hid} 结果={ok} ({msg})",
                    flush=True,
                )
                return jsonify(
                    {
                        "code": 0 if ok else 1,
                        "msg": msg,
                        "uid": target_uid,
                        "hero_id": hid,
                    }
                )

            if sub == "give_rings":
                cnt = int(body.get("count") or request.args.get("count") or 10)
                ok, msg = svc.gm_give_rings(db, target_uid, count=cnt)
                print(
                    f"[GM] 补发戒指 UID={target_uid} count={cnt} 结果={ok} ({msg})",
                    flush=True,
                )
                return jsonify(
                    {
                        "code": 0 if ok else 1,
                        "msg": msg,
                        "uid": target_uid,
                        "count": cnt,
                    }
                )

            return jsonify({"code": 1, "msg": f"未知的誓约 GM 接口: {path}"})

        # 6.4 其余未被蓝图或历史逻辑捕获的 /api/gm/* 统一返回规范 JSON 404
        if path.startswith("/api/gm/"):
            return jsonify({"code": 404, "msg": f"未知的 GM 接口: {path}"}), 404

        # 7. 静态资源与语音包（高性能流式双向转发 + D:\iOS_DATA 落盘存储）
        static_res_dir = os.path.join(SERVER_ROOT, "resources")
        is_cdn_res = (
            "resources/" in path
            or "download" in host
            or path.endswith((".bytes", ".ab", ".bundle", ".ys", ".patch"))
            or (
                path.endswith(".json")
                and ("resources" in path or "hash" in path or "manifest" in path)
            )
        )
        if is_cdn_res:
            fn = os.path.basename(path.split("?")[0])
            if fn and fn not in (
                "geetest.html",
                "notice_cfg.json",
                "sdk_config.json",
                "sdk_agreement.json",
            ):
                upstream_host = (
                    host if ("download" in host) else "download-eo.ys4fun.com"
                )
                return cdn_proxy.handle_resource_request(
                    path=path,
                    host=upstream_host,
                    query=qs,
                    headers=dict(request.headers),
                )

        # 8. Geetest HTML 页面 (webstatic.ys4fun.com)
        if "geetest.html" in path:
            gt_file = os.path.join(static_res_dir, "geetest.html")
            if os.path.isfile(gt_file):
                with open(gt_file, "rb") as f:
                    data = f.read()
                resp = Response(data, status=200, mimetype="text/html; charset=utf-8")
                resp.headers["Access-Control-Allow-Origin"] = "*"
                return resp

        # 9. ThinkingAnalytics 埋点拦截 (ta.ys4fun.com)
        if "ta.ys4fun" in host or "sync_json" in path or "sync_data" in path:
            return jsonify({"code": 0, "msg": "success"})

        # 10. Packaging 安装包拦截 (packaging.ys4fun.com)
        if "packaging" in host:
            return jsonify({"errorCode": "0", "data": {}})

        # 11. OSS 上传拦截（PUT / dorm_cover / mock_oss / skzy-dorm）
        if (
            request.method == "PUT"
            or "dorm_cover" in path
            or "mock_oss" in path
            or "skzy-dorm" in path
        ):
            target_host = host if host else f"{lan_ip}:443"
            resp = Response(
                f'{{"code":1,"uploadUrl":"https://{target_host}/dorm_cover/snap.png","url":"https://{target_host}/dorm_cover/snap.png"}}',
                status=200,
                mimetype="application/json",
            )
            resp.headers["ETag"] = '"d41d8cd98f00b204e9800998ecf8427e"'
            resp.headers["x-oss-request-id"] = "60B9E2B20000000000000001"
            resp.headers["Access-Control-Allow-Origin"] = "*"
            return resp

        # 12. OSS STS Token & AppUploadCfg（宿舍拍照/生成封面/分享图片上传）
        if "getAppUploadCfg" in path:
            return jsonify(
                {
                    "errorCode": "0",
                    "data": {
                        "bucket": "skzy",
                        "bucketName": "skzy",
                        "endpoint": "ys4fun.com",
                        "domain": "https://skzy.ys4fun.com",
                        "path": "dorm_cover/",
                        "prefix": "dorm_cover/",
                        "isCname": False,
                        "cname": False,
                    },
                }
            )

        if "getStsUploadToken" in path:
            return jsonify(
                {
                    "errorCode": "0",
                    "data": {
                        "accessKeyId": "STS.mock_key_id",
                        "accessKeySecret": "mock_secret",
                        "securityToken": "mock_token",
                        "expiration": "2036-01-01T00:00:00Z",
                        "bucket": "skzy",
                        "bucketName": "skzy",
                        "endpoint": "ys4fun.com",
                        "domain": "https://skzy.ys4fun.com",
                        "path": "dorm_cover/",
                        "prefix": "dorm_cover/",
                        "isCname": False,
                        "cname": False,
                    },
                }
            )

        # 13. 区服与客户端基础配置接口：gateway/get (action=base 或 action=server)
        if (
            "gateway/get" in path
            or path.endswith("/gateway/get")
            or path.endswith("/gateway/get/")
        ):
            action = request.args.get("action", "")
            if action == "base" or "action=base" in qs:
                version = request.args.get("version", "").strip()
                peer, direct_local = pc_startup_peer()
                platform_hint = request.args.get("platformType", "").lower()
                agent = ua.lower()
                windows = platform_hint == "pc" or (
                    not platform_hint and "windows" in agent
                )
                local_unknown = (
                    direct_local
                    and not platform_hint
                    and not any(
                        marker in agent
                        for marker in (
                            "iphone",
                            "ipad",
                            "ios",
                            "darwin",
                            "android",
                            "cfnetwork",
                        )
                    )
                )
                if (
                    peer
                    and version.isascii()
                    and version.isdecimal()
                    and 0 < len(version) <= 4
                    and (windows or local_unknown)
                ):
                    with pc_base_lock:
                        pc_base_versions[peer] = (version, time.monotonic() + 120)
                        pc_base_versions.move_to_end(peer)
                        if len(pc_base_versions) > 1024:
                            pc_base_versions.popitem(last=False)
                return jsonify(
                    {
                        "errorCode": "0",
                        "data": {
                            "env": "prod",
                            "config": [
                                {
                                    "key": "FORUM_URL_HOME",
                                    "value": "https://m.bbs.ys4fun.com/",
                                },
                                {"key": "USE_SDK_HOT_FIX", "value": "true"},
                                {
                                    "key": "PC_FEEDBACK",
                                    "value": "https://open.ys4fun.com/web/agreement.html?tab=support",
                                },
                                {
                                    "key": "PC_SHOP",
                                    "value": "https://skzy.ys4fun.com/main/ipay/?uidByGame=%s_%s&gameAppId=%s&gameToken=%s",
                                },
                                {
                                    "key": "FORUM_URL",
                                    "value": "https://m.bbs.ys4fun.com/gameLogin/?uidByGame=%s_%s&gameAppId=%s&gameToken=%s",
                                },
                                {
                                    "key": "OFFICIAL_URL",
                                    "value": "https://skzy.ys4fun.com/m/",
                                },
                                {
                                    "key": "REST_URL",
                                    "value": "https://prod-api-activity.ys4fun.com/skzy-activity",
                                },
                            ],
                        },
                    }
                )

            # 默认返回区服列表 (action=server)
            from server.network.server import is_host_ip_explicit

            request.args.get("mixId", str(_gen.DEFAULT_UID))
            raw_peer = (request.remote_addr or "").strip()
            forwarded_ip = (
                request.headers.get("X-Real-IP")
                or request.headers.get("X-Forwarded-For", "").split(",")[0].strip()
            )
            client_ip = forwarded_ip or raw_peer
            direct_loopback = gen_cert.is_loopback_ip(raw_peer) and not forwarded_ip
            if gen_cert.is_loopback_ip(lan_ip):
                gw_ip = gen_cert.resolve_client_target_ip(client_ip, lan_ip)
            elif direct_loopback and not is_host_ip_explicit():
                gw_ip = "127.0.0.1"
            else:
                gw_ip = lan_ip

            # 动态生成多存档自适应区服列表 (Slot 1..32)
            from server.storage.save_slot_manager import get_slot_manager

            slot_mgr = get_slot_manager()
            slot_mgr.base_port = gw_port
            slot_mgr.game_port = game_port
            slot_mgr.configure_host(lan_ip or gw_ip)
            refresh_started = time.monotonic()
            refresh_result = slot_mgr.wait_for_gateway_refresh(client_ip)
            core.log(
                f"[SDK] 区服刷新 {refresh_result}, "
                f"等待 {(time.monotonic() - refresh_started) * 1000:.1f}ms",
                "INFO",
            )
            if refresh_result == "timeout":
                # Do not return a stale successful list for a stuck action.
                # Do not take the registry lock again after this deadline.
                return Response(
                    "Save operation in progress; retry later",
                    status=503,
                    mimetype="text/plain",
                    headers={"Retry-After": "1"},
                )

            server_data = slot_mgr.build_zones_response(
                client_ip=client_ip, host_ip=gw_ip, game_port=game_port
            )
            core.log(
                f"[SDK] 区服列表 client={client_ip} "
                f"state={slot_mgr.get_session_state(client_ip)} "
                f"slots={[row['serverId'] for row in server_data]}",
                "INFO",
            )
            response = jsonify({"errorCode": "0", "data": server_data})
            response.headers["Cache-Control"] = "no-store"
            return response

        # 4.1 证书一键下载（供 iOS / Android 设备 Safari 访问 http://<HOST_IP>/cert 一键安装根证书）
        if path in ("/cert", "/ca.crt", "/sdk_ca.crt", "/sdk_cert.pem", "/cert.crt"):
            ca_p = os.path.join(SERVER_ROOT, "network", "data", "sdk_ca.crt")
            if not os.path.isfile(ca_p):
                ca_p = os.path.join(SERVER_ROOT, "network", "data", "sdk_cert.pem")
            if os.path.isfile(ca_p):
                with open(ca_p, "rb") as f:
                    cdata = f.read()
                resp = Response(
                    cdata, status=200, mimetype="application/x-x509-ca-cert"
                )
                resp.headers["Content-Disposition"] = (
                    "attachment; filename=AetherGazer_CA.crt"
                )
                resp.headers["Access-Control-Allow-Origin"] = "*"
                return resp

        # 4.2 iPhone 描述文件一键下载（供 iOS 设备 Safari 访问 http://<HOST_IP>/mobileconfig 直接安装配置描述文件）
        if path in (
            "/mobileconfig",
            "/cert/mobileconfig",
            "/ca.mobileconfig",
            "/AetherGazer.mobileconfig",
            "/sdk_ca.mobileconfig",
        ):
            mc_p = os.path.join(
                SERVER_ROOT, "network", "data", "AetherGazer.mobileconfig"
            )
            if not os.path.isfile(mc_p):
                mc_p = os.path.join(
                    SERVER_ROOT, "network", "data", "sdk_ca.mobileconfig"
                )
            if os.path.isfile(mc_p):
                with open(mc_p, "rb") as f:
                    mdata = f.read()
                resp = Response(
                    mdata, status=200, mimetype="application/x-apple-aspen-config"
                )
                resp.headers["Content-Disposition"] = (
                    "attachment; filename=AetherGazer.mobileconfig"
                )
                resp.headers["Access-Control-Allow-Origin"] = "*"
                return resp

        # 5. Token 快速登录（客户端携带本地缓存 Token，秒进游戏无等待）
        if path.endswith("/pass/user/loginByToken"):
            req_token = request.form.get("token") or request.args.get("token") or ""
            uinfo = _verify_token(req_token)
            return jsonify(
                {
                    "errorCode": "0",
                    "data": {
                        "userId": 1012030496969579190,
                        "regionNo": "1",
                        "phone": "13800000000",
                        "nickName": uinfo["username"],
                        "birth": -225014400000,
                        "gender": "male",
                        "token": uinfo["token"],
                        "valid": False,
                        "locked": False,
                        "newMsgCount": 0,
                        "totalRecharge": 0,
                        "totalRechargeDis": "0.00",
                        "realNameValid": True,
                        "realNameValidResult": "succ",
                        "adult": True,
                        "realNameUpdateLimit": 0,
                        "guest": False,
                        "privList": [],
                        "privPermList": [],
                        "inviteLimit": False,
                        "age": 25,
                        "registerFlag": False,
                        "birthday": "19990101",
                        "securityValid": False,
                        "loginType": "token",
                    },
                }
            )

        # 6. 账密登录（/sdk-api/pass/user/login 接受任意账密直接通过）
        if path.endswith("/sdk-api/pass/user/login") or (
            path.endswith("/pass/user/login") and "mix-sdk-api" not in path
        ):
            username = (
                request.form.get("username") or request.args.get("username") or "Admin"
            )
            password = (
                request.form.get("password") or request.args.get("password") or ""
            )
            uinfo = _verify_and_create_user(username, password)
            return jsonify(
                {
                    "errorCode": "0",
                    "data": {
                        "userId": 1012030496969579190,
                        "regionNo": "1",
                        "phone": str(username),
                        "nickName": str(username),
                        "birth": -225014400000,
                        "gender": "male",
                        "token": uinfo["token"],
                        "valid": False,
                        "locked": False,
                        "newMsgCount": 0,
                        "totalRecharge": 0,
                        "totalRechargeDis": "0.00",
                        "realNameValid": True,
                        "realNameValidResult": "succ",
                        "adult": True,
                        "realNameUpdateLimit": 0,
                        "guest": False,
                        "privList": [],
                        "privPermList": [],
                        "inviteLimit": False,
                        "age": 25,
                        "registerFlag": False,
                        "birthday": "19990101",
                        "securityValid": False,
                        "loginType": "username",
                    },
                }
            )

        # 7. 发送短信验证码（/sdk-api/pass/sms/send 直接返回成功放行倒计时）
        if path.endswith("/pass/sms/send"):
            phone = request.form.get("phone") or request.args.get("phone") or ""
            print(f"[SMS] 发送验证码到手机: {phone} (免验放行)", flush=True)
            return jsonify({"errorCode": "0", "data": {}})

        # 8. 短信验证码登录（/sdk-api/pass/user/loginBySms 接受任意手机号与验证码直接通过）
        if path.endswith("/pass/user/loginBySms") or path.endswith(
            "/pass/user/registerBySms"
        ):
            phone = (
                request.form.get("phone") or request.args.get("phone") or "13800000000"
            )
            auth_code = (
                request.form.get("authCode") or request.args.get("authCode") or ""
            )
            nick = phone
            if len(phone) >= 7:
                nick = phone[:3] + "****" + phone[-4:]
            uinfo = _verify_and_create_user(nick)
            print(
                f"[SMS] 手机短信登录: phone={phone}, code={auth_code} -> 登录成功",
                flush=True,
            )
            return jsonify(
                {
                    "errorCode": "0",
                    "data": {
                        "userId": 1012030496969579190,
                        "regionNo": "86",
                        "phone": str(phone),
                        "nickName": nick,
                        "birth": -225014400000,
                        "gender": "male",
                        "token": uinfo["token"],
                        "valid": False,
                        "locked": False,
                        "newMsgCount": 0,
                        "totalRecharge": 0,
                        "totalRechargeDis": "0.00",
                        "realNameValid": True,
                        "realNameValidResult": "succ",
                        "adult": True,
                        "realNameUpdateLimit": 0,
                        "guest": False,
                        "privList": [],
                        "privPermList": [],
                        "inviteLimit": False,
                        "age": 25,
                        "registerFlag": False,
                        "birthday": "19990101",
                        "securityValid": False,
                        "loginType": "phone",
                    },
                }
            )

        # 9. 手机号存在性检查与密码重置
        if path.endswith("/pass/user/isPhoneExist"):
            return jsonify({"errorCode": "0", "data": {"exist": True}})

        if path.endswith("/pass/user/resetPassword"):
            return jsonify({"errorCode": "0", "data": {}})

        def _check_is_pay_allowed():
            import server.resource_delivery.manifests as resource_manifests
            from server.network.client_version import http_platform

            plat = http_platform(request)
            record_client_platform(plat)
            curr_ver = resource_manifests.get_platform_config(plat)["version"]
            db = getattr(core, "db", None)
            if db is None:
                try:
                    from server.storage.account_db import get_db

                    db = get_db()
                except Exception:
                    pass
            pay_on = (
                (db.get_system_config("ios_pay_enabled", "0") == "1") if db else False
            )
            return bool(curr_ver == "229" and plat == "ios" and pay_on)

        if "mix-sdk-api" in path and path.endswith("/pass/user/logout"):
            return jsonify({"errorCode": "0"})

        if "mix-sdk-api" in path and path.endswith("/pass/user/login"):
            from server.network.client_version import http_platform

            platform = http_platform(request)
            record_client_platform(platform)
            from server.resource_delivery.versions import PLATFORM_CHANNEL_IDS

            req_json = request.get_json(silent=True) or {}
            channel_id, target_channel_id, channel_user_id = extract_mix_channel_login(
                request.args,
                request.form,
                req_json,
                int(PLATFORM_CHANNEL_IDS[platform]),
            )
            # The PC SDK expects a long JSON id. Keep the SDK account stable
            # across save switches, including saves with small role UIDs.
            mix_uid = _gen.LEGACY_UID
            token = f"{uuid.uuid4().hex[:32]}.{mix_uid}"
            is_pay_allowed = _check_is_pay_allowed()
            return jsonify(
                {
                    "errorCode": "0",
                    "data": {
                        "id": mix_uid,
                        "createDate": 1760276673000,
                        "modifyDate": int(time.time() * 1000),
                        "gameId": 3,
                        "channelId": channel_id,
                        "channelUserId": channel_user_id,
                        "token": token,
                        "expireDate": int((time.time() + 86400 * 365) * 1000),
                        "enableLogin": True,
                        "enablePay": is_pay_allowed,
                        "enableNewRole": False,
                        "totalRecharge": 0,
                        "registerFlag": False,
                        "inviteLimit": False,
                        "targetChannelId": target_channel_id,
                    },
                }
            )

        # 8. captcha 极验离线降级
        if path.endswith("/pass/captcha/init"):
            return jsonify(
                {
                    "errorCode": "0",
                    "data": {
                        "providerType": "geetest_v3",
                        "success": True,
                        "clientInitParam": {
                            "success": False,
                            "captchaId": "e2ad319e27f7359a23322515c536e643",
                            "challenge": "",
                            "newFailback": True,
                            "geetestUserId": "6b262a7fbdbee8b3134a1355d52c864e",
                            "offline": True,
                        },
                    },
                }
            )

        # 9. SDK 配置（客户端初始化必需）
        if path == "/config" or path.startswith("/config?"):
            from server.network.client_version import http_platform
            from server.resource_delivery.versions import PLATFORM_CHANNEL_IDS

            plat_type = http_platform(request)
            record_client_platform(plat_type)
            channel_id = int(PLATFORM_CHANNEL_IDS[plat_type])
            return jsonify(
                {
                    "errorCode": "0",
                    "data": {
                        "platformType": plat_type,
                        "gameId": 3,
                        "channelId": channel_id,
                        "appId": "bd2fc85f8ecd35fd13deec46560bb36a",
                        "appSecret": "6b262a7fbdbee8b3134a1355d52c864e",
                        "env": "prod",
                        "logLevel": 3,
                        "debug": False,
                    },
                }
            )

        # 10. SDK 游戏协议与隐私链接（导向一体化随身安全与客服中枢）
        if path.endswith("/pass/gamecfg/getInfo"):
            target_host = (
                host
                if (
                    host
                    and not host.startswith("127.")
                    and not host.startswith("localhost")
                )
                else f"{lan_ip}"
            )
            return jsonify(
                {
                    "errorCode": "0",
                    "data": {
                        "privacyUrl": f"https://{target_host}/web/agreement.html?tab=privacy",
                        "infoCollectionListUrl": f"https://{target_host}/web/agreement.html?tab=permission",
                        "thirdSdkPrivacyUrl": f"https://{target_host}/web/agreement.html?tab=permission",
                        "userAgreementUrl": f"https://{target_host}/web/agreement.html?tab=terms",
                        "childrenPrivacyUrl": f"https://{target_host}/web/agreement.html?tab=privacy",
                        "helpUrl": f"https://{target_host}/web/agreement.html?tab=support",
                        "regist": {"pc": False},
                    },
                }
            )

        # 11. 协议更新与公告（优先读取官方完整结构，杜绝字段不匹配）
        if path.endswith("/pass/game/agreementupdate/getLatest"):
            agr_p = os.path.join(SERVER_ROOT, "network", "data", "sdk_agreement.json")
            if os.path.isfile(agr_p):
                try:
                    with open(agr_p, encoding="utf-8") as f:
                        return Response(
                            f.read(), status=200, mimetype="application/json"
                        )
                except Exception:
                    pass
            return jsonify(
                {
                    "errorCode": "0",
                    "data": {
                        "id": 3,
                        "createDate": 1712783341000,
                        "modifyDate": int(time.time() * 1000),
                        "gameId": 3,
                        "title": "更新公告",
                        "content": "欢迎来到深空之眼自主节点！",
                        "startDate": 1712786400000,
                        "status": "on",
                        "sortWeight": 0,
                    },
                }
            )

        # 12. 年龄提示（动态读取 notice_cfg.json）
        if path.endswith("/pass/game/channelext/getAgeTip"):
            ncfg = _load_notice_cfg()
            tip_text = ncfg.get(
                "age_tip",
                "【深空之眼 · 隐科组特别提示】\n1. 本节点为管理员专享高维模拟世界，已解除体力限制与算力封锁。\n2. 适度抽卡益脑，沉迷游戏伤身；请管理员合理安排战斗时间，与修正者们携手守护盖亚世界！\n3. 祝管理员在此次同调观测中取得辉煌战果！",
            )
            _logger_log(
                "资产 [notice_cfg.json] 传递完毕 (200 OK)", "INFO", module="CDN"
            )
            return jsonify({"errorCode": "0", "data": tip_text})

        # 12.1 登录公告（保持官方静默，杜绝 iOS 原生 WKWebView 空指针崩溃）
        if path.endswith("/pass/game/notice/getCurrent"):
            return jsonify({"errorCode": "0"})

        # 12.0 SDK 机型与上报配置（必须返回完整的 iOS 机型映射字典和布尔值，杜绝 Objective-C 解析崩溃）
        if path.endswith("/pass/game/sdkConfig"):
            cfg_p = os.path.join(SERVER_ROOT, "network", "data", "sdk_config.json")
            if os.path.isfile(cfg_p):
                try:
                    with open(cfg_p, encoding="utf-8") as f:
                        data_content = f.read()
                        _logger_log(
                            f"资产 [sdk_config.json] 传递完毕 (200 OK, {len(data_content)}B)",
                            "INFO",
                            module="CDN",
                        )
                        return Response(
                            data_content, status=200, mimetype="application/json"
                        )
                except Exception:
                    pass
            _logger_log(
                "资产 [sdk_config.json] 动态配置传递完毕 (200 OK)", "INFO", module="CDN"
            )
            return jsonify(
                {
                    "errorCode": "0",
                    "data": {"adCodeReportEnable": False, "iosModelMap": {}},
                }
            )

        # 12.1 移动端区号与地区列表
        if path.endswith("/pass/region/list"):
            return jsonify(
                {
                    "errorCode": "0",
                    "data": [
                        {
                            "id": 1,
                            "regionNo": "86",
                            "nameZhCn": "中国大陆",
                            "sortWeight": 100,
                        },
                        {
                            "id": 2,
                            "regionNo": "852",
                            "nameZhCn": "中国香港",
                            "sortWeight": 90,
                        },
                        {
                            "id": 3,
                            "regionNo": "853",
                            "nameZhCn": "中国澳门",
                            "sortWeight": 80,
                        },
                        {
                            "id": 4,
                            "regionNo": "886",
                            "nameZhCn": "中国台湾",
                            "sortWeight": 70,
                        },
                    ],
                }
            )

        # 12.2 移动端全局系统配置
        if path.endswith("/pass/syscfg/getGlobalCfgInfo"):
            is_pay_allowed = _check_is_pay_allowed()
            return jsonify(
                {
                    "errorCode": "0",
                    "data": {
                        "openRegister": True,
                        "openLogin": True,
                        "openPay": is_pay_allowed,
                        "guestLogin": False,
                        "phoneLogin": True,
                        "quickLogin": True,
                    },
                }
            )

        # 13. 防沉迷配置（成年人无限制）
        if path.endswith("/pass/syscfg/getIndulgeLimitCfgInfo"):
            return jsonify(
                {
                    "errorCode": "0",
                    "data": {
                        "realNameStatus": "on",
                        "realNameDefResult": "succ",
                        "realNameTip": "已完成实名认证",
                        "indulgeTimeStatus": "off",
                        "indulgeRechargeStatus": "off",
                        "enableGameEvent": True,
                    },
                }
            )

        # 14. 资源版本更新检查（根据客户端平台定向分发：PC / iOS / Android）
        if path.endswith("/pass/game/updateversion/getLatest"):
            req_json = request.get_json(silent=True) or {}
            req_json = req_json if isinstance(req_json, dict) else {}
            plat = str(
                request.args.get("platformType")
                or request.form.get("platformType")
                or req_json.get("platformType")
                or ""
            ).lower()
            chid = str(
                request.args.get("channelId")
                or request.form.get("channelId")
                or req_json.get("channelId")
                or ""
            )
            # Official Mix SDK request channels, distinct from Manifest plugin IDs.
            # Android official and iOS both use 7; PC official uses 9; PC Bilibili uses 10
            known_channels = {"9": ("pc",), "10": ("pc",), "7": ("ios", "android")}
            if (
                plat in ("pc", "android", "ios")
                and chid in known_channels
                and plat not in known_channels[chid]
            ):
                return jsonify(
                    {"errorCode": "1", "errorMsg": "平台与渠道不匹配", "data": []}
                )
            from server.network.client_version import http_platform

            cur_plat = http_platform(request)
            is_ios, is_android = cur_plat == "ios", cur_plat == "android"

            record_client_platform(cur_plat)

            import server.resource_delivery.manifests as resource_manifests

            explicit_app = (
                request.args.get("appVersion")
                or request.form.get("appVersion")
                or req_json.get("appVersion")
            )
            if explicit_app is None and cur_plat == "pc":
                peer, _ = pc_startup_peer()
                with pc_base_lock:
                    hint = pc_base_versions.get(peer)
                    if hint and hint[1] > time.monotonic():
                        explicit_app = hint[0]
            try:
                manifests = resource_manifests.distribution_entries(
                    cur_plat, explicit_app
                )
                target_install_version = (
                    manifests[0]["install_version"]
                    if manifests
                    else resource_manifests.get_effective_app_version(
                        cur_plat, explicit_app
                    )
                )
            except (ValueError, OSError) as error:
                return jsonify({"errorCode": "1", "errorMsg": str(error), "data": []})
            now_ms = int(time.time() * 1000)
            entries = []
            for manifest in manifests:
                prefix = manifest["download_path"]
                entries.append(
                    dict(
                        createDate=now_ms,
                        modifyDate=now_ms,
                        sortWeight=0,
                        type="noInstall",
                        version=manifest["resource_version"],
                        versionName=manifest["version_name"],
                        matchedAppVersion=manifest["app_version"],
                        forceUpdate=False,
                        fileSize=0,
                        disDate=now_ms,
                        downloadUrl=f"https://download-eo.ys4fun.com{prefix};https://download.ys4fun.com{prefix}",
                        extraData=json.dumps({"assethash": manifest["assethash"]}),
                        platformType=cur_plat,
                        enableWhiteList=False,
                        enableFullPub=True,
                        enableGrayPub=True,
                        assethash=manifest["assethash"],
                        batchId=0,
                    )
                )
            print(
                f"[SDK] {cur_plat} 渠道{chid or resource_manifests.CHANNELS[cur_plat]} "
                f"资源方案: {[m['profile_id'] for m in manifests]} "
                f"匹配底包: {[m['app_version'] for m in manifests]} 安装包: {target_install_version or '无'}",
                flush=True,
            )
            # An auto request without an installed build cannot be offered an update.
            if target_install_version is None:
                return jsonify({"errorCode": "0", "data": entries})
            if is_ios:
                install_url = "https://apps.apple.com/cn/app/id1507863649"
            elif is_android:
                install_url = "https://download-eo.ys4fun.com/android/resources/"
            else:
                install_url = _PC_INSTALL_URLS.get(target_install_version)
                if not install_url:
                    return jsonify({"errorCode": "0", "data": entries})
            entries.append(
                dict(
                    createDate=now_ms,
                    modifyDate=now_ms,
                    sortWeight=0,
                    type="install",
                    version=target_install_version,
                    versionName=target_install_version,
                    forceUpdate=False,
                    fileSize=0,
                    disDate=now_ms,
                    downloadUrl=install_url,
                    platformType=cur_plat,
                    enableWhiteList=False,
                    enableFullPub=True,
                    enableGrayPub=False,
                    batchId=0,
                )
            )
            return jsonify({"errorCode": "0", "data": entries})

        # 15. SDK 服务器时间
        if path.endswith("/pass/sys/time"):
            return jsonify({"errorCode": "0", "data": int(time.time() * 1000)})

        # 16. 可选素材回放匹配（若传入 material 且有命中，保留作为备用）
        if idx:
            cands = idx.get((host, path)) or idx.get(("*", path)) or []
            if cands:
                ent = None
                for e in cands:
                    if e.get("query") == qs:
                        ent = e
                        break
                if ent is None:
                    for e in cands:
                        if e.get("query", "").split("&")[0] == qs.split("&")[0]:
                            ent = e
                            break
                if ent is None:
                    ent = cands[0]
                resp = ent.get("response") or ""
                ctype = ent.get("ctype") or "application/json"
                return Response(resp, status=ent.get("status", 200), mimetype=ctype)

        # 17. 其余未匹配（上报/日志/埋点等）→ 统一返回成功
        return jsonify({"errorCode": "0", "data": {}})

    @app.errorhandler(Exception)
    def _handle_exception(e):
        import traceback

        tb = traceback.format_exc()
        print(
            f"[HTTPS EXCEPTION] path={request.path} host={request.host} err={e}\n{tb}",
            flush=True,
        )
        if request.path.startswith("/api/gm/"):
            return jsonify(
                {"code": 50000, "msg": f"服务器内部异常: {e}", "data": None}
            ), 200
        return jsonify({"errorCode": "0", "data": {}, "errorMsg": str(e)}), 200

    return app
