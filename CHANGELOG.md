# Alpha Persei Cluster · Detailed Changelog

[← Back to Main README](./README.md) | [简体中文](./CHANGELOG_CN.md) | **English**

> This document archives detailed release notes and technical changelogs for each version. For the project overview, download and development instructions, and guide index, see [README.md](./README.md).

---

## Unreleased (2026-11-27)

### Key Update Highlights:

1. **Web Control Panel Migration**: Migrated to SolidJS 2 with `@solidjs/web` and `@lucide/solid`, Tailwind CSS 4, and Vite.
2. **Frontend Modularization**: Organized domain API modules, feature slices, and shared atomic components into shell, layout, UI, item, and feedback groups, alongside state providers, hooks, helpers, and data catalogs.
3. **TypeScript and Tooling**: Enabled strict TypeScript 7 through `typescript-native-bridge`; added oxfmt, type-aware oxlint with `@mzwing/oxc-config`, and knip.
4. **Verification**: `pnpm -r update -L` succeeded; existing `check-avatar-assets` (216), `check-save-catalog` (8), and `check-save-form` (20) checks passed.
5. **Test Suite Cleanup**: Renamed the `verify_*.py` scripts to `test_*.py` so CI runs them, moved shared fixtures into `server/tests/support/`, and removed source-text, duplicate, and implementation-detail tests; `unittest discover` now runs 1201 tests.
6. **Server Fixes**: Minigame operations are registered at startup instead of on the first login payload; PT Scroll no longer claims Citong voyage (type 84) stages; save generation config hashes ignore CRLF line endings; daily, weekly and monthly 05:00 resets, sign-in dates and other game calendar logic now always use UTC+8 instead of the host time zone; tutorial completion operations are registered at startup, so completed tutorials persist after logging back in; Theme 44 restores the required contract welfare shop (37) state and filters lucky-bag goods 3009003 and 3009004, which lack client resources, out of shop configuration, state and single-shop refresh responses while rejecting their purchase, preventing the associated UI from freezing. Duplicate UDP 132 battle reports now resend 134/135 acknowledgements without re-executing result callbacks; Core dispatch errors for `cs_54032` return the native `sc_54033` error settlement frame so the client does not wait indefinitely.
7. **Dependency Updates**: Updated cryptography to 50.0.2 and Werkzeug to 3.1.9; CI now uses `actions/checkout@v7`, `actions/setup-node@v7`, `actions/setup-dotnet@v6`, `pnpm/action-setup@v6`, and `astral-sh/setup-uv@v10.4.0`.
8. **Build 334 Manifests**: Bundled the official Build 334 (v5.3.6) manifests for PC, Android and iOS as the automatic default, so 334 clients no longer receive the 321 profile and re-download resources after switching between official and private servers ([#25](https://github.com/Mint-ARK/Alpha-Persei-Cluster/issues/25)).
9. **Nix Flake, NixOS and nix-darwin Modules**: Added `AG_STATE_DIR` (`server/__init__.py`) to store all mutable state (saves, certificates, logs, config, and backups) under that directory when set while leaving the layout unchanged when unset, a non-interactive `admin-auth` manager subcommand (`server/admin/linux/manager.py`) that writes the panel auth file from a password on stdin, and panel restart support for any systemd unit with `Restart=on-failure` or `Restart=always` (`server/admin/launch_settings.py`). Added a Nix flake providing `packages.<system>.default`, `packages.<system>.web`, `overlays.default`, `nixosModules.default`, and `darwinModules.default` (`services.alpha-persei-cluster`, defined under `modules/`). CI builds the Nix package in `.github/workflows/build.yml`, and `.github/workflows/update.yml` updates `devenv.lock` and `flake.lock`, pins nixpkgs to the revision locked by `mzwing/nur-packages`, and refreshes the pnpm dependency hash in `web.nix`.
10. **Always-On In-Game Recharge**: In-game recharge is now always enabled across PC, Android, iOS, and Bilibili PC (previously SDK responses only enabled pay for iOS clients on resource version 229 with a panel switch on, leaving it effectively off on the default 334 resources): `server/network/http/routes.py` returns `enablePay: true` on Mix SDK `/pass/user/login` and `openPay: true` on `/pass/syscfg/getGlobalCfgInfo`, `server/network/http/bilibili_sdk.py` returns `can_pay: true` on `/cg/api/client/can.pay`, and the obsolete `/api/gm/system/pay_switch` endpoint and "开放游戏内直购" panel switch (iOS 229 only) have been removed. No real payment occurs; the existing `cs_34010` handler delivers immediately (diamonds with first-purchase double, Constant Observation small monthly card +30 days, battle pass tiers, and cumulative recharge points).
11. **Single-Player Gameplay and HTTPS Photo Storage**: Disordered Abyss and solo reserve teams (`server/domains/challenges/abyss/`, `server/network/protocol/reserve_codec.py`) add table-driven layer unlocking, normal and multi-phase boss settlement (`stage_type=1003`), layer and stage resets (`cs_55002` / `cs_55004`), layer clear rewards (`cs_55006`), stage lock toggling (`cs_55012`), regression flag acknowledgment (`cs_55020`), dynamic `sc_55001` snapshots, and solo reserve team save and reset (`cs_63008` / `cs_63002`); Sigil Crossroads Exploration (`server/domains/challenges/equip_explore/`) adds difficulty selection (`cs_35100`), map reset (`cs_35102`), node reachability validation, buff and heal nodes (`cs_35104` / `cs_35106`), weekly point and layer task rewards (`cs_35108`), combo skill saving (`cs_35110`), `sc_35001` / `sc_35003` snapshots, and battle settlement (`stage_type=40`); Ancient Phantom (Multi-Heart Demon) and solo local leaderboards (`server/domains/challenges/heart_demon/`, `server/domains/challenges/rank.py`) add multi-stage team locking (`cs_75020` / `cs_75022`), boss HP sync (`cs_75028`), run reset preserving historical high scores (`cs_75026`), `stage_type=82` settlement (`sc_75025` / `sc_75017`), and single-player local rank queries (`cs_69000` / `cs_69002` / `cs_69004` / `cs_69006`) reflecting the current save's own score without synthetic players; BackHome solo idol PVE and AutoChess solo card collection (`server/domains/backhome/idol_ops.py`, `server/domains/backhome/service.py`, `server/network/multiplayer_policy.py`, `server/domains/autochess/service.py`) unblock solo idol fighter selection (`cs_58176` / `cs_58178`), switch `cs_58186` / `cs_58164` PVE rounds to character five-stat attributes and official stage configs, and implement AutoChess solo card pack opening (`cs_90064`), draw history (`cs_90066`), and card synthesis (`cs_90068`); HTTPS wedding and dorm photo persistence (`server/network/http/photo_storage.py`, `server/network/http/routes.py`) validates and atomically stores `PUT` / `POST` PNG, JPEG, and WebP uploads under `STATE_ROOT/uploads` and serves them on `GET` / `HEAD` with matching MIME types and ETags instead of returning upload JSON on read requests.
12. **Official-Server Login Capture & Conversion**: Ported from upstream `v5.0.7-rc1`, added `python -m server.main capture` (`server/capture/cli.py`, `record_login.py`, `login_capture.py`, `windows_login_capture.py`) for Windows admin `--auto-tcp`, manual TCP relay, optional `--with-backhome` snapshots, and `--import-file` `.bin`/`.backhome.bin` imports, alongside `server/tools/capture/convert.py`, `scripts/server.sh`, `59011` capture-import login handling (`server/network/login.py`), `seed_collected_birthday_mail` (`server/domains/mail/service.py`), and the launcher capture view (`launcher/CaptureSupervisor.cs`, `launcher/MainPage.xaml(.cs)`).
13. **Protocol Codec, Shop Baseline & Login Prewarm**: Optimized protobuf encoding in `server/network/protocol/codec.py` with one-time locked schema setup, single-byte varint lookup, cached field metadata, and `bytearray` output; replaced `login_push` shop templates with shipped `server/domains/commerce/data/shop_baseline.json` (`server/domains/commerce/shop.py`); added `LoginPrewarm` (`server/network/login_prewarm.py`, `login_prewarm_policy.py`, `server/storage/save_slot_manager.py`) to pre-encode `sc_20007` in background worker processes; and updated `server/network/login.py` (`login_account_snapshots.py`, `activity_login_metadata.py`, `--shuffle-login-frames`, and `/api/gm/*/login_frames` routes in `server/admin/api.py`, without a panel editor).
14. **Return-Player Activity, Challenges & Gameplay Fixes**: Added return-window snapshots, session tasks, sign chances, and retrieval rewards (`server/domains/regression/`, `server/engine/operations.py`, `task_listener.py`, `generator.py`, `server/storage/account_db.py`, `data/db_schema.sql`), persisted Enchantment Challenge refreshes and level gating (`server/domains/challenges/enchantment.py`), and saved-state Matrix weekly login frames (`server/domains/challenges/matrix_login.py`). Added level and prerequisite-clear unlocking for resource stages (`server/domains/chapters/stage.py`, `resource_stage_unlock.json`, `server/engine/middleware.py`), Skuld archive read state (`24040`/`24041`/`24043`/`24045`), BackHome dance views (`58063`/`58173`/`58203`), hero `clear_mission_list` persistence, reservation/reminder frames (`40024`/`21012`), and fixes across Rogue, AutoChess (`89109`), Polyhedron, Quanzhou (`86037`), resident point frames (`60201`/`85101`), achievements, bulk mail deletion, fatigue purchase counts, and unavailable skin-draw activity filtering (`server/domains/gacha/skin_draw.py`).
15. **AI Chat, Stickers, Compaction & Audited Mail**: Added native AI stickers (`server/domains/ai/stickers.py`, `/api/gm/aichat/stickers`), per-save API profile model pools and model listing (`/api/gm/aichat/models`), standalone test chat (`/api/gm/aichat/test_chat`), token-budget context fitting and fingerprint-verified compaction (`server/domains/ai/compaction.py`, `/api/gm/aichat/context`, `/api/gm/aichat/compact`), gameplay-event memory and event-triggered proactive chats (`server/domains/ai/event_memory.py`, `proactive_service.py`), AI game-mail tools (`server/domains/ai/game_tools.py`), and `AccountDB.after_commit` savepoint rollback handling (`server/storage/account_db.py`); updated `MailService.send_audited_mail` (`server/domains/mail/service.py`) to store per-save GM mail dispatch history instead of simulated-success logs.
16. **Resources, CDN Locking & Local PC Manifest Matching**: Added the three-tab resources UI (`server/web/src/features/resources/ResourcesPanel.tsx`), permanent deletion for recycled derived manifests (`server/resource_delivery/manifests.py`, `/api/gm/system/resource_manifests/delete`), per-directory CDN asset locks (`server/resource_delivery/cdn/integrity.py`), voice manifest status checks (`download_index.py`, `download_queue.py`), startup app-version hints (`server/network/client_version.py`, `http/routes.py`), local Windows PC installation inspection (`server/resource_delivery/versions.py` `find_client_installations`, `/api/gm/system/client_installation`, `LaunchForm.tsx`), and restored iOS 229 / PC 227 native manifest snapshots (`server/resources/`, `server/resource_delivery/data/native_manifest_sources.json`), while keeping `auto` selection on the newest ready native profile with local-PC digest matching on Windows instead of locking mobile to 321.
17. **Saves, GM Dashboard & Overview Module Status**: Added inactive-save rename with registry/file backup and restart/launch-target guards (`server/storage/save_slot_manager.py` `rename_save`, `server/admin/launch_settings.py` `guard_save_rename`, `/api/gm/saves/rename`, `SavePreview.tsx`), atomic staging for `post_backup_db`, and backend-driven overview module status (`server/storage/gm_service_modules.py`, `gm_reader.py`, `server/web/src/features/overview/ModuleMatrix.tsx`) reporting 113 fork modules with live HTTPS/battle listener state and `pyproject.toml` version lookup.
18. **Web Panel Skins, Toasts, Battle Pass & Contributors**: Rebuilt skins and backdrops (`server/web/src/state/skin.tsx`, `components/shell/SkinBackdrop.tsx`, `features/settings/SkinSettings.tsx`) with `localStorage` config and IndexedDB wallpapers, global toast and `<dialog>` confirm providers (`state/toast.tsx`, `components/feedback/ConfirmDialog.tsx`), standalone battle pass page (`features/battlepass/BattlePassPanel.tsx`, `#battlepass`), live sidebar mail-draft badge (`components/shell/Sidebar.tsx`), and editable IDE/model contributor charts under the About `dev` tab (`features/agreement/AgreementPanel.tsx`, `contributors/`); omitted upstream's WebView HostBridge console and login-planner preview.
19. **Launcher Process Verification, Port Scanner & Release Packaging**: Persisted PID, start time, and server directory (`launcher/AppConfigManager.cs`, `ServerSupervisor.cs`) to validate ownership before reattach or port recovery; added configured listener port-conflict scanning (`launcher/ServerPortPlan.cs`, `MainPage.xaml.cs`); included compiled XAML in `launcher/LocalServer.csproj` and shell LF rules in `.gitattributes`; and updated `server/tools/release/` (`release_contract.json`, `server/tests/test_package_contract.py`) to require nonempty Python/shell files, Build 334 and restored 229/227 manifests, and capture modules.
20. **Login Performance, Hero Prewarm & Channel Shop Builds**: Ported from upstream `v5.0.7-rc2`; `server/network/login.py` and `server/network/server.py` add login performance logging for packet receipt, heartbeat work, preparation stages, dynamic frame generation/packing, socket sending, and the slowest dynamic frames while retaining existing login behavior. `server/network/login_prewarm.py` preloads shared static game configuration, prepares `sc_14009` hero payloads per save/UID with input-fingerprint validation before cache reuse, and pre-encodes `sc_20007` shop configuration for the current and selected native channel resource builds; `server/main.py` enables channel-version prewarming.

---

## Current Release: v5.0.5 (2026-11-18)

This release merges community PR fixes, refines iOS SDK reporting behavior, and resolves shop frame and recommended equipment issues. Please visit the [GitHub Releases Page](https://github.com/Mint-ARK/Alpha-Persei-Cluster/releases) to download the latest packages and checksum files.

### Key Update Highlights:

1. **Merged Community PR Fixes (PR #13 / #14 / #15 / #17)**:
   - **PR #13**: Fixed the missing response (`sc_13057`) when querying or updating sigil decomposition settings.
   - **PR #14**: Fixed an empty-context crash in the Dimensional Variable (Polyhedron) clear event (`POLYHEDRON_PASS`) and restored task progress notifications.
   - **PR #15**: Updated battle report parsing to skip empty party slots according to native packet conventions while preserving HP boundary checks, and isolated release-repo battle regression test names.
   - **PR #17**: Updated the Windows desktop launcher (`LocalServer`) to detect system Python 3.14 registry entries and standard repository source directories (`LocalServer/` + `v5_server/`).

2. **iOS SDK Reporting Parameter Adjustment**:
   - Changed `adCodeReportEnable` from `true` to `false` for iPhone/iOS SDK configuration and server responses.

3. **Shop Frame & Catalog Fixes**:
   - Adjusted shop update frames (`sc_20005` / `sc_20013`) to filter duplicate static-refresh items and fix rolling-limit countdown synchronization, resolving PC shop back-button and post-purchase UI glitches.
   - Supplemented missing v321 Sigil R&D shop (Shop 32) entries and automatically backfilled them for both new and existing saves.

4. **Dynamic Recommended Equipment Generation**:
   - Enabled dynamic/full generation of cultivation guide and recommended sigil configurations (`sc_12097`), along with updated sigil suit position mappings.

---

## v5.0.4 (2026-11-14)

This release focuses on overhauling the active CDN download pipeline, resolving save/server selection connection hangs, and introducing three new gacha probability models.

### Key Update Highlights:

1. **CDN Active Download Pipeline & Resource Distribution Overhaul**:
   - Added configurable **bandwidth rate limiting** for active downloads.
   - Fixed disk selection issues for asset storage and resolved a bug where custom disk locations did not propagate to cache index creation.
   - Fixed repeated full index rebuilds after interrupted downloads and significantly optimized **index rebuild performance**.
   - Fixed an issue where newly added official asset manifest versions could not be selected for distribution in the web panel.
   - Adjusted manifest download routing and enabled queuing download tasks directly after checking for updates.
   - Added **voice pack selection** and **asset download mode selection** to the active downloader.
   - Synchronized Build 332 manifests and panel item catalogs, fixed Cross-pool Shifted Flower deductions, and added web panel launch-parameter and cycle management.

2. **Server / Save Selection Hang Fix**:
   - Fixed connection hangs when switching servers or save slots (previously requiring signing out of the SDK and logging in again to recover).

3. **Three New Gacha Probability Models (4 Models Total)**:
   - **Model 0**: Original default model (legacy baseline).
   - **Model 1**: Improved Model 0 that fixes the 90-pull banner first-S guaranteed UP bug to match official rules.
   - **Model 2**: Calibrated main lookup-table model that inversely fits a soft-pity curve from a base rate and target overall rate; includes a default **+0.005 percentage-point margin** to counter RNG seed variance so the long-run rate stays at or above **2.40%**.
   - **Model 3**: Feedback-circuit shadow model ("pulling back lucky streaks and boosting unlucky streaks"); includes a special bias setting where `100` shifts single-pull S-rank probability directly to a guaranteed hit (adjustable in the web panel), plus **cold-start overshoot and large-parameter dilution protections**.

   #### Probability Comparison Across Models

   | Pool | Model 0 (Legacy) | Model 1 (Pity Fix) | Model 2 (Lookup Table) | Model 3 (Feedback) |
   | --- | ---: | ---: | ---: | ---: |
   | 70-Pull Expansion / Standard / Functor | 2.411% | 2.411% | 2.398% | **2.405%** |
   | 90-Pull Anchored (Official Rules) | 2.162% | 2.989% | 2.396% | **2.409%** |
   | 90-Pull Anchored (Legacy Rules) | 2.162% | — | 2.398% | **2.411%** |

   > **Note**: Measured across 4 different random seeds totaling **4,000,000 pulls** via Monte Carlo simulation; all calibrated models converge in probability to the target rate (`0.024`) at large sample sizes.

   #### Model 2 Algorithm & Panel Parameters

   Model 2 exposes three numeric inputs in the panel ([Gacha Panel (`GachaPanel.tsx`)](server/web/src/features/gacha/GachaPanel.tsx)), with defaults `1.6`, `2.4`, and `0.005` (the first two in `%`, the third in percentage points). The backend automatically fits the soft-pity curve without requiring per-pull manual weights:

   | Input Field | Default | What It Controls |
   | --- | --- | --- |
   | Base Rate (%) | `1.6` | Per-pull probability of any S/5-star before entering soft pity (`1.60%`) |
   | Overall Target (%) | `2.4` | Target long-run S-rank rate including soft and hard pity |
   | Target Margin (pp) | `0.005` | Added onto the overall target (`2.405%` default fit; set `0` for `2.400%`) |

   Because the margin is added to the long-run target, early pulls remain flat at `1.60%`.

   * **Soft-Pity Fitting Formula** (see [fitting implementation (`draw_models.py`)](server/draw_models.py)):
     For the 70-pull banner, pulls 1–65 stay fixed at `1.60%` and pull 70 is guaranteed (`100%`). Pulls $k \in \{66, 67, 68, 69\}$ follow:

     $$P(k) = 1.60\% + (100\% - 1.60\%)\left(\frac{k - 65}{70 - 65}\right)^\gamma$$

     The server uses binary search over $\gamma$ until the renewal-process long-run rate matches the target. With default settings, single-pull S-rank chances at pulls 66–69 are **`13.60%`, `31.30%`, `52.06%`, and `75.10%`**.

   * **90-Pull Rules & Valid Bounds** (see [90-pull renewal rate (`draw_models.py`)](server/draw_models.py)):
     The 90-pull banner enters soft pity at pull 81 by default (off-banner S-ranks count toward the overall rate, while pity resets only upon obtaining the featured UP). Enabling **"90-pull S guarantees UP (Legacy)"** switches soft pity back to pull 66. With a `1.60%` base rate, the shared `(Overall Target + Margin)` across both 70- and 90-pull curves must fall roughly within **`2.3645%–2.4423%`** (e.g., `2.42 + 0.005 = 2.425%` is valid, while values like `3` will report out of bounds).

---

## v5.0.3 (2026-11-06)

This release introduces password protection for the web management console in public network deployments and deep fixes for minigames and core gameplay systems. To download validated portable packages, installer packages, or Linux core archives, visit the [v5.0.3 Release Page](https://github.com/Mint-ARK/Alpha-Persei-Cluster/releases/tag/v5.0.3) and verify downloaded archives using [`SHA256SUMS_v5.0.3.txt`](https://github.com/Mint-ARK/Alpha-Persei-Cluster/releases/download/v5.0.3/SHA256SUMS_v5.0.3.txt).

**We strongly recommend downloading the portable archive [`AetherGazer_Server_v5.0.3_Portable.zip`](https://github.com/Mint-ARK/Alpha-Persei-Cluster/releases/download/v5.0.3/AetherGazer_Server_v5.0.3_Portable.zip), which requires no installation.** After extraction, you can launch it via `启动离线单机服务(控制台).bat` for command-line mode, or run `LocalServer.exe` / `启动离线单机服务(GUI界面).bat` for the desktop host. For Linux users, please use [`AetherGazer_Server_v5.0.3_Linux_Core.zip`](https://github.com/Mint-ARK/Alpha-Persei-Cluster/releases/download/v5.0.3/AetherGazer_Server_v5.0.3_Linux_Core.zip) and execute `sh server.sh setup` to complete the interactive setup and set an administrator security password.

### Key Update Highlights:

1. **Web Console Password Authentication**: Added an administrative password protection mechanism designed for public server deployments. Please remember the password set during initialization. Added a minimal WinUI 3 password lock screen, persistent sessions, CSRF validation, and data polling restrictions for unauthenticated users. Added brute-force rate limiting with HTTP 429 countdown responses. The Linux setup wizard requires an administrator password with 0600 permissions, mounted by the service template.
2. **Windows Core Source Package**: Released a lightweight core package containing pre-built web assets without bundled desktop launchers or pre-installed Python environments.
3. **Overhauled Linux Deployment Wizard**: The streamlined setup script is now fully compatible with WSL 2 (Ubuntu 20.04+), Termux (Android 8.1+ Rooted), and OpenCloudOS 9.
4. **Minigame Gameplay Logic Completion**:
   1. **Citong Alley (Quanzhou)**: 53 main quests, 129 sub-quests, 11 sailing stages, and 2 character battles; quest milestone rewards yield **2.7x** the requirement for max level, allowing players to claim all rewards without exhausting all exploration.
   2. **Battle of Dojo (Autochess)**: Players can now directly challenge the configured boss after four consecutive wins and claim victory rewards properly.
   3. **Verthandi Resident Event**: Passing stages now directly awards full scores, eliminating repetitive grinding.
   4. **Resident Events**: Fixed erroneous deliveries of expired limited-time rewards.
5. **Fictional Deduction (RogueTeam) Iteration**:
   Incorporated the community patch from **[Issue #8](https://github.com/Mint-ARK/Alpha-Persei-Cluster/issues/8)** and overhauled the finite state machine:
   - Unified ownership of run sessions, floors, main/hidden maps, nodes, and pending choices to prevent illegal phase skipping, stale session requests, and duplicate settlements.
   - Fixed drop deduplication, merchant pricing, immediate purchase effects, milestone points, mechanism selection, and reward queues.
   - Connected transitions for hidden island entries, story battles, reward claims, and returning to the main board.
   - Fixed the sequencing of endgame battles, story confirmations, settlements, reward distribution, and reconnect recoveries.
   - Restored 7 active effects across 5 relics, program upgrades, and immediate chain triggers.
   - Correctly activated, saved, and restored tactical directives upon collecting 6 identical school programs; the first activated school is locked for the run.
   - Recorded post-battle residual energy and tracked single-directive kill statistics based on genuine battle reports.
   - Reconnected 17 verified RogueTeam achievements (10 clear/possession, 6 tactical acquisition, 1 single kill).
   - New saves automatically skip the unready 101 tutorial while retaining 501 story and onboarding guides.
   *(Note: Per-character HP persistence and remaining relics/tech perks will be polished in subsequent updates; the core state machine, endgame settlements, and achievements are now fully hooked up.)*
6. **Reward and Achievement System Hardening**:
   - Deduplicated batched achievement requests and verified eligibility in atomic transactions, preventing duplicate claims or claiming unearned rewards.
   - Fixed legacy achievement thresholds to avoid faking unread content as fully read.
   - Fixed gacha ticket deductions and reward granting when essential server responses fail.
   - Fixed target banner cross-contamination under shared pity pools.
   - 4-star Functors are now generated strictly according to the currently selected Gen-zone.
   - Fixed pre-built but unowned characters from being misidentified as owned and prematurely converted to Intel shards.
   - Aligned displayed rewards with actual inventory increments for permanent items and capacity caps.
   - Employed delta/instance frames for new functors, sigils, and characters, reducing full-sync overhead.
   - Prevented fallback SQL insertions when public reward pipelines fail, eliminating duplicate deliveries.
   - Validated package consumption and candidate choices prior to item usage to prevent empty consumption or out-of-bounds selections.
7. **Character Progression & Admin Cat Fixes**:
   - **Sigils**: Fixed slot ownership, double slot occupation, breakthrough costs/experience checks, gen-zone reconstruction confirmations, and invalid enchantment preview indexes.
   - **Functors**: Fixed awakening targets, materials, and instance handling while preserving transcendence and equip references.
   - **Chips**: Fixed invalid presets, misaligned characters/slots, and missing prerequisites; achievements now tally real ownership.
   - **Battles**: Prevented duplicate battle IDs within the same millisecond; concurrent settlements only award assets once.
   - **Sweeps & Tasks**: Preserved gameplay, team, and combo contexts, preventing battle progression from misfiring lobby interaction quests.
   - **Mood & Collection**: Restored battle, sweep, and daily reset mood sync; added missing 7-tier faction collection rewards.
   - **Admin Cat**: Fixed early termination, log config referencing, 05:00 day boundary and weekend claim windows; fixed UI freeze after dispatch.
8. **Onboarding, Monthly Pass & Customization Fixes**:
   - Fixed game days, final days, and duplicate claiming in newbie check-in.
   - Fixed eligibility, claimed records, and task status for newbie level and cumulative progress rewards.
   - Persistently cleared 5 categories of newbie notification badges.
   - Prevented base status from overriding active 30-day monthly passes; synchronized online status upon claiming.
   - Fixed response sequence and failure rollbacks for uncollected battlepass tier rewards.
   - Fixed loss of stamina recovery baseline when system clocks rollback.
   - Fixed custom loading wallpapers resetting to default 3 images upon reconnect.
   - Synchronized illustration reward claim states.
   - Fixed cross-month blue dot misalignment on the web check-in calendar.
9. **Linux / WSL / Termux Deployment & CDN Overhaul**:
   - Unified legacy shell scripts into **`sh server.sh`**, offering interactive setup, env checks, dependency installation, start, stop, and status querying.
   - Guided setup checks dependencies and ports, captures local/LAN/public IPs, and persists configurations.
   - Integrated optional Nginx templates with syntax validation, hot reload, and failure rollbacks.
   - Termux optimizations: high-port defaults, local IP binding, and system package guidance.
   - Three CDN modes: **off, relay-only, and relay-with-cache** (default: off).
   - Eliminated invalid outbound IP blocks and fixed HTTP/TLS stream truncation errors.
   - Resolved Chinese filename encoding issues inside Linux ZIP archives.
   - **Standardized Official Android Channel to 7** (Channel 8 for Bilibili), synchronizing SDKs, asset probing, and web parameters.
   - Fixed server selection delays when creating/deleting saves on public iOS instances.
10. **Recurring Dream, Dark Zone, Polyhedron & WarChess Advancements**:

    | Mode | Key Changes |
    | :---: | :--- |
    | **Recurring Dream** | Unified Thursday 05:00 refresh; fixed reward eligibility, boss score collisions, stale cross-period battle reports, post-claim resets, and cross-boss character locks. |
    | **Hazard Zone (Final)** | Unified Monday/Thursday 05:00 semi-weekly reset; enabled team-relay handoffs and isolated challenge reports across saves. |
    | **Regular Dark Zone** | Preserved exact star requirements; fixed star rewards eligibility and repeat claims without blindly treating runs as 3-star clears. |
    | **Iterative Verification** | Added Mode 4 reward eligibility, history tracking, and task rollback logic; remaining modes and 5-team totals will follow. |
    | **Dimensional Variable** | Fixed "refresh in 7000+ days" bug to **every Monday 05:00**; refined opening, door selection, shops, recruitment, battles, weekly rewards, and reconnect recovery. |
    | **WarChess (Casualties Observation)** | Completed 14 battles, 3 small chests, 2 large chests, mechanisms, 100% progress, and mission recovery on the initial map. |

11. **Resident Minigames Completion List**:

    | Minigame | Major Improvements |
    | :---: | :--- |
    | **Mecha Gear Challenge** | Added stage prerequisites, vehicle unlocks, and archive rewards; fixed kill/retrofit/archive quests; added login state recovery. |
    | **Night Tales** | Separated main storyline and challenge save slots; fixed exit, interruptions, stale games, and duplicate settlements; added challenge and reading tasks. |
    | **Climbing Ladder** | Blocked multiplayer matchmaking while granting 4 permanent quest rewards with anti-duplication records. |
    | **Muted Light Chronicle** | Added normal chapter exploration, prerequisites, resets, and tasks; implemented Extreme Study 4-chain battles with affix, lineup, and HP inheritance. |
    | **Remote Village / Hela Pinball** | Fixed skill slots and equipped skill validation; separated normal and challenge scores; hooked up Stage 5 battle and mission trackers. |
    | **Fleeting Melodies (Rhythm)** | Matched songs with tasks; fixed high scores, completion flags, and reconnect recovery; rewards validated against target score thresholds. |
    | **PVE Autochess (Dojo)** | Overhauled card pools, exp, synthesis, enemy teams, skills, props, shields, summons, ties, coins, retries, replays, and persistence. |
    | **Train Heist** | Fixed duplicate movie progress rewards, fixed dummy scores, and score collisions; added skill prerequisites, tasks, and dialogue recovery. |
    | **Food & Another World** | Fixed mismatches between logical stages and asset IDs; resolved first-clear food delivery omissions; added pinballs, companions, and cooking tasks. |
    | **Tactical Study Records** | Added 18 tutorial stages and 6 sandbox stages with prerequisites, hero locks, and tasks; fixed score caching and first-clear refresh. |
    | **Citong Alley (Quanzhou)** | Added quest state machine, map positions, feature unlocks, sea battles, character duels, photos, milestone levels, and rewards. |
    | **Dream Catcher** | Fixed node and plot asset IDs, puzzle prerequisites, and first-clear logic; added 36 node tasks and 9 chapter archive rewards. |
    | **Summer Board Game** | Added 13 map grids, movement, dice, terrain events, NPCs, shops, 12 item types, QTEs, nested minigames, tasks, and clear history. |
    | **Verthandi Resident Event** | Added schedule, commissions, acceleration, story, training, boss, barbecue, 20 puzzle stages, garland exchange, and tasks. |
    | **Kadas Holiday Race** | Fixed course routing, modding slots, setups, and challenge scores; clearly distinguished current limited rewards from resident rewards. |

Internal checks passed; full gameplay testing was not completed.

## v5.0.2 Detailed Changelog (Included in v5.0.3)

1. **Save Slot Management Module**: Real-time selection, creation, and deletion of independent save slots via **Web Panel, Launch Arguments, and In-Game Server Selection**.
   - Consolidated newbie and Lv.70 generation routines; supports fully customized save creation.
   - One database per account, establishing clean character, inventory, quest, and gameplay states.
   - Adjustable starting level from **Lv.1 to Lv.100**, matching cumulative exp and stamina limits to client tables.
   - Custom or random UID support (numeric, up to 12 digits).
   - Save names support UTF-8 characters including Chinese and spaces, up to 32 characters.
   - Independent toggling for the opening 501 storyline and onboarding tutorials.
   - Supports pre-clearing Prologue through Chapter 5 with first-clear rewards granted directly.
2. **Three Preset Saves & Support Mail**:
   - *Full Exploration*: Lv.1, keeps 501 story and feature guides, no pre-cleared stages.
   - *Skip Prologue*: Lv.1, skips 501, pre-clears Prologue, keeps feature guides.
   - *Quick Start*: Lv.70, pre-clears Chapters 1~5, skips guides, newbie tasks ready to claim.
   - Bundles **18 support letters** with stamina props, anniversary characters, signature functors, cosmetics, currency, and materials.
3. **In-Game Server Selection Converted to Save Slot Manager**:
   - Create, switch, and delete save slots directly from the server selection screen.
   - Switch saves without restarting the client; automated backups are preserved before slot deletion.
4. **Web Management Console Upgrades**:
   - Independent save management tab with global save switcher in the top navigation bar.
   - Two-way binding between preset configurations and individual form controls.
5. **Per-Save AI Profiles & Proactive Greetings**:
   - Each save maintains its own LLM API keys and model configurations.
   - Automatic morning greetings upon the first login of each day, dynamically merging solar terms, birthdays, and relationship context.
   - Included an upgrade tool for legacy saves.
6. **Storyline, Gacha, and Battlepass Fixes**:
   - Fixed trial character battle payloads in Chapter 23, Chapter 19 scanning clues, and stage star chests.
   - Handled 26 cosmetic/scene gacha pools across builds 311 and 321 with pity carryover.
   - Weekly battlepass refreshes every Monday at 05:00 with enhanced exp supply mail.

## v5.0.2 Source & Local Build Update: 2026-10-26

Integrated independent save generation, in-game save switching, UTF-8 launch arguments, resident activities and shop restorations, first-clear rewards and battle timer fixes, birthday mail, AI daily greetings, and chat history recovery. Portable packages allow choosing CMD or desktop launchers; Linux uses the core package. See [Save and AI Guide](docs/saves-and-ai.md).

Internal script checks passed and some features were tested; the remaining features did not undergo full gameplay testing.

## v5.0.2 Addendum: 2026-10-28

Added multi-channel manifest management, active download queues, and unified cache storage. Fixed Build 229 login loading hangs and preserved cross-version battlepass progress. See [Resource Download Guide](docs/resources.md).

Internal script checks passed; full gameplay testing was not completed.

## v5.0.1 — 2026-10-19

### Fixes and Improvements

- Fixed persistence, restoration, and synchronization for permanent skins and scenes and for some formation states.
- Fixed transaction boundaries, required responses, and duplicate-claim protection for mail claims, some tasks, and progression flows; improved synchronization after consuming sigil and functor instances.
- Fixed initial mod unlocks when task conditions were already met, claim protection for tiered free stamina, and sigil inventory reads in the administration panel.
- Added standard domain forwarding, UDP/TCP, large responses, failure responses, configurable upstreams, and LAN outbound binding to DNS.
- Preserved battle server clock precision and added entry-stage logging to help diagnose actual entry latency.
- CDN now uses public DNS resolution and TLS verification; complete files must pass length and MD5 checks before cache publication, while partial Range responses and interrupted downloads cannot be published as complete files.
- Unified resource contracts and per-file manifests across both packaging entry points; added required protocols, character encoding configurations, mail templates, and iOS 229/321 metadata, and reduced low-value version polling output.

### Verification and Scope

Packages passed resource-completeness checks, ZIP CRC, manifest and per-file hash checks, TLS checks with the bundled Python runtime, platform and version response checks, protocol codec checks, mail template loading, and polling checks. Full acceptance of the installer and the new GUI and game still required user testing; script checks did not establish that all gameplay passed.

Users were advised to back up databases before upgrading. Release certificates were isolated from the development environment, and mobile clients had to deploy certificates according to the new host instructions. Full game resources and external caches were not included in server packages; the historical iOS 311 manifest was missing, so a version option did not establish that its resources were archived. Skins and other resources could be downloaded on first use, and interrupting a download could leave an incomplete cache.
