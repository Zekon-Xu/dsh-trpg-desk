# 跑团台 v2.3.2 (`@local/dsh-trpg-desk`)

面向 DeepSeek Harness（桌面端与移动端 WebView）的深度角色扮演与全景跑团引擎插件：支持**密码保护 `🔒 导演模式`（默认 PIN `trpg2026`）vs 严格视角隔离 `🎭 游玩模式`**、**双层真伪感知账本（`trueSheet` vs `perceivedBy`）**、**活态世界 87 位 NPC 支线与易物看板（`🧑‍🤝‍🧑 NPC 看板`）**、**主角卡内置主动技能验真（`🔍 技能验真 / 测谎查物`）**、**56 枚开局核心词条 + 局中三选一词条觉醒抽卡（`✨ 局中觉醒`）**、**联机接管 AI 同伴 + 保守 AI 托管 + 重连离线摘要弹窗**、**仅单人 SOLO 自动云端同步隔离**，以及**一键 GitHub Releases 在线更新（`🔄 更新`，自动校验 SHA-256 并调用 DSH 原生 CLI 覆盖升级）**。

## v2.3.0 核心能力

- **🔒 导演模式 vs 🎭 游玩模式严格视角隔离**：
  - 默认处于严格游玩模式：仅显示本人个人商店、仅显示本人词条、对其他角色严格屏蔽预剧透阵营/忠诚度标签（无「可靠队友」剧透），未打听或未通过信赖解锁的他人数据仅展示对话感知层（`perceivedBy`）或 `??`；底牌档案统一命名为「底牌档案」。
  - 顶栏点击 `🔒 导演模式` 并输入 PIN 码（默认 `trpg2026`，可在导演模式修改）即可切换查看完整真实面板、全员个人商店与底牌真相。
- **🧑‍🤝‍🧑 活态世界 NPC 与非主线支线看板**：
  - 全部 28 套剧本预置 87 位特色 NPC（#1《云津问剑录》含周伯、白汀、梁老师、秦朗、二食堂林姨、后街奇物老板 6 位招牌 NPC），支持一键闲聊、打听情报、点到为止切磋、以物易物与接取/完成支线任务，绝不强推主线！
- **🔍 主角卡内置技能验真 & ✨ 局中三选一词条觉醒抽卡**：
  - 技能验真 / 测谎查物面板移至「我的角色卡」，可直接用主角技能查验任意队友的感知属性、随身物品与真实立场。
  - 区分 56 枚开局核心词条与 4,010+ 总词条库，并支持局中里程碑触发「✨ 三选一词条觉醒抽卡」（含免费重抽 1 次）。
- **🤝 联机接管 AI 同伴、保守 AI 托管与 SOLO-only 云同步**：
  - 联机房支持身份切换（我是 GM / 接管任意 AI 同伴）、离房自动开启保守型 AI 托管、重连自动弹出离线摘要窗口；云端自动同步握手严格限定单人 SOLO 模式，多人联机房间独立本地缓存、互不覆盖。
- **🔄 一键 GitHub Releases 在线更新（`updater.js`）**：
  - 顶栏 `🔄 更新` 自动检测最新 Release，校验 `SHA256SUMS.txt` 后备份 `profiles/<profile>/package.json` 并调用 DSH 原生 `dsh plugin --profile <profile> remove/add` 覆盖升级（绝不触碰 `~/.dsh/trpg-data` 存档）。

## 本机 HTTP 接口

- `GET /dsh-trpg/campaigns`、`GET /dsh-trpg/state`（支持视角隔离与导演模式鉴权）、`GET /dsh-trpg/presets`
- `POST /dsh-trpg/director-auth`（`unlock` / `lock` / `change-pin`）
- `GET & POST /dsh-trpg/npcs`、`POST /dsh-trpg/perceived`、`GET & POST /dsh-trpg/map`
- `GET & POST /dsh-trpg/traits`（支持 `?opening=1`、`draw-midgame`、`reroll-draft`、`claim-draft`）
- `GET /dsh-trpg/update/check`、`POST /dsh-trpg/update/apply`
- `GET /dsh-trpg/vault`、`POST /dsh-trpg/vault/upload`、`POST /dsh-trpg/vault/download`、`POST /dsh-trpg/vault/delete`（游戏级多槽位云端存档库与平行时空分支）
- `POST /dsh-trpg/campaigns/from-preset`、`POST /dsh-trpg/campaigns/rename`、`POST /dsh-trpg/campaigns/delete`、`POST /dsh-trpg/scene-manage`
- `POST /dsh-trpg/choose`、`POST /dsh-trpg/roll-manual`、`GET & POST /dsh-trpg/director`
- `POST /dsh-trpg/shop`、`POST /dsh-trpg/cards`、`POST /dsh-trpg/skills`、`POST /dsh-trpg/verify-sheet`、`GET & POST /dsh-trpg/social`
- `GET & POST /dsh-trpg/model-config`、`GET /dsh-trpg/config/export`、`POST /dsh-trpg/config/import`（统一 `dsh-trpg-config-v1` 一键上传导入/导出配置）、`GET /dsh-trpg/font/maple` 与 `/dsh-trpg/mp/*`（含 `resync` / `autopilot` / `away-digest`）

## 兼容性

声明 `engines.dsh: ">=0.3.0-rc.2 <0.5.0"`，兼容 DeepSeek Harness `0.3.0-rc.2+` 与 `0.4.0-rc.1+`。
