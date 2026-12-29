# TRPG Desk Desktop · 跑团台独立桌面版 v2.0.0

**TRPG Desk Desktop** 是完全脱离 DeepSeek Harness 客户端、免插件安装的**独立电脑端跑团桌面应用**。解压即玩，内置完整 `v2.0.0` 跑团巨型引擎（20 套全品类动态世界观标准剧本 + AI 自适应创世锻造 + 可视化手动掷骰 + 动态商城/扑克/三大卡组/技能树 + 迷雾底牌与六大结局图鉴），并支持**「本机独立引擎」与「直连远端巨型服务端」双后端随时热切换**。

---

## 一、快速启动

### Windows (`dsh-trpg-desk-desktop-win-x64-v2.0.0.zip`)
1. 确保电脑已安装 **Node.js v20+**（官网：`https://nodejs.org/`；也可将便携版 `node.exe` 放入解压目录的 `runtime\node.exe`）。
2. 完整解压压缩包后，直接双击 **`TRPGDesk.exe`**（纯原生图形界面启动，无黑框弹窗，自带单实例唤醒与退出自动回收子进程保护；也可使用备选启动脚本 `Start-TRPGDesk.cmd`）。
3. 桌面版默认以深色无边框独立应用窗口（Microsoft Edge / WebView2 `--app` 隔离配置）启动；若系统未安装 Edge/Chromium，会自动优雅回退至系统默认浏览器并在右下角系统托盘保留快捷图标。

### macOS (`dsh-trpg-desk-desktop-macos-v2.0.0.zip`)
- 解压后双击 **`TRPGDesk.app`** 或 **`Start-TRPGDesk.command`** 即可启动。

### Linux (`dsh-trpg-desk-desktop-linux-x64-v2.0.0.zip`)
- 解压后执行 `./start-trpg-desk.sh` 即可启动。

---

## 二、双模后端随时切换（顶部桌面连接栏）

独立桌面版顶部常驻 **双模连接控制栏**，可在不重启窗口的情况下一键热切换：

### 1. 💻 本机独立引擎模式（默认 · 本地离线存档隔离）
- 在本机 `127.0.0.1:<自动空闲端口>` 启动完整内置 `v2.0.0` 巨型引擎。
- 内置一键模型供应商模板（**默认开启「⚡ 关闭深度思考」极速跑团模式**，点选后秒出下一拍剧情与检定）：
  - **DeepSeek 官方开放平台**（`https://api.deepseek.com/v1`，默认 `deepseek-chat`，支持一键查询账户余额）
  - **硅基流动 SiliconFlow** / **火山方舟 Volcengine** / **阿里云百炼 DashScope** / **OpenRouter**
  - **Ollama 本机纯离线大模型**（`http://127.0.0.1:11434/v1`，断网可玩，无需 API Key）
- **完全独立的数据隔离目录**（绝不读写或干扰 `~/.dsh`）：
  - **Windows**：`%APPDATA%\TRPGDesk\data`
  - **macOS**：`~/Library/Application Support/TRPGDesk/data`
  - **Linux**：`~/.config/trpg-desk/data`

### 2. 🌐 直连远端巨型服务端模式（局域网 / WireGuard 回家隧道 / 公网跳板）
- 在顶部连接栏点击 **「🌐 直连远端巨型服务端模式」**，输入家里或云端部署的 Mega-Engine 地址，例如：
  - 局域网或 VPN 隧道：`192.0.2.10:19680`
  - 公网端口或反向代理跳板：`203.0.113.10:19680` 或 `http://203.0.113.10/trpg-hub`
- 点击 **「⚡ 测试连接与延迟」** 或 **「🌐 立即直连远端巨型服务端」**，桌面窗口内的所有单人开团、多人联机小队同步（WebSocket 实时流式推送）与云端存档将直接运行在远端服务端上，与独立 Android 手机 APK 实时互通接力！

---

## 三、从源码构建桌面发行包

```bash
# 生成多分辨率深色科幻 d20 图标 (16/32/48/256)
node apps/desktop/scripts/generate-icon.mjs

# 构建当前平台或全平台桌面独立发行包（输出至 dist/）
node apps/desktop/scripts/build-desktop.mjs --platform win-x64
node apps/desktop/scripts/build-desktop.mjs --platform all
```
