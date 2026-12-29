# TRPG Desk · 跑团台独立安卓版 (`io.github.zekonxu.trpgdesk` v2.0.0)

完全独立于 DeepSeek Harness 运行的开源原生 Android 跑团应用。既可**手机本机离线运行完整 v2.0 巨型跑团引擎 + 直连各大模型 API**，也可**一键直连远端巨型引擎服务端（局域网 / 回家 VPN 隧道 / 公网跳板机）**单人畅玩或多人实时联机。

## 核心架构

1. **原生 Android 宿主 (`app/src/main/java/io/github/zekonxu/trpgdesk/`)**
   - `MainActivity.java`：全屏深色科幻星域沉浸式 WebView（`#050B16` 状态栏与导航栏、`allowFileAccess=false` 严格沙盒隔离、通过 `https://trpgdesk.local/` 虚拟安全源直读 APK 内置离线 `assets/`、物理返回键逐级关闭弹窗与面板并带双击防误触退出）。
   - `TrpgNativeBridge.java` (`window.TrpgAndroidBridge`)：
     - **原生持久化文件存档**：原子写入应用私有目录 `filesDir/trpg_storage/*.json`（自动保留 `.bak` 防损坏备份，绝不随浏览器缓存被系统清理）。
     - **原生系统分享与另存为**：`exportJsonShare`（通过内置 `TrpgExportProvider` 调起 Android 系统分享面板发送 `.json` 存档）与 `saveJsonDocument`（SAF 系统文件选择器直接另存至手机下载目录）。
     - **100% 零跨域原生 HTTP / SSE 流式代理**：`httpRequestAsync` 与 `streamChatCompletions` 基于 `java.net.HttpURLConnection` 多线程直连任意云端大模型（DeepSeek 官方、硅基流动、火山方舟、阿里云百炼、OpenRouter、Kimi）或局域网本地 Ollama / 远端联机服务端，彻底告别 WebView CORS 与 Mixed-Content 拦截。

2. **内置巨型跑团引擎与自主 AI 主持人 (`web-src/` -> `app/src/main/assets/`)**
   - `scripts/sync-assets.mjs` 自动将 `packages/dsh-trpg-desk/systems/`（`director-config.js`、`items-economy-skills.js`、`world-presets.js`）与移动端界面打包进 APK `assets/`。
   - **20 套内置标准世界观剧本 + `＋` AI 自适应创造新剧本**（动态锻造专属属性面板、专属四大货架商城、专属技能树、同伴迷雾底牌与六大终局蓝图）。
   - **顶部 `⚙ 模型与账号` 配置弹窗**：默认开启 **`⚡ 关闭深度思考（极速跑团模式）`**，内置一键打开 DeepSeek 官方开放平台获取 API Key 与实时查询 DeepSeek 账号余额（充值余额 + 赠金明细）。
   - **全功能跑团面板**：总览现场可视化翻滚手动掷骰（支持能力卡助推、同伴默契援护、命运点重投）、`🎭 本拍同伴动向与发言`、战争迷雾同伴档案与感情线、54 张扑克牌桌与三大跑团卡组、命运硬币/签筒/轮盘、全景导演配置与六结局二周目重开、远端巨型服务端直连与手机直当联机房主 AI GM。

## 本地编译签名 APK

环境要求：Node.js 20+、JDK 17（或 21）、Android SDK（`platforms;android-36` 或已安装任意 API 26+ 平台与 `build-tools`）、Gradle 8.11+。

```bash
# 1. 同步最新巨型引擎模块至 Android assets
node apps/android/scripts/sync-assets.mjs

# 2. 编译并使用临时/指定密钥进行 v1+v2+v3 签名，输出至 dist/dsh-trpg-desk-v2.0.0.apk
node apps/android/scripts/build-apk.mjs

# 3. 运行独立安卓端自动化测试与脱敏审计
node --test tests/android-app.test.mjs
node scripts/audit-clean.mjs
```

如需使用自定义正式签名密钥库，可在构建前设置环境变量：`ANDROID_KEYSTORE_PATH`（或 CI 中的 `ANDROID_KEYSTORE_BASE64`）、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS`、`ANDROID_KEY_PASSWORD`（切勿将 `.jks` / `.keystore` 提交至 Git 仓库）。
