# DSH TRPG Desk (`v2.0.0`) — 跨端 AI 跑团巨型游戏引擎套件

一套开源、跨平台、软件级完整度的 **AI 持久化跑团巨型引擎（TRPG Mega-Engine）**。同时提供 **DeepSeek Harness 桌面巨型插件**、**免 DSH 独立桌面客户端（`TRPGDesk.exe`）**、**独立正式签名 Android 应用（`.apk`）** 以及 **零依赖自主 AI GM 服务端后端与 Web 全功能跑团控制台**。

内置 **20 套跨题材标准可玩剧本** + **`＋` AI 自适应世界观动态锻造**、**默认「关闭深度思考」极速响应模型选择器**、**总览现场手动可视化掷骰台**、**剧场式同伴自主行动与战争迷雾底牌/感情线系统**、**动态四大货架商城与 54 张扑克/多卡组道具箱**、**技能树加点成长**、**6 大结局收敛图鉴（支持保留图鉴二周目重开）** 以及 **全景导演配置控制台**。

---

## 三端四形态产品矩阵

| 终端层级 | 产品形态 | 版本 / 产物 | 核心定位与适用场景 |
| --- | --- | --- | --- |
| **电脑端 ①** | **DeepSeek Harness 巨型插件**<br>`@local/dsh-trpg-desk` + `@local/starfield-hud` | `v2.0.0` + `v1.1.1`<br>`dist/*.tgz` | 深度集成于 Windows / macOS / Linux 版 DSH（兼容 `0.3.x` 与 `0.4.x`），直接复用 DSH 原生账号与供应商配置；顶栏「回到对话」正左侧内置 **`⚙ 模型配置（默认 ⚡关思考）`**。 |
| **电脑端 ②** | **独立桌面端应用**<br>`TRPG Desk Desktop` (`apps/desktop/`) | `v2.0.0`<br>`TRPGDesk.exe` / `.zip` | **100% 免安装 DSH 即开即玩**。原生无黑框桌面窗口，存档与 DSH 完全隔离；顶栏一键热切换 **「💻 本机独立引擎模式」** 与 **「🌐 直连远端巨型服务端模式」**。 |
| **手机端** | **独立正式 Android 应用**<br>`io.github.zekonxu.trpgdesk` (`apps/android/`) | `v2.0.0`<br>`dsh-trpg-desk-v2.0.0.apk` | **移动端唯一推荐正式载体**（摒弃封闭沙盒受限的第三方手机移植版 DSH）。v2/v3 正式签名，内置零跨域（CORS-Free）原生流式代理，支持**直连家里/公网跳板服务端引擎**或**手机本机直连 DeepSeek API 离线游玩**。 |
| **服务端** | **自主巨型引擎后端 + Web 控制台**<br>`dsh-trpg-server` (`server/`) | `v2.0.0`<br>零第三方 npm 依赖 | 纯 Node.js 20+ 标准库实现。既是**内置自主流式 Tool-Calling AI GM 的云端跑团主机**（`gm-runner.js` + 20 套剧本），又是支持局域网、回家隧道与公网跳板接入的**多人实时联机中心与免安装网页跑团台**。 |

---

## 一句话让 DeepSeek 自动安装（PC / Mac / Linux DSH 插件版）

在任何装有 **DeepSeek Harness 桌面端（或 Linux CLI 端）** 的电脑上，把下面这句话复制发给 **DeepSeek**，它会按仓库内的 [`INSTALL_FOR_AI.md`](./INSTALL_FOR_AI.md) 自动探测环境、避开所有 Profile 陷阱并完成 v2.0.0 双插件安装与自检：

```text
请帮我把 https://github.com/Zekon-Xu/dsh-trpg-desk.git 克隆到本地目录，完整阅读仓库里的 INSTALL_FOR_AI.md，自动识别我这台机器的 DeepSeek Harness 环境与 Profile，打包并安装跑团台（@local/dsh-trpg-desk v2.0.0）和星空 HUD（@local/starfield-hud v1.1.1）两个插件，完成后按清单自检并告诉我还需做什么。
```

> - **手机端用户**：无需折腾任何手机移植版 DSH，直接前往 [GitHub Releases](https://github.com/Zekon-Xu/dsh-trpg-desk/releases) 下载安装 **`dsh-trpg-desk-v2.0.0.apk`** 即可！
> - **免 DSH 电脑用户**：直接下载解压 **`dsh-trpg-desk-desktop-win-x64-v2.0.0.zip`**，双击 **`TRPGDesk.exe`** 即可运行！

---

## v2.0 巨型引擎核心特性

### 1. ⚡ 顶栏模型配置与默认「关闭深度思考」极速响应
- 在 DSH 插件顶栏（紧挨 **`「回到对话」` 按钮正左侧**）、独立桌面版、Android APK 与 Web 控制台中，均配备醒目的 **`⚙ 模型配置`** 按钮。
- **默认开启 `关闭深度思考（thinkingMode: "off"）`**：自动读取当前环境已配置的模型供应商与模型列表，并在每次玩家点选行动、确认掷骰、开场创团或联机派发前强制关闭深度思考（若选中纯推理模型还会智能路由/提示切换至极速对话模型），彻底告别点选后干等半分钟思考的卡顿，实现**点选秒出下一拍剧情与选项**。
- 独立桌面版、Android APK 与服务端还内置 **DeepSeek 官方开放平台一键取 Key 入口** 与 **实时账号余额查询**（API Key 全程脱敏存储与展示）。

### 2. 📚 20 套内置标准剧本画廊 + `＋` AI 自适应世界观动态锻造
拒绝所有世界共用一套死板数值！每套剧本拥有专属动态世界观框架 **`worldFramework`**（独立属性维度、专属生命/资源条、专属货币与四大货架商品、专属技能树分支与专属卡牌池）：

- **20 套开箱即玩的标准剧本**（一键开局，支持自填主角与直接开启联机房）：
  1. **【无限流】终焉轮回站**（主神空间大跨度跳关 · 轮回点商城 · 空间兑换复活）
  2. **【诡异复苏】红月守夜司**（规则怪谈收容 · 理智 SAN/镇压度 · 诡秘代价复活）
  3. **【末世生存】凛冬零号列车**（极寒废土据点求生 · 体温/饱食/抗感染 · 写实真死无复活）
  4. **【修仙种田】青云灵谷：一亩长生田**（灵植炼丹御兽 · 寿元/灵气/道心 · 仙家坊市）
  5. **【田园养老】海风慢邮局：退休勇者的海岛余生**（治愈海岛日常 · 精力/惬意值/人情 · 剧情免死保护）
  6. **【都市恋爱】星光合租屋的四重奏**（1 主角 + 3 性格鲜明女主日常追梦与感情拉扯 · 纯合作 + 免死保护）
  7. **【赛博朋克】霓虹义体街：夜城边缘人**（耐久/算力 RAM/人性值 · 黑市义体诊所）
  8. **【克苏鲁悬疑】雾港旧报馆 1928**（体魄/理智 SAN/清醒定力 · 旧书古董暗铺）
  9. **【暴风雪山庄】孤岛钟楼的第七位客人**（多嫌疑人迷雾推凶与拉拢自保 · 迷雾甄别生态）
  10. **【玄幻问道】天渊剑冢：百宗论剑**（真元/本命剑意/神魂 · 宗门藏宝阁）
  11. **【星际歌剧】群星远航号：深空遗迹**（护盾/跃迁能源/士气 · 星港军火舱）
  12. **【西幻冒险】灰烬王冠与龙骨酒馆**（HP/奥术法力/火把补给 · 公会铁匠铺）
  13. **【武侠江湖】夜雨江湖录：塞外客栈**（气血/丹田内力/江湖侠名 · 鬼市兵器谱）
  14. **【校园奇幻】放课后第七异常调查部**（活力/灵视共鸣/部员默契 · 神秘小卖部）
  15. **【朝堂权谋】朱雀长街：暗卫风云录**（安危/权势/圣眷 · 暗桩情报行）
  16. **【蒸汽朋克】发条雾都：以太飞艇团**（护甲/以太炉压/云海声望 · 皇家工坊）
  17. **【幻兽御兽】苍穹群岛：契约训练师**（体力/契约羁绊槽/共鸣力 · 饲育屋扭蛋铺）
  18. **【阵营大逃杀】灰烬方舟：十二人困兽局**（多阵营结盟背叛与对抗攻击 · `faction-pvp`）
  19. **【历史奇案】长安夜未央：盛唐探案录**（气血/神思清明/朝野官威 · 东西市胡商铺）
  20. **【穿书逆袭】破灭旗标拔除计划**（命格气血/逆命气运/剧情偏离度 · 商会奇珍阁）
- **`＋` AI 自适应创造新剧本（`action="forge_world"`）**：点击剧本库中的 **`「＋ 自定义新剧本（AI 自适应创造）」`**（或使用 4 步交互式创团向导），输入任意脑洞题材，AI GM 将实时为你锻造该世界专属的属性槽、货币商城、定制技能树、同伴迷雾档案与 6 大结局蓝图！

### 3. 🎲 总览现场手动可视化掷骰台（告别后台黑箱暗骰）
- 默认采用 **手动可视化触发模式（`triggerMode: "manual"`）**：当剧情需要检定时，AI GM 不会在后台默默替你掷完，而是将待检定事项（`pendingRoll`）推送到 **「总览」** 面板正中央（玩家也可随时展开总览内置掷骰台主动发起检定）。
- 现场显示**检定名、目标 DC、自动匹配的角色技能等级加值、装备修正**，并可现场勾选 **「打出能力战术卡助推」** 或 **「请求高默契同伴援护加值」**。
- 点击 **「🎲 亲手掷骰！」** 触发约 650ms 的骰面翻滚落地光效动画，完整展示算式拆解与 **【大成功 / 检定成功 / 勉强成功 / 失败】** 横幅；不满意时可消耗 **命运重投点（Fate Reroll）** 逆天改命，确认后一键以极速无思考模式唤醒 AI GM 揭晓成败剧情！

### 4. 🎭 剧场分镜、同伴自主行动、战争迷雾底牌与世界观生死法则
- **正式跑团剧场分镜与同伴动向（`partyBeats`）**：每一拍均以 `【GM 场面】` 与 `【角色名 · 神态/动作】「台词」` 演出，并在总览渲染 **「🎭 本拍同伴动向与发言」** 卡片——在场队友会主动侦查、斗嘴、护短或提出分歧方案，彻底告别“工具人队友”。
- **战争迷雾隐藏底牌（`fogOfWar`）**：同伴与 NPC 档案严格区分表象身份（`publicRole`）与真实底牌（`hiddenSecrets`）。服务端与插件宿主在向前端返回数据时强制执行 `maskStateForPlayer`，物理剥离尚未揭晓的真实底牌与潜伏阵营（仅展示 `🔒 未知疑点` 微弱线索与自然态度观察标签）；唯有玩家通过试探、调查与检定触发 `trpg_update(action="reveal")` 时，真相才会在档案卡上震撼解锁！
- **多线感情系统、小队生态与世界观复活法则**：
  - 同伴卡片记录好感度/心动值、信赖默契度、7 档感情阶段、检定援护加值与 **「她记住的瞬间」** 备忘录。
  - **小队生态（`partyEcology`）**：4 人温馨小队默认 **`pure-coop`（纯粹合作，零背刺）**；群像推凶/权谋/逃杀可切 **`fog-recruitment`（迷雾甄别拉拢）** 或 **`faction-pvp`（多阵营潜伏对抗）**。
  - **世界观生死与召回法则（`resurrectionLaw`）**：引擎级强制校验——**现实都市/硬核历史悬疑**下真死（`dead`）**永久不可复活**（但重伤暂离/失踪 `mia_exited` 可触发奇遇召回）；**诡秘/修仙/奇幻**允许通过秘宝/仪式代价复活；**无限流/赛博**支持中枢空间/意识备份兑换复活；**日常养老/恋爱**启用免死保护（`story-armor`）。

### 5. 🏪 四大货架商城、54 张扑克 + 三大卡组与技能点成长
- **经济与商城**：支持世界观专属货币与命运徽章，内置 **补给消耗品 / 武器防具装备 / 技能秘籍书（使用直加技能点） / 随机盲盒卡包（即买即开包）** 四大货架，支持购买、穿戴、使用、出售与刷新。
- **多元随机道具台**：除 D20 / 2D6 / D100 / D6 骰池外，内置完整 **54 张标准扑克牌桌**（抽牌、手牌花色组合判词、弃牌、洗牌）、**身份卡 / 能力卡 / 奇物道具卡** 三大跑团卡组，以及 **命运硬币 / 签筒解签 / 危机轮盘**。
- **技能树与等级成长**：新角色开局默认拥有 **4 点自由技能点**，可立即在多分支技能树（`Lv.0 ~ Lv.5`，含 Lv.3 / Lv.5 里程碑特性）中自由加点，直接提升检定成功率。

### 6. 🎛 全景导演配置台与 📜 6 大结局收敛图鉴（二周目继承）
- **6 大导演滑块区块 + 5 套一键预设**（均衡标准 / 无限流爽快闯关 / 高随机混沌乐子团 / 沉浸慢炖剧情团 / 硬核绝境）：实时调节**突发事件每 N 回合频率、保底与 8 类事件权重**（奇遇/伏击/反转/环境/游商/抉择/羁绊/Boss征兆，支持一键现场抽测事件）、**混乱度与掉落倍率**、**世界观铺开节奏（冰山渐进 / 无限流跳关 / 开放沙盒 / 细腻慢炖 / 箱庭悬疑 + 1~5 档推进速率）**、**感情线修罗场张力**、**多阶段大 Boss 与终局降临倒计时**。
- **6 大结局动态收敛与二周目重开（`state.blueprint`）**：每套剧本内置 **真结局 / 王道结局 / 代价结局 / 颠覆结局 / 羁绊专属结局 / 坏结局** 六大收敛轨道，实时展示各路线收敛倾向百分比（带防剧透遮罩），并支持一键 **「保留已解锁结局图鉴 · 重开第 1 幕探索新路线」**！

---

## 各端安装与使用指南

### 一、电脑端形态 ①：DeepSeek Harness 巨型插件版（Windows / macOS / Linux）

兼容 DeepSeek Harness **`0.3.x`（`>= 0.3.0-rc.2`）** 与 **`0.4.x`（`0.4.0-rc.1+`）**，玩家本地存档默认保存在 `~/.dsh/trpg-data/`（升级/重装绝不覆盖已有存档）：

```bash
# 1. 审计并构建 .tgz 安装包到 dist/
npm run pack:bundles
```

产物：
- `dist/local-dsh-trpg-desk-2.0.0.tgz`
- `dist/local-starfield-hud-1.1.1.tgz`

使用 DSH 桌面端自带 CLI 安装到 `desktop` profile（Windows PowerShell 5.1 示例）：

```powershell
$cli = "$env:LOCALAPPDATA\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd"

# 如曾装过旧版，先移除旧版再装 v2.0.0
& $cli plugin --profile desktop remove @local/dsh-trpg-desk
& $cli plugin --profile desktop remove @local/starfield-hud

& $cli plugin --profile desktop add ".\dist\local-dsh-trpg-desk-2.0.0.tgz"
& $cli plugin --profile desktop add ".\dist\local-starfield-hud-1.1.1.tgz"
```

> **必读：安装后请右键系统托盘图标「完全退出」DeepSeek Harness 再重新启动！**
> DSH 桌面端在启动时一次性采集前端注入清单（`collectIndexInjections`），仅按 `Ctrl+F5` 刷新不会挂载新装插件。重启后左侧栏会出现剑形图标 **「跑团台」**，顶栏「回到对话」左侧会出现 **`⚙ 模型配置（⚡关思考）`**。

---

### 二、电脑端形态 ②：免 DSH 独立桌面客户端（`TRPGDesk.exe`）

无需安装 DeepSeek Harness（仅需系统具备 Node.js 20+）：
- **直接运行发布包**：从 [GitHub Releases](https://github.com/Zekon-Xu/dsh-trpg-desk/releases) 下载解压 `dsh-trpg-desk-desktop-win-x64-v2.0.0.zip`，双击 **`TRPGDesk.exe`**（纯原生 GUI 启动器，无黑框弹窗，关闭窗口时通过 Win32 Job Object 自动清理子进程）。
- **从源码本地构建或启动**：
  ```bash
  # 直接启动独立桌面引擎宿主
  npm run start:desktop

  # 编译打包 Windows 独立桌面发行包（输出至 dist/TRPGDesk.exe 与 dist/*.zip）
  npm run build:desktop
  ```
- **双后端无缝热切**：应用顶部常驻连接栏可随时切换 **「💻 本机独立引擎模式」**（存档独立保存在 `%APPDATA%\TRPGDesk\data` / `~/Library/Application Support/TRPGDesk/data` / `~/.config/trpg-desk/data`）与 **「🌐 直连远端巨型服务端模式」**（直连家里服务器、VPN 隧道或公网跳板机，单人云存档与多人联机通吃）。

---

### 三、手机端：独立正式签名 Android 应用（`dsh-trpg-desk-v2.0.0.apk`）

> **架构说明**：第三方手机移植版 DSH 运行于封闭沙盒中，内核权限与插件兼容性受限；因此手机端统一提供 **100% 独立运行的正式原生封装 Android APK（`io.github.zekonxu.trpgdesk`）**。

- **直接安装**：从 [GitHub Releases](https://github.com/Zekon-Xu/dsh-trpg-desk/releases) 下载 **`dsh-trpg-desk-v2.0.0.apk`**（Android 8.0+ / `minSdk 26`，APK Signature Scheme v2/v3 正式签名）安装到手机即可。
- **双模式畅玩**：
  1. **「🌐 直连服务端巨型引擎模式」**：填入家里局域网地址（如 `192.0.2.10:19680`）、WireGuard/VPN 回家隧道地址、或公网跳板机地址（如 `203.0.113.10:19680` 或 `http://203.0.113.10/trpg-hub`），直接调用家里服务端的巨型引擎与云存档进行单人或多人跑团！
  2. **「📱 手机本机离线/直连大模型模式」**：通过原生 Java `HttpURLConnection` 零跨域流式桥接直连 DeepSeek 官方开放平台（支持一键打开官方平台获取 API Key、实时查人民币/赠金余额、默认关闭深度思考极速出戏）或硅基流动 / 火山方舟 / 百炼 / OpenRouter / 局域网 Ollama，在手机本地完整运行 20 套标准剧本与 AI 世界锻造！
- **从源码自行编译 APK**（需 JDK 17 + Android SDK）：
  ```bash
  npm run build:apk
  # 签名产物输出至 dist/dsh-trpg-desk-v2.0.0.apk（亦提供 .github/workflows/build-apk.yml 自动构建）
  ```

---

### 四、服务端巨型引擎后端与 Web 控制台部署（`dsh-trpg-server v2.0.0`）

```mermaid
flowchart LR
  subgraph Terminals["全平台玩家与主持人终端"]
    APK["手机独立正式 APK (io.github.zekonxu.trpgdesk)"]
    Desk["电脑独立桌面版 (TRPGDesk.exe)"]
    DSH["电脑 DSH 巨型插件 (@local/dsh-trpg-desk v2.0)"]
    Browser["免安装浏览器玩家 / 管理员 (Web Mega Console)"]
  end

  subgraph Relay["公网跳板机 (可选)"]
    Nginx["Nginx HTTP + WS 反向代理 (如 203.0.113.10:19680 或 :80/trpg-hub/)"]
  end

  subgraph ServerHost["家里 / 云端巨型引擎服务器"]
    Engine["dsh-trpg-server v2.0.0 (如 192.0.2.10:19680 · 自主 AI GM + 20 套剧本 + 联机同步)"]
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
- **📚 剧本库与大厅**：浏览全部 **20 套内置标准剧本** 一键开房（或通过 **`✨ ＋ AI 自适应创造新剧本`** 现场锻造新世界），支持服务端自主 AI GM 主持（`gmMode: "server-engine"`）与房主 DSH 主持（`gmMode: "host-dsh"`）双模式。
- **⚔ 网页全功能跑团台**：分享 `?room=<6位房间码>` 即可免安装参团，完整支持总览现场手动可视化掷骰、`🎭 本拍同伴动向`、动态世界属性与技能加点、战争迷雾同伴档案与感情线、四大货架商城 + 54 张扑克 + 三大卡组、6 区块导演台、6 结局收敛图鉴以及实时流式 AI GM 叙事抽屉（附加 `?embed=1` 可启用紧凑嵌入模式）。
- **🖥 运维管理台 & `⚙ 模型配置`**：顶栏一键配置服务端大模型 API（默认关闭深度思考、API Key 自动掩码保护 `sk-****xxxx`、支持 DeepSeek 官方余额查询），管理活跃房间、切换回合模式（`全员表态 all-ready` / `即点即推 instant`）、强制结算、快照备份及 JSON 存档导入/导出。

---

## AI GM 工具与核心接口速查

### AI GM 核心工具（DSH Host / 服务端 `gm-runner` / Android 独立引擎通用）

| 工具名 | 说明 | v2.0 关键能力 |
| --- | --- | --- |
| **`trpg_status`** | 读取当前跑团存档 | 支持 `overview`、`player`、`party`、`clues`、`log`、`rolls`、`choices`、`full` 及仅供 GM 读取未揭晓底牌的 `gm_secrets` |
| **`trpg_roll`** | 检定与掷骰引擎 | 默认 `manual` 模式下向玩家总览面板挂起可视化待掷骰请求（`pendingRoll`）；支持 `forceAuto`、DC、优势/劣势与多骰制 |
| **`trpg_update`** | 原子修改跑团状态并自动备份 | 支持 `scene`（含 `context`、`choiceContexts`、`partyBeats` 同伴自主分镜）、`character`（属性、好感/信赖/记忆、受 `resurrectionLaw` 约束的生死状态）、`reveal`（揭晓战争迷雾底牌）、`blueprint`（6 大结局收敛度更新）、`forge_world`（AI 动态重铸世界观商城/技能树/属性）、`clue`、`clock`、`flag`、`log`、`ending` |

### 主要 HTTP / WebSocket 接口概览

- **DSH 插件端（`/dsh-trpg/*`，同源 + `x-dsh-trpg-action` 保护）**：
  - 模型与极速开关：`GET / POST /dsh-trpg/model-config`
  - 剧本库与创团：`GET /dsh-trpg/presets`、`POST /dsh-trpg/campaigns/from-preset`、`POST /dsh-trpg/campaigns/wizard`、`GET /dsh-trpg/campaigns`、`POST /dsh-trpg/campaigns/create`、`POST /dsh-trpg/campaigns/activate`
  - 核心游玩与子系统：`GET /dsh-trpg/state`（自动执行 `maskStateForPlayer` 迷雾脱敏）、`POST /dsh-trpg/choose`、`POST /dsh-trpg/roll-manual`、`GET / POST /dsh-trpg/director`、`POST /dsh-trpg/shop`、`POST /dsh-trpg/cards`、`POST /dsh-trpg/skills`、`GET /dsh-trpg/font/maple`、`/dsh-trpg/mp/*`
- **服务端巨型引擎（`/api/*` & `/ws`，同时兼容 `/trpg-hub/api/*` & `/trpg-hub/ws`）**：
  - 引擎与模型：`GET /api/health`、`GET /api/presets`、`GET / POST /api/llm-config`、`GET / POST /api/llm-balance`
  - 房间与巨型子系统：`GET / POST /api/rooms`（支持 `presetId` 一键实例化）、`POST /api/rooms/:code/join`、`/leave`、`GET /api/rooms/:code`（迷雾脱敏）、`POST /api/rooms/:code/claim`、`/submit`、`/roll`、`/player-action`、`/director`、`/gm-turn`、`/forge-world`、`/settle`、`/mode`、`/state`、`/transfer-host`、`/kick`、`DELETE /api/rooms/:code`、`/export`、`/api/rooms/import`、`/backup`、`/backups`
  - 实时通道：`WS /ws?room=<CODE>&token=<TOKEN>&clientId=<ID>`（实时推送 `hello`、`room_updated`、`submission_updated`、`turn_dispatched`、`gm_status`、`gm_stream`、`state_updated`）

---

## 仓库目录结构与开发测试

```text
dsh-trpg-desk/
├── packages/
│   ├── dsh-trpg-desk/       # @local/dsh-trpg-desk v2.0.0 跑团台巨型插件（含 model-config 与 systems/*）
│   │   └── systems/         # 跨端共享核心：director-config.js / items-economy-skills.js / world-presets.js
│   └── starfield-hud/       # @local/starfield-hud v1.1.1 深空极光 HUD 主题插件
├── server/                  # dsh-trpg-server v2.0.0 零依赖自主巨型引擎后端 + Web 控制台 + 部署模板
├── apps/
│   ├── android/             # 独立正式签名 Android 应用源码与构建脚本 (io.github.zekonxu.trpgdesk)
│   └── desktop/             # 免 DSH 独立桌面客户端源码与打包脚本 (TRPGDesk.exe + 双后端热切宿主)
├── .github/workflows/       # GitHub Actions 自动化构建流水线 (build-apk.yml / build-desktop.yml)
├── scripts/
│   ├── audit-clean.mjs      # 自动化脱敏与仓库洁净度扫描器
│   └── pack.mjs             # 洁净度扫描 + 打包 dist/*.tgz 并输出 SHA-256
├── tests/                   # 6 大自动化测试套件 (systems / presets / plugin / server / android / desktop)
├── AGENTS.md                # AI 智能体仓库协作与架构导航说明
├── INSTALL_FOR_AI.md        # 专供 DeepSeek / AI Agent 执行的桌面端 DSH 插件全自动安装手册
├── LICENSE                  # MIT 许可证（及内置 Maple Mono CN 字体 SIL OFL 1.1 声明）
└── package.json             # 根工程脚本入口 (v2.0.0)
```

常用开发、构建与测试命令：

```bash
# 1. 运行脱敏与洁净度扫描
npm run audit:clean

# 2. 运行全部 6 大自动化测试套件（核心系统 / 20套剧本 / DSH插件 / 巨型服务端 / Android应用 / 独立桌面端）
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
