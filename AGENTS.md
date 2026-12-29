# AGENTS.md — DSH TRPG Desk 智能体协作与操作指引

欢迎来到 **`dsh-trpg-desk`** 仓库。无论你是协助用户在本机安装插件，还是参与本项目的代码维护与联机服务端部署，请先阅读本文件。

---

## 1. 如果用户的目标是「在这台机器上安装 / 升级 / 排查本插件」

**请立即阅读并严格遵循 [`INSTALL_FOR_AI.md`](./INSTALL_FOR_AI.md)！**

`INSTALL_FOR_AI.md` 提供了跨平台（Windows / macOS / Linux / Android 手机移植版）零踩坑标准作业程序，核心要点包括：
- **先测 Profile**：官方 PC Electron 桌面端**只读 `--profile desktop`**（在 PC 桌面端往 `--profile web` 安装是完全空转且不报错的静默陷阱）；而**手机端移植版（Android 独立 APK 封装如 `DSHPort`、Termux Bionic、PRoot 容器）及无头 Web 模式**通常读取 **`web` 或 `default` profile**，务必以 `~/.dsh/profiles/`（或 `$DSH_HOME/profiles/`）实际存在的目录为准。
- **手机端零编译直装**：双插件均为纯 JS 零 `node-gyp` 原生依赖，内置 Android Bionic/FUSE 文件系统原子写兼容、`DSH_TRPG_DATA_DIR` / `DSH_HOME` 数据目录寻址及 WebView 竖屏触控适配；手机 APK 版装完后须**彻底划掉重启 App / 重启内置引擎**以刷新 WebView 前端注入。
- **别被 `--dump-config` 误导**：`dsh --profile desktop --dump-config` 报 `managed exclusively by the Electron application` 属于正常保护，**不影响** `dsh plugin --profile desktop add/remove` 正常工作。
- **校验完整产物**：安装后必须核对 `~/.dsh/profiles/<profile>/package.json` 的 `dependencies` 与 `dsh.profile.bundles`，以及 `node_modules/@local/dsh-trpg-desk/fonts/maple-mono-cn-semi.bin`（约 11 MB）。
- **提醒彻底退出重开**：装完必须提醒用户**连同系统托盘图标一起彻底退出 DeepSeek Harness 再重开**（`Ctrl+F5` 不会重新执行启动期的 `collectIndexInjections()`）。
- **保护用户存档**：本地跑团存档位于 `~/.dsh/trpg-data/`，任何安装或升级操作都严禁删除该目录。

---

## 2. 如果用户的目标是「修改代码 / 打包分发 / 部署联机服务端」

### 仓库模块划分
- `packages/dsh-trpg-desk/`：`@local/dsh-trpg-desk`（v1.2.0）—— AI-GM 持久化跑团台主插件（多团目录、4 步创团向导、7 大视图、Maple Mono CN 分片字体服务、AI GM 工具 `trpg_status` / `trpg_roll` / `trpg_update`、Host-GM 多人联机客户端桥接）。
- `packages/starfield-hud/`：`@local/starfield-hud`（v1.1.1）—— 深空极光科幻 HUD 主题插件。
- `server/`：`dsh-trpg-server`（v1.2.0）—— **零第三方 npm 依赖**的 Node.js（20+）多人房间同步服务、原生 RFC 6455 WebSocket 实现、Web 管理控制台与 7 视图浏览器免安装跑团台（同时支持根路径 `/` 与反代子路径 `/trpg-hub/`）。
- `scripts/audit-clean.mjs`：自动化脱敏与洁净度扫描器（确保无私人路径、内网/公网真实 IP 或特定私人剧本词条泄露）。
- `scripts/pack.mjs`：先执行 `audit-clean.mjs`，再将两个插件 `npm pack` 至 `dist/*.tgz` 并输出 `SHA256SUMS.txt`。
- `tests/`：`plugin.test.mjs` 与 `server.test.mjs` 自动化回归测试。

### 关键工程约束
1. **DSH 版本范围**：两个插件的 `package.json` 均保持 `"engines": { "dsh": ">=0.3.0-rc.2 <0.5.0" }`，确保同时兼容 DSH `0.3.x` 与 `0.4.x`。
2. **前端模块加载器兼容**：`packages/dsh-trpg-desk/client.js` 运行在 DSH 渲染层的 `window.__ModuleLoader__.load({ id: '@local/dsh-trpg-desk', ... })` 体系下，保持自包含工厂模块格式，不要在浏览器侧引入裸 ES `import` 语句。
3. **零敏感信息与零私人剧本绑定**：任何代码、注释、测试或部署示例（`server/deploy/*`、文档）只能使用 RFC 5737 示例 IP（如 `203.0.113.10`、`192.0.2.10`）与通用环境变量路径（如 `$env:LOCALAPPDATA`、`~/.dsh`），严禁写入真实服务器 IP、机器名、本地用户名或私人跑团存档。
4. **提交与发布前必跑三件套**：
   ```bash
   npm run audit:clean
   npm test
   npm run pack:bundles
   ```
