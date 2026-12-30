# AGENTS.md — DSH TRPG Desk (`v2.3.2`) 智能体协作与架构指引

欢迎来到 **`dsh-trpg-desk`（v2.3.2）** 仓库。无论你是协助用户安装插件/客户端，还是参与本项目的代码维护与服务端部署，请先阅读本文件。

---

## 1. 三端四形态产品矩阵与安装导向

本项目采用 **三端四形态** 统一巨型引擎架构（全部 4 端均内置基于 GitHub Releases + SHA-256 校验的 **`🔄 在线更新`** 一键升级与 **`📥 一键上传导入 / 📤 导出配置 (dsh-trpg-config-v1)`** 能力）：

1. **电脑端形态 ① —— DeepSeek Harness 巨型插件（`packages/dsh-trpg-desk` v2.3.2 + `packages/starfield-hud` v1.1.1）**：
   - 若用户要求在 Windows / macOS / Linux 的 DeepSeek Harness 中安装或升级插件，**请立即阅读并严格遵循 [`INSTALL_FOR_AI.md`](./INSTALL_FOR_AI.md)！**
   - 核心铁律：PC Electron 桌面端**只读 `--profile desktop`**（`--profile web` 在桌面端是静默空转陷阱）；`--dump-config` 被拒不影响 `dsh plugin --profile desktop add/remove`；装完必须提醒用户**连同系统托盘彻底退出并重开 DSH**；严禁删除用户存档目录 `~/.dsh/trpg-data/`。
2. **电脑端形态 ② —— 免 DSH 独立桌面客户端（`apps/desktop/` -> `TRPGDesk.exe`）**：
   - 无需安装 DSH，内置本地巨型引擎宿主（`local-host.mjs`，存档独立保存在 OS 标准应用数据目录）、远端服务端直连热切换栏与原生 Windows 弹窗在线自更新，通过 `npm run build:desktop` 构建发行包。
3. **手机端唯一正式形态 —— 独立签名 Android 应用（`apps/android/` -> `dsh-trpg-desk-v2.3.2.apk`）**：
   - 包名 `io.github.zekonxu.trpgdesk`（不再使用封闭沙盒受限的第三方手机移植版 DSH）。采用**分行 + 横向滑动按钮排布**适配窄屏触控，内置原生 `WebChromeClient.onShowFileChooser` + `pickConfigFile()` 支持 **`📥 一键上传导入配置`**，支持新设备一键自动拉取云端单人存档与高速轮询接收云端 AI 下一回合推演，支持直连家里/公网跳板巨型服务端引擎、手机本地直连 DeepSeek 官方/兼容 API 独立游玩及应用内下载 `.apk` 唤起系统安装弹窗；通过 `npm run build:apk` 构建签名 APK（本地持久签名证书存于 `~/.dsh/` 仓库外部以保证无缝覆盖升级）。
4. **服务端 —— 零依赖自主巨型引擎后端与 Web 控制台（`server/` -> `dsh-trpg-server` v2.3.2）**：
   - 纯 Node.js 20+ 内置模块实现，包含服务端自主多步流式 AI GM（`server/gm-runner.js`）、**28 套内置剧本库（#1 默认旗舰《开局超豪华 S 级天赋，但怎么我剑谱是空白的？》+ 20 套跨题材世界 + #22–#28 七大豪华桌游专场）**、**密码保护导演模式 vs 严苛游玩模式视角隔离**、**`trueSheet` vs `perceivedBy` 双层感知账本**、**活态世界 NPC 支线看板**、**非线性双模文字世界大地图 / 副本邀约判定 / 多视角平行旁白**、**12 大热插拔桌游模块与 4,010 个词条（含局中三选一觉醒抽卡）**、**多人联机接管 + 保守型 AI 托管 + 离席摘要**、单人 SOLO 云地无缝续接、服务端自动备份覆盖重启内核升级，以及全功能 Web 跑团台与运维管理台（支持 `/` 与 `/trpg-hub/`）。

---

## 2. 核心工程与安全约束（修改代码必读）

- **跨端共享巨型引擎核心**：`packages/dsh-trpg-desk/systems/`（`director-config.js`、`items-economy-skills.js`、`world-presets.js`、`traits-werewolf.js`、`world-map.js` 共 5 大模块）为纯零依赖 ES 模块，修改后需保持与 `server/engine-core/`、`apps/android/`（`sync-assets.mjs`）及 `apps/desktop/` 同步。
- **DSH 兼容性与模块规范**：双插件保持 `"engines": { "dsh": ">=0.3.0-rc.2 <0.5.0" }`；`packages/dsh-trpg-desk/client.js` 使用 `window.__ModuleLoader__.load({ id: '@local/dsh-trpg-desk', ... })` 工厂格式（禁止裸浏览器 ES `import`）；顶栏 `⚙ 模型配置` 位于「回到对话」正左侧，默认 `thinkingMode: "off"`。
- **底牌档案隔离与密钥脱敏**：游玩模式下任何返回给玩家前端的存档状态必须经过 `maskStateForPlayer(state, { viewerId, viewMode: 'player' })` 严格隔离——仅返回观察者自己的商店与词条、将他人面板替换为 `perceivedBy` 感知层、剥离未揭晓的 `hiddenSecrets[].truth` 与潜伏阵营（统一命名 `底牌档案`，禁止提前贴 `可靠队友`/`在队活跃` 剧透标签）；仅经密码验证的 `导演模式` 可查看完整真相。任何模型配置读取接口必须掩码隐藏 API Key（严禁明文返回或写入 Git）。
- **100% 机器/网络/密钥脱敏洁净度**：《云津问剑录》已作为 #1 默认内置剧本正式开源收录，但所有代码、测试、文档与部署模板仍**严格禁止**出现任何真实服务器 IP、本地机器名、本地用户名路径或明文 API Key（仅允许使用 RFC 5737 示例 IP `203.0.113.10`、`192.0.2.10` 与通用环境变量路径，包名保持 `@local/dsh-trpg-desk`、路由保持 `/dsh-trpg/*`）。

### 提交与发布前必跑命令

```bash
npm run audit:clean
npm test
npm run pack:bundles
```
