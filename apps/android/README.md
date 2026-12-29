# TRPG Desk · 跑团台独立安卓版 (`io.github.zekonxu.trpgdesk` v2.3.1)

完全独立于 DeepSeek Harness 运行的开源原生 Android 跑团应用。既可**手机本机离线运行完整 v2.3 巨型跑团引擎 + 直连各大模型 API**，也可**一键直连远端巨型引擎服务端（局域网 / 回家 VPN 隧道 / 公网跳板机）**单人畅玩或多人实时联机。

## 核心架构

1. **原生 Android 宿主 (`app/src/main/java/io/github/zekonxu/trpgdesk/`)**
   - `MainActivity.java`：全屏深色科幻星域沉浸式 WebView（`#050B16` 状态栏与导航栏、`allowFileAccess=false` 严格沙盒隔离、通过 `https://trpgdesk.local/` 虚拟安全源直读 APK 内置离线 `assets/`、物理返回键逐级关闭弹窗与面板并带双击防误触退出）。
   - `TrpgNativeBridge.java` (`window.TrpgAndroidBridge`)：
     - **原生持久化文件存档**：原子写入应用私有目录 `filesDir/trpg_storage/*.json`（自动保留 `.bak` 防损坏备份，绝不随浏览器缓存被系统清理）。
     - **原生系统分享与另存为**：`exportJsonShare`（通过内置 `TrpgExportProvider` 调起 Android 系统分享面板发送 `.json` 存档）与 `saveJsonDocument`（SAF 系统文件选择器直接另存至手机下载目录）。
     - **100% 零跨域原生 HTTP / SSE 流式代理**：`httpRequestAsync` 与 `streamChatCompletions` 基于 `java.net.HttpURLConnection` 多线程直连任意云端大模型（DeepSeek 官方、硅基流动、火山方舟、阿里云百炼、OpenRouter、Kimi）或局域网本地 Ollama / 远端联机服务端，彻底告别 WebView CORS 与 Mixed-Content 拦截。

2. **内置巨型跑团引擎与自主 AI 主持人 (`web-src/` -> `app/src/main/assets/`)**
   - `scripts/sync-assets.mjs` 自动将 `packages/dsh-trpg-desk/systems/` 全部 5 大引擎核心模块（`director-config.js`、`items-economy-skills.js`、`world-presets.js`、`traits-werewolf.js`、`world-map.js`）与移动端界面打包进 APK `assets/`。
   - **28 套内置标准世界观剧本（#1 默认首选《云津问剑录》精修五幕完整版 + 20 套跨题材世界 + #22–#28 七大旗舰桌游专场：狼人杀、血染钟楼、阿瓦隆、三国杀、德州梭哈×UNO、大富翁×卡坦岛、杀戮尖塔×D&D）+ 点选共创 AI 创世**，支持 12 大桌游/跑团玩法模块局中热插拔、4,010+ 特殊初始词条（含《生死相依》）、每角色专属限次刷新商店、动态前后端云端/离线无缝续接（`POST /api/sync/handshake`），以及一键删除存档与撤回本幕场景。
   - **非线性双模世界地图看板（`🗺 世界地图`）与多视角平行旁白（`📡 平行视角旁白`）**：支持「多位面穿梭 (`multi-realm`)」与「非线性迷雾大世界 (`fog-open-world`)」双形态，支持点击已解锁地点展开深度交互操作台（前往、探索驱散迷雾、回家休整、食堂/图书馆/黑市专属互动、邀约同伴同去副本[好感/信赖/霸气/分红判定，含「生死相依」自动应允]），未同行留守同伴持续在地图自主生活并生成平行视角旁白！
   - **顶部 `⚙ 模型与账号` 配置弹窗**：默认开启 **`⚡ 关闭深度思考（极速跑团模式）`**，内置一键打开 DeepSeek 官方开放平台获取 API Key 与实时查询 DeepSeek 账号余额（充值余额 + 赠金明细）。
   - **全功能跑团面板**：密码保护 `🔒 导演模式` / `🎭 游玩模式` 严格视角隔离（游玩模式仅显示自己专属商店与词条、认知账本底牌档案、无剧透标签）、`🧑‍🤝‍🧑 NPC 看板`（闲聊/换物/情报/支线不强推主线）、角色卡内置 `🔍 技能验真` 与 `✨ 局中三选一词条觉醒抽卡`、总览可视化手动掷骰、`🎭 本拍同伴动向与发言`、`🗺 自由世界地图`、多人联机身份接管与离线保守托管简报（云端自动同步严格仅限单人模式）。

## 本地编译签名 APK

环境要求：Node.js 20+、JDK 17（或 21）、Android SDK（`platforms;android-36` 或已安装任意 API 26+ 平台与 `build-tools`）、Gradle 8.11+。

```bash
# 1. 同步最新巨型引擎模块至 Android assets
node apps/android/scripts/sync-assets.mjs

# 2. 编译并使用持久化非 Git 密钥进行 v2+v3 签名，输出至 dist/dsh-trpg-desk-v2.3.1.apk
node apps/android/scripts/build-apk.mjs

# 3. 运行独立安卓端自动化测试与脱敏审计
node --test tests/android-app.test.mjs
node scripts/audit-clean.mjs
```

如需使用自定义正式签名密钥库，可在构建前设置环境变量：`ANDROID_KEYSTORE_PATH`（或 CI 中的 `ANDROID_KEYSTORE_BASE64`）、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS`、`ANDROID_KEY_PASSWORD`（切勿将 `.jks` / `.keystore` 提交至 Git 仓库）。
