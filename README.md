# DSH TRPG Desk (`v2.2.0`) — 跨端 AI 跑团巨型游戏引擎套件

一套开源、跨平台、软件级完整度的 **AI 持久化跑团巨型引擎（TRPG Mega-Engine）**。同时提供 **DeepSeek Harness 桌面巨型插件**、**免 DSH 独立桌面客户端（`TRPGDesk.exe`）**、**独立正式签名 Android 应用（`.apk`）** 以及 **零依赖自主 AI GM 服务端后端与 Web 全功能跑团控制台**。

内置 **28 套带时长标签与 14 节点文字大地图的标准可玩剧本（#1 默认主推超豪华轻小说恋爱悬疑旗舰《开局超豪华 S 级天赋，但怎么我剑谱是空白的？》+ 20 套跨题材世界 + #22–#28 七大豪华桌游专场）** + **`＋` 零打字点选式 AI 自适应世界观动态锻造**、**🗺 非线性双模文字世界大地图 + 🤝 副本邀约判定 + 📡 多视角平行旁白**、**12 大热插拔经典桌游规则模块（局中随时开关零干扰）**、**4,010 个角色初始特殊词条引擎**、**四大动态时长赛制与 `🏆` 2～3h 速通完赛积分排行榜 / `♾` 无限章节模式**、**默认「关闭深度思考」极速响应模型选择器（自动同步 `cordis.patch.yml`）**、**`🎨` 13px 高密度星空毛玻璃外观定制台**、**总览现场可视化检定台（零强迫检定 · 支持骰子与扑克比手牌）**、**一键重命名 / 删除跑团存档 & 撤回回退本幕场景 / 删除单条记录**、**信赖度渐进面板 + 伪装假面板与 `🔍 技能验真`**、**每人独立专属货架与受控刷新商城**、**动态云地离线无缝续接**、**6 大结局收敛图鉴（支持保留图鉴二周目重开）** 以及 **全景导演配置控制台**。

---

## 三端四形态产品矩阵

| 终端层级 | 产品形态 | 版本 / 产物 | 核心定位与适用场景 |
| --- | --- | --- | --- |
| **电脑端 ①** | **DeepSeek Harness 巨型插件**<br>`@local/dsh-trpg-desk` + `@local/starfield-hud` | `v2.2.0` + `v1.1.1`<br>`dist/*.tgz` | 深度集成于 Windows / macOS / Linux 版 DSH（兼容 `0.3.x` 与 `0.4.x`），直接复用 DSH 原生账号与供应商配置；顶栏「回到对话」正左侧内置 **`⚙ 模型配置（默认 ⚡关思考）`**。 |
| **电脑端 ②** | **独立桌面端应用**<br>`TRPG Desk Desktop` (`apps/desktop/`) | `v2.2.0`<br>`TRPGDesk.exe` / `.zip` | **100% 免安装 DSH 即开即玩**。原生无黑框桌面窗口，存档与 DSH 完全隔离；顶栏一键热切换 **「💻 本机独立引擎模式」** 与 **「🌐 直连远端巨型服务端模式」**。 |
| **手机端** | **独立正式 Android 应用**<br>`io.github.zekonxu.trpgdesk` (`apps/android/`) | `v2.2.0`<br>`dsh-trpg-desk-v2.2.0.apk` | **移动端唯一推荐正式载体**（摒弃封闭沙盒受限的第三方手机移植版 DSH）。v2/v3 正式签名，内置零跨域（CORS-Free）原生流式代理，支持**直连家里/公网跳板服务端引擎**或**手机本机直连 DeepSeek API 离线游玩**。 |
| **服务端** | **自主巨型引擎后端 + Web 控制台**<br>`dsh-trpg-server` (`server/`) | `v2.2.0`<br>零第三方 npm 依赖 | 纯 Node.js 20+ 标准库实现。既是**内置自主流式 Tool-Calling AI GM 的云端跑团主机**（`gm-runner.js` + 28 套剧本），又是支持局域网、回家隧道与公网跳板接入的**多人实时联机中心与免安装网页跑团台**。 |

---

## 一句话让 DeepSeek 自动安装（PC / Mac / Linux DSH 插件版）

在任何装有 **DeepSeek Harness 桌面端（或 Linux CLI 端）** 的电脑上，把下面这句话复制发给 **DeepSeek**，它会按仓库内的 [`INSTALL_FOR_AI.md`](./INSTALL_FOR_AI.md) 自动探测环境、避开所有 Profile 陷阱并完成 v2.2.0 双插件安装与自检：

```text
请帮我把 https://github.com/Zekon-Xu/dsh-trpg-desk.git 克隆到本地目录，完整阅读仓库里的 INSTALL_FOR_AI.md，自动识别我这台机器的 DeepSeek Harness 环境与 Profile，打包并安装跑团台（@local/dsh-trpg-desk v2.2.0）和星空 HUD（@local/starfield-hud v1.1.1）两个插件，完成后按清单自检并告诉我还需做什么。
```

> - **手机端用户**：无需折腾任何手机移植版 DSH，直接前往 [GitHub Releases](https://github.com/Zekon-Xu/dsh-trpg-desk/releases) 下载安装 **`dsh-trpg-desk-v2.2.0.apk`** 即可！
> - **免 DSH 电脑用户**：直接下载解压 **`dsh-trpg-desk-desktop-win-x64-v2.2.0.zip`**，双击 **`TRPGDesk.exe`** 即可运行！

---

## v2.2 巨型引擎核心特性

### 1. ⚡ 顶栏模型配置、原生 `cordis.patch.yml` 同步与默认「关闭深度思考」极速响应
- 在 DSH 插件顶栏（紧挨 **`「回到对话」` 按钮正左侧**）、独立桌面版 `TRPGDesk.exe`、Android APK 与 Web 控制台中，均配备醒目的 **`⚙ 模型配置`** 按钮。
- **零重复配置 · 原生同步 DSH `cordis.patch.yml`**：
  - DSH 插件、本机独立桌面端 `TRPGDesk.exe` 与部署在装有 DSH 主机上的服务端均能**自动解析 `~/.dsh/profiles/*/cordis.patch.yml`** 中的 `llm-pi-ai` 供应商列表、`agent-default-model` 默认模型、上下文窗口（`contextWindow` / `maxTokens`）与思考档位（`reasoningEfforts: off / low / high / max`），并自动屏蔽 `models: []` 的空置内置供应商。
  - 在没有本地 `.dsh` 目录的服务器或手机 APK 上，弹窗还支持 **「📋 一键粘贴 `cordis.patch.yml` 导入模型清单」** 与 **「🔄 从网关实时拉取 `/v1/models` 列表」**，全面适配 **`DeepSeek-V4.1-Flash-1214`**、**`DeepSeek-V4.1-Flash`**、**`Kimi-K2.7-Code`**、**`Qwen3.8-27b`**、**`GLM-5.3-Flash`** 等主流模型。
- **默认开启 `关闭深度思考（thinkingMode: "off" / reasoningEffort: "off"）`**：每次玩家点选行动、确认掷骰、开场创团或联机派发前自动应用无思考极速模式（对 `thinkingFormat: "deepseek"` 自动下发 `thinking: { type: "disabled" }`），彻底告别点选后干等半分钟思考的卡顿，实现**点选秒出下一拍剧情与选项**。
- 独立桌面版、Android APK 与服务端还内置 **DeepSeek 官方开放平台一键取 Key 入口** 与 **实时账号余额查询**（API Key 全程仅在内存解析引用并掩码脱敏展示）。
- **🎨 顶栏外观定制与 13px 高密度星空毛玻璃默认视觉**：
  - 默认采用契合 DSH 原生侧栏比例的 **`13px` 紧凑高密度布局** + **原生清晰无衬线字体（`system-sans`）** + **`68%` 半透明毛玻璃卡片（`starfield-glass`）**，让 Starfield HUD 的深空极光与底部流动光轨自然透出面板。
  - 点击顶栏 **`🎨 外观`** 按钮，可实时无级调节 **`11px ~ 20px` 字号**、切换 **4 套字体**（原生无衬线 / Maple Mono CN 等宽体 / 古典宋刻衬线 / 科幻终端等宽）、**3 档排版密度** 与 **5 套背景主题 + 卡片通透度滑块（`30% ~ 98%`）**。

### 2. 📚 28 套内置标准剧本画廊（#1 默认旗舰《开局超豪华 S 级天赋，但怎么我剑谱是空白的？》+ #22–#28 七大豪华桌游专场）+ `＋` AI 自适应锻造
拒绝所有世界共用一套死板数值！每套剧本拥有专属动态世界观框架 **`worldFramework`**（独立属性维度、专属生命/资源条、专属货币与四大货架商品、专属技能树分支、专属卡牌池与 **12–16 节点纯文字世界大地图**）：

- **#1 默认主推超豪华轻小说旗舰 —— 【轻小说青春日常 × 轻悬疑 × 高浓度立体恋爱群像】《开局超豪华 S 级天赋，但怎么我剑谱是空白的？》**（原《云津问剑录》超豪华六卷扩写完整版，保留 `id: "yunjin-wenjian"` 支持旧档无损热升级！）：
  - **爆笑又心动的开局设定**：主角 **沈行舟** 觉醒震惊全国的 **S 级天赋【太初剑仙·无字剑谱】**（当场烧爆灵鉴仪）特招入读云津大学，每逢意念召唤便浮现一卷金光璀璨、剑意逼人的实体剑谱；旁人看不清书页内文、全都以为里面藏着绝世神功，唯有主角自己打死不敢说出口——**翻开金光剑谱里头竟然一页字都没有！** 只能一边强装深藏不露的剑仙大佬、偷偷把刚看到的招式临摹上空白页，一边在校园轻悬疑与日常糖分里与三位反差萌立体女主共同成长：
    - **温见夏**（烈阳直球护短大师姐 × 方向感为零的路痴 × 被认真夸一句就耳根通红结巴的反差甜妹，疯狂脑补学弟是在藏拙考验自己）；
    - **苏青梧**（金丝眼镜冷艳精算学霸 × 暗中怕鬼嘴硬 × 私下用奖学金垫付社团水电费，从战斗习惯的细微破绽最早嗅出主角 S 级大佬好像有点“水分”却默默帮着圆场）；
    - **赵可茵**（冷面银针毒舌小恶魔学妹 × 借口收奶茶当义诊利息实则找机会独处散步，身为经脉医道天才在随手号脉时敏锐察觉你每次召唤金光剑谱都会心虚心跳飙升，怀疑你憋着天大秘密并把你当成“秘密共犯”）。
  - **六卷超豪华主线蓝图（有始有终）**：从「Vol.1 失物仓库与会叹气的剑」→「Vol.2 灵鉴塔 S 级实战复测（捂马甲反杀）」→「Vol.3 旧钟楼午夜茶会」→「Vol.4 云津医院雨夜与十二岁之约」→「Vol.5 青岚杯校际大比与炽烈一剑」→「Vol.6 空白剑谱最后一页的真正觉醒」，自然收敛至 **6 大结局 + 校园恋爱后日谈**；自带专属《藏锋问剑》属性面板、14 节点云津校园迷雾大地图、`社团经费` 后街补给铺与专属技能树！
- **#2 ~ #21 跨题材标准可玩剧本 + #22 ~ #28 七大豪华桌游旗舰专场**（一键开局，支持自填主角与直接开启联机房）：
  2. **【无限流】终焉轮回站**（主神空间大跨度跳关 · 轮回点商城 · 空间兑换复活）
  3. **【诡异复苏】红月守夜司**（规则怪谈收容 · 理智 SAN/镇压度 · 诡秘代价复活）
  4. **【末世生存】凛冬零号列车**（极寒废土据点求生 · 体温/饱食/抗感染 · 写实真死无复活）
  5. **【修仙种田】青云灵谷：一亩长生田**（灵植炼丹御兽 · 寿元/灵气/道心 · 仙家坊市）
  6. **【田园养老】海风慢邮局：退休勇者的海岛余生**（治愈海岛日常 · 精力/惬意值/人情 · 剧情免死保护）
  7. **【都市恋爱】星光合租屋的四重奏**（1 主角 + 3 性格鲜明女主日常追梦与感情拉扯 · 纯合作 + 免死保护）
  8. **【赛博朋克】霓虹义体街：夜城边缘人**（耐久/算力 RAM/人性值 · 黑市义体诊所）
  9. **【克苏鲁悬疑】雾港旧报馆 1928**（体魄/理智 SAN/清醒定力 · 旧书古董暗铺）
  10. **【暴风雪山庄】孤岛钟楼的第七位客人**（多嫌疑人迷雾推凶与拉拢自保 · 迷雾甄别生态）
  11. **【玄幻问道】天渊剑冢：百宗论剑**（真元/本命剑意/神魂 · 宗门藏宝阁）
  12. **【星际歌剧】群星远航号：深空遗迹**（护盾/跃迁能源/士气 · 星港军火舱）
  13. **【西幻冒险】灰烬王冠与龙骨酒馆**（HP/奥术法力/火把补给 · 公会铁匠铺）
  14. **【武侠江湖】夜雨江湖录：塞外客栈**（气血/丹田内力/江湖侠名 · 鬼市兵器谱）
  15. **【校园奇幻】放课后第七异常调查部**（活力/灵视共鸣/部员默契 · 神秘小卖部）
  16. **【朝堂权谋】朱雀长街：暗卫风云录**（安危/权势/圣眷 · 暗桩情报行）
  17. **【蒸汽朋克】发条雾都：以太飞艇团**（护甲/以太炉压/云海声望 · 皇家工坊）
  18. **【幻兽御兽】苍穹群岛：契约训练师**（体力/契约羁绊槽/共鸣力 · 饲育屋扭蛋铺）
  19. **【阵营大逃杀】灰烬方舟：十二人困兽局**（多阵营结盟背叛与对抗攻击 · `faction-pvp`）
  20. **【历史奇案】长安夜未央：盛唐探案录**（气血/神思清明/朝野官威 · 东西市胡商铺）
  21. **【穿书逆袭】破灭旗标拔除计划**（命格气血/逆命气运/剧情偏离度 · 商会奇珍阁）
  22. **【狼人杀跑团专场】血月古堡：十二夜放逐**（默认开启 `werewolfExile` 昼夜放逐与 12 大神职博弈 · 洞察/演技/镇定/威望 · 哥特古堡黑市 · 速通短局）
  23. **【血染钟楼专场】午夜钟楼：雾都染血夜**（默认开启 `bloodOnClocktower` + `werewolfExile` 醉酒中毒与亡灵遗票 · 速通短局）
  24. **【阿瓦隆专场】亚瑟王座：圣杯秘密出征**（默认开启 `avalonSecretRoles` + `catanResourceWar` 秘密组队与任务暗投 · 速通短局）
  25. **【三国杀专场】赤壁暗潮：主忠反内锦囊局**（默认开启 `sanguoshaCombat` + `catanResourceWar` 身份局与手牌锦囊决斗 · 黄金剧场）
  26. **【德州梭哈×UNO专场】霓虹赌船：深海千王之夜**（默认开启 `texasHoldemGambit` + `unoChainReaction` + `monopolyTrading` 心理梭哈派对互坑 · 速通短局）
  27. **【大富翁×卡坦岛专场】黄金航路：翡翠群岛大亨**（默认开启 `monopolyTrading` + `catanResourceWar` 产业收租与版图竞拍 · 无限章节）
  28. **【杀戮尖塔×D&D专场】无尽高塔：圣遗物构筑远征**（默认开启 `deckbuilderRoguelike` + `dndTactical` 战后三选一加卡构筑与战术先攻 · 无限章节）
- **`＋` 零打字点选优先 · AI 自适应创造新剧本（`action="forge_world"`）**：
  - 彻底告别繁琐填表！在 **`「＋ 自定义新剧本（AI 自适应创造）」`** 与创团向导中，每一步（世界核心脑洞、游玩时长赛制、开局身份天赋、小队与感情氛围）均提供 **5–6 枚精选推荐灵感标签 + `🎲 随机换一批灵感` + 底部自由输入框**——玩家只需随手点选心仪词条（无需手打一个字，也可混搭输入奇思妙想），AI GM 就会实时锻造该世界专属的属性槽、货币商城、定制技能树、纯文字大地图、同伴迷雾档案与 6 大结局蓝图！
- **⏱ 四大动态游玩时长赛制 + `🏆` 速通完赛积分排行榜（跑团中途与后台均可热切换！）**：
  - 全部 28 套内置剧本均标有醒目的 **`⏱ 游玩时长标签`**（支持按时长筛选与开局前自选赛制），且在跑团中途随时可在 **`🎛 导演配置台`** 或 **`🖥 服务端后台运维管理台`** 实时热切换：
    1. **`⚡ 2～3h 速通竞技短局 (short-sprint)`**：推进 2～3 个核心关卡节点即完赛结算，系统按 **剩余金币资产 + 生命健康与存活率 + 角色等级与已点亮技能 + 线索/装备/卡牌收集 + 节点/结局加成** 自动评定 `SSS ~ C` 等级并生成 **`🥇 第 1 名 / 🥈 第 2 名 / 🥉 第 3 名 完赛综合评分排行榜`**！
    2. **`🎬 3～5h 黄金单话剧场 (feature-4h)`**：五幕式多分支剧情有始有终地收敛至 6 大结局之一（如《云津问剑录》）。
    3. **`🏛 多日长线战役 (multi-day)`**：跨多日宏大篇章与阵营博弈、悬疑伏笔、感情线深度慢炖。
    4. **`♾ 无限章节模式 (endless-chapters)`**：无终局封顶！第 1 章 → 第 2 章 → 第 3 章……每过完一章自动发放通关货币与技能点奖励、刷新商城并无缝开启下一章，无限畅玩！

### 3. 🎲 总览现场可视化检定台（自然叙事零强迫 · 前/中/后因果时机 + 骰子 & 扑克比手牌对决）
- **自然叙事优先（零强迫检定 / 零强迫放逐）**：引擎系统指令明确禁止每回合强行塞入掷骰、对决、战斗或放逐投票——日常对话、情感铺垫与自由探索顺滑流动，仅在存在真实风险或对抗时才触发检定！
- 默认采用 **手动可视化触发模式（`triggerMode: "manual"`）**，并严格区分 **`pre_action`（行动/对话前先置检定）**、**`mid_exchange`（交锋对抗中即时检定）** 与 **`post_consequence`（行动/对话后结算检定）** 三段逻辑时机，彻底告别黑箱暗骰与因果错位。
- 支持 **四种可视化检定方式**：**标准骰制（`dice`）**、**🃏 扑克比手牌对决（`poker_duel`：玩家与对手/庄家各抽 3 或 5 张牌，按 `高牌 < 一对 < 两对 < 三条 < 顺子 < 同花 < 葫芦 < 炸弹 < 同花顺 < 王炸` 现场比大小，拥有赌徒词条或能力卡还可换牌！）**、**命运硬币（`coin_gambit`）** 与 **心理验真对抗（`verify_duel`）**。
- 现场显示**检定名、目标 DC、自动匹配的角色技能等级加值、装备与词条修正**，并可现场勾选 **「打出能力战术卡助推」** 或 **「请求高默契同伴援护加值」**；点击 **「🎲 亲手掷骰 / 🃏 亮牌对决！」** 播放翻滚落地动画与完整算式拆解，支持消耗 **命运重投点（Fate Reroll）** 逆天改命后一键极速唤醒 AI GM 揭晓后果！

### 4. 🎭 剧场分镜、信赖度渐进面板、伪装假面板 + `🔍 技能验真` 与动态分队/阵营撕裂
- **正式跑团剧场分镜与同伴动向（`partyBeats`）**：每一拍均以 `【GM 场面】` 与 `【角色名 · 神态/动作】「台词」` 演出，并在总览渲染 **「🎭 本拍同伴动向与发言」** 卡片——在场队友会主动侦查、斗嘴、护短或提出分歧方案，彻底告别“工具人队友”。
- **信赖度渐进解锁同伴面板（`trustGatedSheet`）**：拒绝开局上帝视角！玩家初始只能看到同伴的公开身份与定性状态（如“气息平稳”），具体属性数值、技能与背包物品默认处于 **`🔒 信赖度锁定`**，须随互动积累信赖度（`trust`）逐级解锁（默认 `Trust ≥ 25` 解锁属性与生命数值、`≥ 45` 解锁随身物品与常规技能、`≥ 65` 解锁完整声称面板，阈值可在导演台调节）。
- **伪装假面板、藏私隐瞒与高信赖背刺（`deception`）**：**队友可能会说谎！** 在悬疑推凶、权谋谍战或阵营对抗剧本中，即便信赖度达标解锁了面板（甚至极高信赖度下仍可能触发剧情反水），对方展示的属性或背包也可能是**精心伪造的假象**（如嘴上声称没有密室钥匙/毒药实则暗中藏私 `hiddenItems`，或伪装弱小数值隐藏真实刺客战力 `fakeAttributes`）。被识破前，`maskStateForPlayer` 在底层零破绽无缝替换假数据，绝不暴露任何可疑标记！
- **角色卡现场「🔍 技能验真 / 测谎查物 / 灵视读心」（`verifyCompanionSheet`）**：玩家可学习或使用具备验真能力的技能与卡牌（如**洞察侦查、微表情测谎、搜身验物、逻辑审讯、灵视读心术**、真言卡），直接在「同队」卡片点击 **`🔍 技能验真`** 查验对方的**随身道具 / 真实属性 / 身份立场**——检定成功若对方有假将当场触发 **`💥 识破伪装！`** 揭穿藏匿赃物或潜伏阵营并生成对质线索；若对方坦诚则打上 **`✅ 已验真`** 认证！（战争迷雾隐藏底牌 `hiddenSecrets` 同样由 `maskStateForPlayer` 物理隔离，仅在触发 `action="reveal"` 时解锁。）
- **✨ 4,010 个角色初始特殊词条引擎（`systems/traits-werewolf.js`）**：内置 **170 个精雕核心词条**（涵盖 **12 大狼人杀神职绑定词条**、**32 个自动注册/触发剧情事件的事件触发词条** 与 **`【生死相依】(life-and-death-bond)`** 等传奇羁绊词条）+ **3,840 个组合矩阵词条**（总计 **4,010 个唯一可玩词条**），开局支持随机抽选（带锁定/重摇）或自由搜索装配，并持续影响机械判定与结局走向！例如 **`【生死相依】`** 可令信赖度永久锁定 `100`、彻底跳过信赖度锁定与技能验真、免疫背刺与伪装并附带 `+2` 协作援护（点亮 **`💞 生死相依 · 免验真无保留`** 专属徽章）。
- **🧩 12 大热插拔经典桌游/跑团规则模块（`BOARD_GAME_MODULES` · 局中随时开/关/再开，零 UI 干扰）**：
  - 所有模块在创团前与跑团中途（导演配置台 / 服务端后台）均可一键热插拔切换；**未开启的模块在界面中完全零干扰**，例如放逐投票（`werewolfExile`）默认仅在 `#22` 狼人杀专场开启，合作剧本绝不强加放逐！
  - 完整 12 模块矩阵：**🐺 狼人杀·昼夜放逐与 12 神职博弈**（预言家/女巫/猎人/守卫/骑士/白痴/摄梦人/守墓人/丘比特/狼王/隐狼/混血儿）、**🕰 血染钟楼·醉酒中毒与亡灵遗票**、**🛡 阿瓦隆/抵抗组织·秘密出征与暗投成败**、**🔎 剧本杀·搜证行动点与公私聊还原**、**⚔ 三国杀·主忠反内与手牌锦囊决斗**、**👁 克苏鲁 CoC·理智 SAN 与疯狂症状**、**🐉 D&D 战术模式·先攻与短长休**、**🃏 构筑肉鸽（杀戮尖塔）·战后三选一加卡与遗物**、**🏦 大富翁/黑市拍卖·产业收租与竞拍**、**♠ 德州扑克/心理梭哈·加注诈唬全押**、**🌈 UNO/炸弹猫·反转跳过与惩罚叠加**、**🏰 卡坦岛/权游版图·区域控制与外交结盟**！
- **AI 动态分队与突发阵营撕裂（`squadTopology` & `action="squad_split"`）**：AI GM 拥有原生工具权限在机关塌方、迷雾冲散、异地潜入或利益决裂时调用 `squad_split`，将小队拆分为多组异地分头行动或触发当场分阵营站队对峙，总览与同队视图实时展示 `📍 分队/阵营编组`。
- **多线感情系统、小队生态与世界观复活法则**：
  - 同伴卡片记录好感度/心动值、信赖默契度、7 档感情阶段、检定援护加值与 **「她记住的瞬间」** 备忘录。
  - **小队生态（`partyEcology`）**：4 人温馨小队默认 **`pure-coop`（纯粹合作，零背刺）**；群像推凶/权谋/逃杀可切 **`fog-recruitment`（迷雾甄别拉拢）** 或 **`faction-pvp`（多阵营潜伏对抗）**。
  - **世界观生死与召回法则（`resurrectionLaw`）**：引擎级强制校验——**现实都市/硬核历史悬疑**下真死（`dead`）**永久不可复活**（但重伤暂离/失踪 `mia_exited` 可触发奇遇召回）；**诡秘/修仙/奇幻**允许通过秘宝/仪式代价复活；**无限流/赛博**支持中枢空间/意识备份兑换复活；**日常养老/恋爱**启用免死保护（`story-armor`）。

### 5. 🏪 角色专属独立商店、受控补货法则、54 张扑克 + 三大卡组与技能成长
- **千人千面的角色专属商店（`characterShops`）**：主角与每一位在队同伴（或联机每位玩家的认领角色）各自拥有按其身份、流派与技能倾向定制的**个人专属商店货架**（例如《云津问剑录》中沈行舟、温见夏、苏青梧、赵可茵各自拥有独立专属货架；任意内置或 AI 锻造世界均动态生成），涵盖 **补给消耗品 / 武器防具装备 / 技能秘籍书（使用直加技能点） / 随机盲盒卡包（即买即开包）**。
- **拒绝 1 秒无脑狂刷 · 多维受控补货机制（`shopRules`，导演台与运维后台可实时热调）**：
  - **回合冷却补货**：默认需推进至少 `4` 回合才解锁下一次常规补货（亦可开启硬核模式完全禁止金币强刷）；
  - **按游戏内天数周期自动轮换**（如每 `3` 游戏日自动上新）；
  - **🃏 得卡共鸣刷新**：每当抽到或获得身份卡 / 能力卡 / 奇物卡（含开盲盒卡包）时，自动解锁一次免费「得卡共鸣刷新」充能；
  - **🎫 刷新信物与里程碑条件触发**：使用「行商刷新令 / 黑市引路券」道具，或达成推进新幕、破译关键线索、Boss 转阶段、羁绊升温等条件时即时获得专属补货次数！
- **多元随机道具台**：除 D20 / 2D6 / D100 / D6 骰池外，内置完整 **54 张标准扑克牌桌**（抽牌、手牌花色组合判词、弃牌、洗牌）、**身份卡 / 能力卡 / 奇物道具卡** 三大跑团卡组，以及 **命运硬币 / 签筒解签 / 危机轮盘**。
- **技能树与等级成长**：新角色开局默认拥有 **4 点自由技能点**，可立即在多分支技能树（`Lv.0 ~ Lv.5`，含 Lv.3 / Lv.5 里程碑特性）中自由加点，直接提升检定成功率。

### 6. 🎛 全景导演配置台（10 类 120+ 内置事件 + AI 动态注册事件）、📜 6 大结局图鉴与 ⏪ 悔棋回退
- **6 大导演滑块区块 + 10 类 120+ 内置事件 + AI 动态自定义事件池（`action="register_event"`）+ 5 套一键预设**（均衡标准 / 无限流爽快闯关 / 高随机混沌乐子团 / 沉浸慢炖剧情团 / 硬核绝境）：实时调节**突发事件每 N 回合频率、保底与 10 大事件类型权重**（奇遇 / 伏击 / 反转 / 环境 / 游商 / 抉择 / 羁绊 / Boss 征兆 / **突发分队隔离** / **突发阵营撕裂**，支持 AI GM 在剧情中持续调用 `register_event` 发明并注入专属伏笔事件进入随机池，亦支持一键现场抽测）、**混乱度与掉落倍率**、**世界观铺开节奏（冰山渐进 / 无限流跳关 / 开放沙盒 / 细腻慢炖 / 箱庭悬疑 + 1~5 档推进速率）**、**信赖面板解锁阈值与感情修罗场张力**、**多阶段大 Boss 与终局降临倒计时**。
- **6 大结局动态收敛与二周目重开（`state.blueprint`）**：每套剧本内置 **真结局 / 王道结局 / 代价结局 / 颠覆结局 / 羁绊专属结局 / 坏结局** 六大收敛轨道，实时展示各路线收敛倾向百分比（带防剧透遮罩），并支持一键 **「保留已解锁结局图鉴 · 重开第 1 幕探索新路线」**！
- **✏️ 重命名 / 🗑 删除跑团存档 & ⏪ 单幕场景撤回 / 单条记录清理**：全平台（DSH 插件、独立桌面端、Android APK、Web 控制台）均支持**一键 `✏️ 重命名跑团`（改标题/卷名/副标题且不改存档 ID）**、**一键删除不需要的跑团存档/房间**、在「总览」一键 **「⏪ 撤回本幕场景（回退至上一拍状态）」**，以及在「战报 / 选择记录 / 线索簿」中**逐条删除冗余或误触记录**。

### 7. 🗺 非线性双模文字世界大地图（多位面穿梭 & 迷雾探索看板）、🤝 副本邀约与 📡 多视角旁白（`systems/world-map.js`）
- **非线性双模文字世界大地图（`mapTopology`：`multi-realm` vs `fog-open-world`）**：告别线性房间推进！每个剧本自带结构化纯文字大地图网络，自动按题材适配两种探索架构：
  - **模式 A · 多位面穿梭地图（`multi-realm`）**：适配无限流、星际歌剧、无尽高塔等，包含主神中枢空间与 3–4 个独立跨界副本位面，支持非线性的跨位面跃迁与位面解锁；
  - **模式 B · 非线性迷雾大世界（`fog-open-world`）**：适配《云津问剑录》、修仙种田、末世、赛博、西幻、都市恋爱等，包含 **14–18+ 互联节点**（居住地 `home` / 日常枢纽 `daily`/`hub` / 多星级副本禁区 `dungeon` / 隐藏秘境 `secret`）。初始仅开放周边 **4–5 处已解锁视野**，邻近节点以 **`🌫 迷雾传闻（rumored）`** 与 **`⬛ 未知深层迷雾（hidden）`** 笼罩，需通过实地探索、查证线索或购图驱散迷雾！
- **🗺 专属「已解锁地图看板 & 地点深度操作面板」**：顶栏配备位面切换器、**迷雾探索进度条（`已解锁 X / Y · Z%`）** 与区域筛选标签；点开任意已解锁地点卡即可进入专属操作台，执行 **前往此地 / 实地探索驱散迷雾 / 回家休整回血推进天数 / 地点专属互动（食堂请客加好感、图书馆查卷宗、黑市淘货、跨界传送）**，AI GM 亦可调用 `trpg_update(action="map_action")` 动态解锁或新增地点！
- **🤝 副本邀约组队判定（`inviteCompanionToDungeon`）**：深入危险副本前，可向任意同伴发出远征组队邀约，自主选择凭 **好感度（`affinity`）/ 信赖度（`trust`）/ 霸气威望（`aura`）/ 战利品分红（`reward`）** 发起说服检定（若同伴拥有 **`【生死相依】`** 或过命之交词条，无需检定直接 `autoAccepted` 随行！）。
- **📡 多视角平行旁白（`scene.offscreenNarratives`）**：主角与远征小队下副本或远行期间，留守宿舍、逛坊市或暗查线索的未同行同伴仍在世界各处自主活动！每拍剧情在深度聚焦主角与同行队友的**主视角（Primary POV）**之余，「总览」会同步渲染 **「📡 平行视角旁白 · 此时另一边……」** 卡片，让你实时见证世界另一端的同伴动向与暗线伏笔！

---

## 各端安装与使用指南

### 一、电脑端形态 ①：DeepSeek Harness 巨型插件版（Windows / macOS / Linux）

兼容 DeepSeek Harness **`0.3.x`（`>= 0.3.0-rc.2`）** 与 **`0.4.x`（`0.4.0-rc.1+`）**，玩家本地存档默认保存在 `~/.dsh/trpg-data/`（升级/重装绝不覆盖已有存档）：

```bash
# 1. 审计并构建 .tgz 安装包到 dist/
npm run pack:bundles
```

产物：
- `dist/local-dsh-trpg-desk-2.2.0.tgz`
- `dist/local-starfield-hud-1.1.1.tgz`

使用 DSH 桌面端自带 CLI 安装到 `desktop` profile（Windows PowerShell 5.1 示例）：

```powershell
$cli = "$env:LOCALAPPDATA\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd"

# 如曾装过旧版，先移除旧版再装 v2.2.0
& $cli plugin --profile desktop remove @local/dsh-trpg-desk
& $cli plugin --profile desktop remove @local/starfield-hud

& $cli plugin --profile desktop add ".\dist\local-dsh-trpg-desk-2.2.0.tgz"
& $cli plugin --profile desktop add ".\dist\local-starfield-hud-1.1.1.tgz"
```

> **必读：安装后请右键系统托盘图标「完全退出」DeepSeek Harness 再重新启动！**
> DSH 桌面端在启动时一次性采集前端注入清单（`collectIndexInjections`），仅按 `Ctrl+F5` 刷新不会挂载新装插件。重启后左侧栏会出现剑形图标 **「跑团台」**，顶栏「回到对话」左侧会出现 **`⚙ 模型配置（⚡关思考）`**。

---

### 二、电脑端形态 ②：免 DSH 独立桌面客户端（`TRPGDesk.exe`）

无需安装 DeepSeek Harness（仅需系统具备 Node.js 20+）：
- **直接运行发布包**：从 [GitHub Releases](https://github.com/Zekon-Xu/dsh-trpg-desk/releases) 下载解压 `dsh-trpg-desk-desktop-win-x64-v2.2.0.zip`，双击 **`TRPGDesk.exe`**（纯原生 GUI 启动器，无黑框弹窗，关闭窗口时通过 Win32 Job Object 自动清理子进程）。
- **从源码本地构建或启动**：
  ```bash
  # 直接启动独立桌面引擎宿主
  npm run start:desktop

  # 编译打包 Windows 独立桌面发行包（输出至 dist/TRPGDesk.exe 与 dist/*.zip）
  npm run build:desktop
  ```
- **双后端无缝热切**：应用顶部常驻连接栏可随时切换 **「💻 本机独立引擎模式」**（存档独立保存在 `%APPDATA%\TRPGDesk\data` / `~/Library/Application Support/TRPGDesk/data` / `~/.config/trpg-desk/data`）与 **「🌐 直连远端巨型服务端模式」**（直连家里服务器、VPN 隧道或公网跳板机，单人云存档与多人联机通吃）。

---

### 三、手机端：独立正式签名 Android 应用（`dsh-trpg-desk-v2.2.0.apk`）

> **架构说明**：第三方手机移植版 DSH 运行于封闭沙盒中，内核权限与插件兼容性受限；因此手机端统一提供 **100% 独立运行的正式原生封装 Android APK（`io.github.zekonxu.trpgdesk`）**。

- **直接安装**：从 [GitHub Releases](https://github.com/Zekon-Xu/dsh-trpg-desk/releases) 下载 **`dsh-trpg-desk-v2.2.0.apk`**（Android 8.0+ / `minSdk 26`，APK Signature Scheme v2/v3 正式签名）安装到手机即可。
- **双模式畅玩**：
  1. **「🌐 直连服务端巨型引擎模式」**：填入家里局域网地址（如 `192.0.2.10:19680`）、WireGuard/VPN 回家隧道地址、或公网跳板机地址（如 `203.0.113.10:19680` 或 `http://203.0.113.10/trpg-hub`），直接调用家里服务端的巨型引擎与云存档进行单人或多人跑团！
  2. **「📱 手机本机离线/直连大模型模式」**：通过原生 Java `HttpURLConnection` 零跨域流式桥接直连 DeepSeek 官方开放平台（支持一键打开官方平台获取 API Key、实时查人民币/赠金余额、默认关闭深度思考极速出戏）或硅基流动 / 火山方舟 / 百炼 / OpenRouter / 局域网 Ollama，在手机本地完整运行《云津问剑录》等 28 套标准剧本、纯文字世界大地图与 AI 世界锻造！
- **从源码自行编译 APK**（需 JDK 17 + Android SDK）：
  ```bash
  npm run build:apk
  # 签名产物输出至 dist/dsh-trpg-desk-v2.2.0.apk（亦提供 .github/workflows/build-apk.yml 自动构建）
  ```

---

### 四、服务端巨型引擎后端与 Web 控制台部署（`dsh-trpg-server v2.2.0`）

```mermaid
flowchart LR
  subgraph Terminals["全平台玩家与主持人终端"]
    APK["手机独立正式 APK (io.github.zekonxu.trpgdesk)"]
    Desk["电脑独立桌面版 (TRPGDesk.exe)"]
    DSH["电脑 DSH 巨型插件 (@local/dsh-trpg-desk v2.2)"]
    Browser["免安装浏览器玩家 / 管理员 (Web Mega Console)"]
  end

  subgraph Relay["公网跳板机 (可选)"]
    Nginx["Nginx HTTP + WS 反向代理 (如 203.0.113.10:19680 或 :80/trpg-hub/)"]
  end

  subgraph ServerHost["家里 / 云端巨型引擎服务器"]
    Engine["dsh-trpg-server v2.2.0 (如 192.0.2.10:19680 · 自主 AI GM + 28 套剧本 + 联机同步)"]
    Data[("持久化房间存档 · 快照 · 脱敏模型配置 (server/data/)")]
  end

  APK <-->|"公网跳板 / 回家隧道 / 局域网"| Nginx
  Desk <-->|"公网跳板 / 回家隧道 / 局域网"| Nginx
  DSH <-->|"REST + WebSocket"| Nginx
  Browser <-->|"HTTP + WebSocket"| Nginx
  Nginx <-->|"HTTP/1.1 + WS Upgrade"| Engine
  APK -.->|"局域网 / VPN 直连"| Engine
  Desk -.->|"局域网 / VPN 直连"| Engine
  Engine --> Data
```

#### 1. 一键启动服务端（零第三方依赖，无需 `npm install`）

```bash
# 默认监听 0.0.0.0:19680
npm run start:server

# 或指定端口、数据目录与管理员 PIN 启动
PORT=19680 HOST=0.0.0.0 DATA_DIR=./server/data ADMIN_PIN=your-secret-pin node server/index.js
```

Linux 生产环境可直接使用仓库内置的 `server/deploy/dsh-trpg-server.service` 配置 `systemd` 常驻守护进程；需要公网跳板转发时，参考 `server/deploy/nginx-relay.conf.example` 配置独立端口或 `/trpg-hub/` 子路径反向代理（前后端原生自适应 `/trpg-hub` 子路径与 WebSocket 升级）。

#### 2. Web 巨型跑团控制台三大工作区

浏览器访问 `http://192.0.2.10:19680`（或公网跳板 `http://203.0.113.10/trpg-hub/`）：
- **📚 剧本库与大厅**：默认置顶主推超豪华轻小说旗舰 **《开局超豪华 S 级天赋，但怎么我剑谱是空白的？》**（原《云津问剑录》完整版），并可浏览全部 **28 套内置标准剧本（含 `#22–#28` 七大豪华桌游专场）** 一键开房（或通过 **`✨ ＋ AI 自适应创造新剧本`** 现场锻造新世界），支持服务端自主 AI GM 主持（`gmMode: "server-engine"`）与房主 DSH 主持（`gmMode: "host-dsh"`）双模式。
- **⚔ 网页全功能跑团台**：分享 `?room=<6位房间码>` 即可免安装参团，完整支持总览现场手动可视化掷骰、`🎭 本拍同伴动向`、动态世界属性与技能加点、战争迷雾同伴档案与感情线、四大货架商城 + 54 张扑克 + 三大卡组、6 区块导演台、6 结局收敛图鉴以及实时流式 AI GM 叙事抽屉（附加 `?embed=1` 可启用紧凑嵌入模式）。
- **🖥 运维管理台 & `⚙ 模型配置`**：顶栏一键配置服务端大模型 API（自动发现本机 `cordis.patch.yml`、默认关闭深度思考、API Key 自动掩码保护、支持 DeepSeek 官方余额查询），管理活跃房间、**实时热切换各房间的游玩时长赛制（速通短局 / 黄金剧场 / 多日战役 / 无限章节）、一键推进章节或触发 `🏆 完赛积分排行榜结算`**、切换回合模式（`全员表态 all-ready` / `即点即推 instant`）、强制结算、快照备份及 JSON 存档导入/导出。

#### 3. 🔄 动态前后端组合与离线分离无缝续接

无论是 **DSH 巨型插件版**、**独立桌面端 `TRPGDesk.exe`** 还是 **手机独立正式 APK**，均内置基于 **`POST /api/sync/handshake`** 的动态云地协同连续性引擎，彻底消除断网锁死与多端存档冲突顾虑：

1. **连上即上云托管（`🟢 云端挂载中`）**：客户端连接服务端后，自动通过 `/api/sync/handshake` 将本地跑团存档同步上云（若云端已有更新版本则自动拉取最新进度），后续推进交由服务端托管运行，同时每次状态更新自动在本地落盘热备镜像。
2. **断网秒切本地续玩（`🟠 离线本地运行中`）**：一旦网络波动、外出离线或服务端暂时不可达，客户端绝不卡死阻塞，自动无缝切换至本地离线引擎接续同一场跑团，递增本地 `revision` 并标记离线脏位（`syncMeta.localOfflineDirty = true`）。
3. **重连先备份云端旧档，再用最新进度无缝接管**：后台心跳（或手动点击「立即重连并同步」）探测到服务端恢复可达后，服务端**强制先将自身原有的旧存档完整备份至 `DATA_DIR/backups/<roomCode>-<campaignId>-pre-resync-<timestamp>-rev<N>.json`**（可在运维管理台随时查看或回滚，且自动保留未揭晓的战争迷雾底牌），随后采纳客户端离线推进的最新存档并无缝切回云端继续运行！

```mermaid
sequenceDiagram
  participant Client as 客户端 (DSH插件 / 桌面版 / 手机APK)
  participant Server as 巨型服务端 (dsh-trpg-server)
  participant Backup as 服务端备份仓 (DATA_DIR/backups/)

  Client->>Server: 1. 连接握手 POST /api/sync/handshake
  Server-->>Client: 上传建房或附着最新进度 (服务端托管 + 本地实时热备)
  Note over Client,Server: 2. 网络中断 / 外出离线
  Client->>Client: 自动切换本地离线续玩 (递增 revision, localOfflineDirty = true)
  Note over Client,Server: 3. 网络恢复 / 心跳重连成功
  Client->>Server: POST /api/sync/handshake (携带离线最新存档)
  Server->>Backup: 强制先备份服务端旧档 (*-pre-resync-*-revN.json)
  Server->>Server: 合并保留迷雾底牌 + 采纳客户端最新进度
  Server-->>Client: 清除脏位，无缝恢复服务端托管与多端广播
```

---

## AI GM 工具与核心接口速查

### AI GM 核心工具（DSH Host / 服务端 `gm-runner` / Android 独立引擎通用）

| 工具名 | 说明 | v2.2 关键能力 |
| --- | --- | --- |
| **`trpg_status`** | 读取当前跑团存档 | 支持 `overview`、`player`、`party`、`clues`、`log`、`rolls`、`choices`、`full` 及仅供 GM 读取未揭晓底牌与伪装真值的 `gm_secrets` |
| **`trpg_roll`** | 检定与掷骰引擎 | 默认 `manual` 模式下向玩家总览面板挂起可视化待掷骰请求（`pendingRoll`，支持 `checkPhase` 与 `dice`/`poker_duel`/`coin_gambit`/`verify_duel`）；绝不强迫每轮必掷 |
| **`trpg_update`** | 原子修改跑团状态并自动备份 | 支持 `scene`（含 `context`、`choiceContexts`、`partyBeats` 同伴分镜与 `offscreenNarratives` 平行视角旁白）、`map_action`（世界大地图远行/动态加点/入副本/归营）、`character`（属性、初始词条、好感/信赖/记忆、受 `resurrectionLaw` 约束的生死状态）、`register_event`（AI 动态发明并注册剧情专属突发事件）、`social_skill`（狼人杀 12 大心理博弈身份技能与 12 大热插拔桌游模块）、`squad_split`（动态异地分队与突发阵营对峙）、`deception`（藏匿违禁品/伪造假属性/高信赖背刺）、`reveal`（揭晓战争迷雾底牌）、`blueprint`（6 大结局收敛度更新）、`forge_world`（AI 动态重铸世界观商城/技能树/属性）、`clue`、`clock`、`flag`、`log`、`ending` |

### 主要 HTTP / WebSocket 接口概览

- **DSH 插件端（`/dsh-trpg/*`，同源 + `x-dsh-trpg-action` 保护）**：
  - 模型与极速开关：`GET / POST /dsh-trpg/model-config`
  - 剧本库、创团与存档管理：`GET /dsh-trpg/presets`、`POST /dsh-trpg/campaigns/from-preset`、`POST /dsh-trpg/campaigns/wizard`、`GET /dsh-trpg/campaigns`、`POST /dsh-trpg/campaigns/create`、`POST /dsh-trpg/campaigns/activate`、`POST /dsh-trpg/campaigns/rename`（一键重命名跑团）、`POST /dsh-trpg/campaigns/delete`（删除指定跑团存档）
  - 核心游玩、大地图、悔棋回退与子系统：`GET /dsh-trpg/state`（自动执行 `maskStateForPlayer` 迷雾脱敏）、`POST /dsh-trpg/choose`、`GET / POST /dsh-trpg/map`（自由移动/回家休整/副本邀约判定/进入副本/加点）、`POST /dsh-trpg/scene-manage`（`rollback-scene` 撤回本幕回退上一拍 / `delete-log` / `delete-choice` / `delete-clue`）、`POST /dsh-trpg/roll-manual`、`POST /dsh-trpg/verify-sheet`（`🔍 技能验真`）、`GET / POST /dsh-trpg/traits`（4,010 词条检索与装配）、`GET / POST /dsh-trpg/social`（12 桌游模块与狼人杀技能）、`GET / POST /dsh-trpg/director`、`POST /dsh-trpg/shop`、`POST /dsh-trpg/cards`、`POST /dsh-trpg/skills`、`GET /dsh-trpg/font/maple`、`/dsh-trpg/mp/*`
- **服务端巨型引擎（`/api/*` & `/ws`，同时兼容 `/trpg-hub/api/*` & `/trpg-hub/ws`）**：
  - 引擎、模型与动态云地握手：`GET /api/health`、`POST /api/sync/handshake`（动态上云托管 / 离线重连先备份云端旧档再接管最新进度）、`GET /api/presets`、`GET / POST /api/llm-config`（自动发现本机 `~/.dsh` 的 `cordis.patch.yml` 模型清单）、`POST /api/llm-import-yaml`（粘贴导入 `cordis.patch.yml`）、`POST /api/llm-fetch-models`（实时拉取网关 `/models`）、`GET / POST /api/llm-balance`
  - 房间与巨型子系统：`GET / POST /api/rooms`（支持 `presetId` 一键实例化）、`POST /api/rooms/:code/join`、`/leave`、`GET /api/rooms/:code`（迷雾脱敏）、`POST /api/rooms/:code/rename`（一键重命名跑团）、`POST /api/rooms/:code/claim`、`/submit`、`/map`（文字世界大地图与副本邀约）、`/scene-manage`（撤回本幕与删除单条记录）、`/roll`、`/player-action`、`/director`、`/gm-turn`、`/forge-world`、`/settle`、`/mode`、`/state`、`/transfer-host`、`/kick`、`DELETE /api/rooms/:code`、`/export`、`/api/rooms/import`、`/backup`、`/backups`
  - 实时通道：`WS /ws?room=<CODE>&token=<TOKEN>&clientId=<ID>`（实时推送 `hello`、`room_updated`、`submission_updated`、`turn_dispatched`、`gm_status`、`gm_stream`、`state_updated`）

---

## 仓库目录结构与开发测试

```text
dsh-trpg-desk/
├── packages/
│   ├── dsh-trpg-desk/       # @local/dsh-trpg-desk v2.2.0 跑团台巨型插件（含 model-config 与 5 大 systems/*）
│   │   └── systems/         # 跨端共享核心：director-config / items-economy-skills / world-presets (28套) / traits-werewolf (4010词条&12桌游) / world-map (大地图&多视角)
│   └── starfield-hud/       # @local/starfield-hud v1.1.1 深空极光 HUD 主题插件
├── server/                  # dsh-trpg-server v2.2.0 零依赖自主巨型引擎后端 + Web 控制台 + 部署模板
├── apps/
│   ├── android/             # 独立正式签名 Android 应用源码与构建脚本 (io.github.zekonxu.trpgdesk)
│   └── desktop/             # 免 DSH 独立桌面客户端源码与打包脚本 (TRPGDesk.exe + 双后端热切宿主)
├── .github/workflows/       # GitHub Actions 自动化构建流水线 (build-apk.yml / build-desktop.yml)
├── scripts/
│   ├── audit-clean.mjs      # 自动化脱敏与仓库洁净度扫描器
│   └── pack.mjs             # 洁净度扫描 + 打包 dist/*.tgz 并输出 SHA-256
├── tests/                   # 8 大自动化测试套件 (systems / presets / traits-werewolf / world-map / plugin / server / android / desktop)
├── AGENTS.md                # AI 智能体仓库协作与架构导航说明
├── INSTALL_FOR_AI.md        # 专供 DeepSeek / AI Agent 执行的桌面端 DSH 插件全自动安装手册
├── LICENSE                  # MIT 许可证（及内置 Maple Mono CN 字体 SIL OFL 1.1 声明）
└── package.json             # 根工程脚本入口 (v2.2.0)
```

常用开发、构建与测试命令：

```bash
# 1. 运行脱敏与洁净度扫描
npm run audit:clean

# 2. 运行全部 8 大自动化测试套件（核心系统 / 28套剧本 / 4010词条与12桌游 / 文字大地图与多视角 / DSH插件 / 巨型服务端 / Android应用 / 独立桌面端）
npm test

# 3. 构建 DSH 双插件 .tgz 安装包到 dist/
npm run pack:bundles

# 4. 构建独立桌面端发行包 / 独立正式签名 Android APK 到 dist/
npm run build:desktop
npm run build:apk

# 5. 本地启动服务端巨型引擎后端
npm run start:server
```

---

## 开源许可

- 本项目全部源代码采用 **[MIT License](LICENSE)** 开源许可。
- `packages/dsh-trpg-desk/fonts/` 下随包分发的 **Maple Mono CN SemiBold** 字体分片版权归 The Maple Mono Project Authors 所有，采用 **[SIL Open Font License 1.1](LICENSE)** 许可（完整协议见 `packages/dsh-trpg-desk/fonts/LICENSE.txt`）。
