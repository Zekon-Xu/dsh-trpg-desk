# 跑团台 v2.0.0 (`@local/dsh-trpg-desk`)

面向 DeepSeek Harness（桌面端与移动端 WebView）的全景跑团引擎插件：跨会话持久存档、**20 套跨题材内置标准剧本一键开玩**、**`＋` AI 自适应世界观锻造（`forge_world`）**、总览现场手动可视化掷骰、战争迷雾同伴底牌与群像感情线、商城与 54 张扑克/三系卡牌、动态技能树、6 大多结局图鉴、全景导演调控台、原生模型选择与关闭深度思考极速模式，以及多人联机协同。

## v2.0.0 核心能力

- **📚 20 套标准剧本库 + `＋` AI 自适应创世 + 四步创团向导**：
  - 内置 20 套独立调校的跨题材剧本（无限流、诡异复苏、末世生存、修仙种田、田园养老、都市恋爱、赛博朋克、克苏鲁悬疑、暴风雪山庄、玄幻剑道、星际歌剧、西幻冒险、武侠江湖、校园奇幻、朝堂权谋、蒸汽朋克、幻兽御兽、阵营大逃杀、历史奇案、穿书逆袭），每套剧本均配备独立的世界专属属性栏、动态资源条、特色货币商城、12+ 专属技能树、同伴迷雾底牌与立即可玩的第一幕剧场。
  - 点击「＋ 自定义新剧本（AI 自适应创造）」输入任意脑洞，AI 主持人通过 `trpg_update action="forge_world"` 动态锻造专属属性、商城、技能树与 6 大结局骨架。
- **🎲 总览现场可视化手动掷骰（拒绝暗箱掷骰）**：
  - 默认采用 `manual` 手动检定模式：AI 发起 `pendingRoll` 后停在悬念一刻，玩家在「总览」亲手点击【🎲 亲手掷骰！】观看骰面滚动动画与完整加值公式拆解（`骰面 + 技能加成 + 装备/身份 + 同伴援护 + 能力手牌 vs DC`），支持消耗命运点重投并一键唤醒 GM 揭晓后果。
- **🎭 正式跑团剧场分镜、群像自主行动与战争迷雾档案**：
  - 场景正文采用 `【GM 场面】` 与 `【角色名 · 动作/神态】「台词」` 剧场分镜高亮，配合 `partyBeats` 在场同伴微行动卡告别主角独角戏。
  - **战争迷雾（`maskStateForPlayer`）**：所有角色未揭晓的 `hiddenSecrets.truth` 与隐藏阵营在网络返回层自动脱敏遮罩，唯有玩家试探/调查触发 `trpg_update action="reveal"` 后才正式解锁底牌。
  - **世界观生死与复活法则（`resurrectionLaw`）**：按世界观动态执行「现实硬核无复活（`dead` 永久不可复活，仅 `mia_exited` 失踪暂离可召回）」「超凡灵异复苏」「无限流主神中枢兑换复活」或「轻松日常免死保护」。
- **🏪 世界特色商城、54 张宿命扑克与三系跑团卡组**：
  - 四大商城货架（补给消耗品 / 武器装备 / 技能秘籍 / 随机盲盒卡包）、结构化穿戴背包、标准 54 张扑克牌型解算、身份卡/能力卡/奇物卡抽打，以及命运硬币、签筒解签与危机轮盘。
- **🌟 动态技能树与 🎛 全景导演调控台（含 6 大结局图鉴）**：
  - 新角色默认拥有 4 点自由技能点，点亮 `Lv.0 ~ Lv.5` 技能立即提升对应检定修正并解锁里程碑特性。
  - 导演调控台提供 5 套风格预设、8 大突发事件权重滑块、无限流跳关/慢炖节奏切换、终局大 Boss 倒计时，以及支持保留已集齐结局开启新周目的 **6 大结局终局图鉴**。
- **⚙ 原生模型选择与关闭深度思考（极速模式）**：
  - 顶部栏在「回到对话」正左侧内置「⚙ 模型配置」按钮，读取 DSH 原生模型供应商与模型列表，默认**关闭深度思考（`thinkingMode: "off"`）**，每次唤醒 AI GM 前自动同步生效。
- **既有存档无损兼容与多人联机协同**：
  - 默认存档目录 `~/.dsh/trpg-data`，既有 `campaign.json` 首次启动无损纳管，原有修订号与字段 100% 保留。
  - 支持连接多人联机服务器（`/dsh-trpg/mp/*`），支持房主本机 DSH 代主持或服务端内置引擎主持。

## 本机 HTTP 接口

- `GET /dsh-trpg/campaigns`、`GET /dsh-trpg/state`（战争迷雾脱敏投影）、`GET /dsh-trpg/presets`（20 套剧本摘要）
- `POST /dsh-trpg/campaigns/from-preset`（`x-dsh-trpg-action: launch-preset | forge-campaign`）
- `POST /dsh-trpg/campaigns/wizard`（`x-dsh-trpg-action: wizard-campaign`）、`POST /dsh-trpg/campaigns/create`、`POST /dsh-trpg/campaigns/activate`
- `POST /dsh-trpg/choose`（`x-dsh-trpg-action: choose`）、`POST /dsh-trpg/roll-manual`（`x-dsh-trpg-action: manual-roll`）
- `GET & POST /dsh-trpg/director`（`x-dsh-trpg-action: update-director`）
- `POST /dsh-trpg/shop`（`x-dsh-trpg-action: shop-action`）、`POST /dsh-trpg/cards`（`x-dsh-trpg-action: card-action`）、`POST /dsh-trpg/skills`（`x-dsh-trpg-action: skill-action`）
- `GET & POST /dsh-trpg/model-config`（`x-dsh-trpg-action: save-model-config`）
- `GET /dsh-trpg/font/maple`（Maple Mono CN SemiBold WOFF2 分片，SIL OFL 1.1）与 `/dsh-trpg/mp/*`

## 兼容性

声明 `engines.dsh: ">=0.3.0-rc.2 <0.5.0"`，兼容 DeepSeek Harness `0.3.0-rc.2+` 与 `0.4.0-rc.1+`（含桌面端与 Android WebView 移植环境）。
