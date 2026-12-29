# 跑团台 v2.2.0 (`@local/dsh-trpg-desk`)

面向 DeepSeek Harness（桌面端与移动端 WebView）的全景跑团引擎插件：跨会话持久存档、**28 套内置标准剧本一键开玩（#1 默认主推精修完整多结局版《云津问剑录》+ 20 套跨题材世界 + #22–#28 七大豪华桌游专场）**、**纯文字大世界地图（`🗺 世界地图`）与自由探索/回家休整**、**好感/信赖/霸气/分红副本邀约组队判定（`生死相依` 免检定秒答）**、**多视角平行旁白（`📡 平行视角旁白 · 此时另一边……`）**、**12 大热插拔桌游模块**、**4,010+ 特殊初始词条引擎**、**13px 星空毛玻璃高密度 UI（`🎨 外观`）**、**分角色条件刷新个人商店**、**信赖度分层面板与主动技能验真（`🔍`）**、**真实 `cordis.patch.yml` 多模型联动与关闭深度思考极速模式**，以及**动态前后端组合与离线分离无缝续接**。

## v2.2.0 核心能力

- **📚 28 套标准剧本库（#1 默认主推《云津问剑录》+ 20 套跨题材世界 + #22–#28 七大豪华桌游专场）**：
  - 剧本库首位默认主推精修完整多结局版**《云津问剑录》**，并支持对既有《云津问剑录》实时存档进行**零损热升级**（保留全部原修订号、当前场景与历史记录，自动注入 14 地点大地图与全套 v2.2 系统）。
  - 包含狼人杀古堡、血染钟楼、阿瓦隆、三国杀、德州梭哈×UNO、大富翁×卡坦岛、杀戮尖塔×D&D 七大桌游专场，且全部 12 个桌游模块均支持开局与盘中自由热开关。
- **🗺 纯文字大世界地图、副本邀约组队与多视角平行旁白**：
  - 每个世界自动生成 12–16 个互联文字地点（居住地 / 日常场所 / 枢纽坊市 / 星级副本禁区 / 隐藏秘境），支持一键前往、回家休整、动态拓图。
  - 进入高危副本前可对任意同伴发起**好感 / 信赖 / 霸气 / 分红邀约判定**；携带「生死相依」词条的伙伴免检定无条件同行。
  - 未受邀或留守的同伴在世界地图各处自主活动，每拍通过**「📡 平行视角旁白 · 此时另一边……」**独立呈现其动向，同时保持主视角聚焦主角小队。
- **🎨 13px 星空毛玻璃高密度 UI（`🎨 外观`） & ⚙ 真实 `cordis.patch.yml` 模型极速关思考**。
- **🏪 分角色专属个人商店 & 冷却/天数/得卡共鸣刷新 & 🔍 信赖度分层面板/主动验真 & 4,010+ 初始词条**。
- **🗑 一键删除跑团 / ⏪ 撤回本幕场景 & 🔄 动态离线云端无缝续接**。

## 本机 HTTP 接口

- `GET /dsh-trpg/campaigns`、`GET /dsh-trpg/state`、`GET /dsh-trpg/presets`（28 套剧本摘要 + `defaultPresetId`）
- `GET & POST /dsh-trpg/map`（`x-dsh-trpg-action: map-action`：`travel` / `rest-home` / `invite-dungeon` / `enter-dungeon` / `return-base` / `register-location`）
- `POST /dsh-trpg/campaigns/from-preset`、`POST /dsh-trpg/campaigns/delete`、`POST /dsh-trpg/scene-manage`
- `POST /dsh-trpg/campaigns/wizard`、`POST /dsh-trpg/campaigns/create`、`POST /dsh-trpg/campaigns/activate`
- `POST /dsh-trpg/choose`、`POST /dsh-trpg/roll-manual`、`GET & POST /dsh-trpg/director`
- `POST /dsh-trpg/shop`、`POST /dsh-trpg/cards`、`POST /dsh-trpg/skills`
- `POST /dsh-trpg/verify-sheet`、`GET & POST /dsh-trpg/traits`、`GET & POST /dsh-trpg/social`
- `GET & POST /dsh-trpg/model-config`、`GET /dsh-trpg/font/maple` 与 `/dsh-trpg/mp/*`（含 `/dsh-trpg/mp/resync`）

## 兼容性

声明 `engines.dsh: ">=0.3.0-rc.2 <0.5.0"`，兼容 DeepSeek Harness `0.3.0-rc.2+` 与 `0.4.0-rc.1+`。
