# INSTALL_FOR_AI.md — AI 智能体全自动安装与分流手册 (`v2.2.0`)

> **本文档专为 DeepSeek（及各类具备终端执行能力的 AI Agent）编写。**
> 当用户在任何一台新设备上要求你安装或配置 **`dsh-trpg-desk`（v2.2.0）** 时，请先按下方 **「第 0 步 · 终端形态分流」** 选对载体，再从头到尾按步骤执行，不要跳步，也不要凭猜测写错 Profile。

---

## 给用户的一句话自动安装口令（PC / Mac / Linux DSH 插件版）

用户在新电脑的 DeepSeek Harness 中只需直接发送下面这句话：

```text
请帮我把 https://github.com/Zekon-Xu/dsh-trpg-desk.git 克隆到本地目录，完整阅读仓库里的 INSTALL_FOR_AI.md，自动识别我这台机器的 DeepSeek Harness 环境与 Profile，打包并安装跑团台（@local/dsh-trpg-desk v2.2.0）和星空 HUD（@local/starfield-hud v1.1.1）两个插件，完成后按清单自检并告诉我还需做什么。
```

*(若用户已在本地下载或解压本仓库文件夹，可直接对 AI 说：`请阅读当前目录下的 INSTALL_FOR_AI.md，严格按步骤帮我把两个插件安装到本机的 DeepSeek Harness 并完成自检。`)*

---

## Step 0 — 终端形态分流准则（AI 先读这一条！）

`dsh-trpg-desk v2.2.0` 采用 **三端四形态架构**，请根据用户当前设备形态选择正确方案：

1. **电脑端已安装 DeepSeek Harness（Windows / macOS / Linux 桌面客户端或 CLI 端）**：
   - 继续执行下文的 **Step 1 ~ Step 5**，自动打包并安装 `@local/dsh-trpg-desk@2.2.0` 与 `@local/starfield-hud@1.1.1` 双插件。
2. **手机端（Android 手机 / 平板）**：
   - **不要在第三方手机移植版 DSH 中折腾插件！** 手机移植版 DSH 处于封闭沙盒内，内核与插件兼容性受限。
   - 手机端统一直接安装本项目的 **独立正式签名 Android 应用 `dsh-trpg-desk-v2.2.0.apk`**（包名 `io.github.zekonxu.trpgdesk`）：从 `https://github.com/Zekon-Xu/dsh-trpg-desk/releases` 下载 `.apk` 安装即可（支持直连家里/公网跳板巨型服务端引擎，或手机本机直连 DeepSeek 官方 API 离线畅玩《云津问剑录》等 28 套内置剧本与纯文字世界大地图）。
3. **未安装 DeepSeek Harness 的电脑**：
   - 直接从 GitHub Releases 下载独立桌面版 **`dsh-trpg-desk-desktop-win-x64-v2.2.0.zip`** 解压运行 **`TRPGDesk.exe`**（或在仓库内执行 `node apps/desktop/scripts/build-desktop.mjs` / `node apps/desktop/local-host.mjs`），100% 免 DSH 即开即玩。

---

## Step 1 — 自动探测操作系统、DSH CLI 入口与目标 Profile

在为电脑端 DeepSeek Harness 安装插件前，AI **必须先探测两件事**：`dsh` CLI 可执行文件在哪、以及当前机器实际生效的 Profile 是哪一个。

### 1.1 定位 `dsh` CLI 可执行文件

- **Windows（桌面端 Electron / 全局 CLI）**
  按以下优先级依次检查（注意：**Windows 默认 `powershell.exe` 是 PowerShell 5.1，禁止使用 `&&` 或 `||` 连接命令**，请换行或用 `;` 并检查 `$LASTEXITCODE`）：
  1. 当前用户默认安装路径：
     `$env:LOCALAPPDATA\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd`
  2. 系统级安装路径：
     `$env:ProgramFiles\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd`
  3. 从正在运行的 `DeepSeek` 进程动态反推（适用于用户自定义了安装盘符/目录的情况）：
     ```powershell
     $procPath = Get-Process -Name "*DeepSeek*" -ErrorAction SilentlyContinue |
       Where-Object { $_.Path } |
       Select-Object -First 1 -ExpandProperty Path
     if ($procPath) {
       $exeDir = Split-Path -Parent $procPath
       $candidate = Join-Path $exeDir "resources\runtime\cli\bin\dsh.cmd"
       if (Test-Path $candidate) { $cli = $candidate }
     }
     ```
  4. 全局 CLI 兜底：`(Get-Command dsh -ErrorAction SilentlyContinue).Source`

- **macOS（桌面端 `.app` / 全局 CLI）**
  1. `/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh`
  2. `$HOME/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh`
  3. 全局 CLI 兜底：`command -v dsh`

- **Linux（桌面端 / Server / 全局 CLI）**
  1. `command -v dsh`
  2. `/opt/DeepSeek Harness/resources/runtime/cli/bin/dsh` 或 `/opt/deepseek-harness/resources/runtime/cli/bin/dsh`
  3. `/usr/local/bin/dsh` 或从正在运行的进程 `/proc/<pid>/exe` 所在目录查找 `resources/runtime/cli/bin/dsh`

### 1.2 探测 `~/.dsh/profiles/` 确定实际生效的 Profile

列出用户主目录下 `~/.dsh/profiles/`（Windows 为 `$HOME\.dsh\profiles\` 或 `$env:USERPROFILE\.dsh\profiles\`）中的所有子目录：

```powershell
# Windows PowerShell
Get-ChildItem "$HOME\.dsh\profiles" -Directory -ErrorAction SilentlyContinue | Select-Object Name, FullName
```

```bash
# macOS / Linux
ls -la "$HOME/.dsh/profiles"
```

**Profile 判定规则（极其重要）**：
1. **桌面客户端（Electron）环境**：只要用户使用的是 DeepSeek Harness 桌面窗口（进程中存在 Electron 桌面端或 `~/.dsh/profiles/desktop` 存在），目标 Profile **固定为 `desktop`**（即 `--profile desktop`）。
2. **纯 Web / 无头服务端（Headless CLI）环境**：机器上没有安装 Electron 桌面端，而是通过命令行 `dsh` 启动 Web 服务时，查看 `~/.dsh/profiles/` 下已有的含 `package.json` 的目录（通常为 `web`、`default` 或自定义名称，也可通过 `ps aux | grep dsh` 确认 `--profile` 参数），将目标设为该 Profile。
3. 如果机器同时运行桌面端和独立 Web 端（`profiles/desktop` 与 `profiles/web` 均存在且都有 `package.json`），优先安装到 `desktop`，并可询问用户或同时安装到 `web`。

---

## Step 2 — 必读避坑红线（切勿踩坑！）

1. **红线 1：在桌面端使用 `--profile web` 是完全空转（静默无效）！**
   - 在官方桌面客户端（Electron）上执行 `dsh plugin --profile web add ...` **不会报错**（它会自动新建一个闲置的 `profiles/web` 目录并装进去），但桌面端只读取 `desktop` profile，界面上什么都不会出现、控制台也不报错。桌面端**必须用 `--profile desktop`**。
2. **红线 2：`dsh --profile desktop --dump-config` 报错被拒是正常现象，不代表不能装插件！**
   - 执行 `dsh --profile desktop --dump-config` 会提示：`profile "desktop" is managed exclusively by the Electron application`。
   - **千万不要因此放弃或手改底层宿主文件！** 桌面端自带 CLI 的 `plugin` 子命令走的是 `manageDesktopProfile: true` 通道，只拦截 boot/dump，**完全允许 `dsh plugin --profile desktop add/remove`**。
3. **红线 3：兼容 DSH `0.3.x` 与 `0.4.x`，升级旧版（如 `1.1.0` / `1.2.0`）时须走 `plugin remove/add`！**
   - 两个插件均声明 `"engines": { "dsh": ">=0.3.0-rc.2 <0.5.0" }`，原生兼容 DSH `0.3.0-rc.2+` 与 `0.4.0-rc.1+`。
   - 升级时请先 `plugin remove` 移除旧包再用 `plugin add` 安装新 `.tgz`，切勿只手拷单个 `.js` 文件。
4. **红线 4：严禁触碰玩家已有存档目录 `~/.dsh/trpg-data/`！**
   - 跑团存档与偏好配置独立存放在 `~/.dsh/trpg-data/`（不在 `profiles/<profile>/node_modules` 内）。`v2.2.0` 引擎支持对旧版存档（包括进行中的《云津问剑录》存档）无损自动热升级（自动补充 14 节点世界大地图、6 大结局骨架与角色专属商店），安装或重装插件时**严禁删除或覆盖 `~/.dsh/trpg-data/`**。
5. **红线 5：Windows PowerShell 5.1 语法注意！**
   - CLI 路径含空格（`DeepSeek Harness`），必须用调用运算符 `& $cli ...` 执行；且不要使用 `&&`。

---

## Step 3 — 克隆、打包并安装 `v2.2.0` 双插件

通过 `node scripts/pack.mjs` 生成标准 `.tgz` 归档后再用**绝对路径**传给 `dsh plugin add`（若机器未装全局 `npm`，也可直接把 `packages/dsh-trpg-desk` 与 `packages/starfield-hud` 的绝对目录路径传给 `dsh plugin add`）。

### 3.1 Windows PowerShell 标准执行流程

```powershell
# 1. 设置探测到的 CLI 路径与目标 Profile（桌面端为 desktop）
$cli = "$env:LOCALAPPDATA\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd"
$profileName = "desktop"

# 2. 备份当前 profile 的 package.json
$profilePkg = "$HOME\.dsh\profiles\$profileName\package.json"
if (Test-Path $profilePkg) {
  $bakDir = Join-Path $env:TEMP ("dsh-profile-backup-" + (Get-Date -Format "yyyyMMdd-HHmmss"))
  New-Item -ItemType Directory -Path $bakDir -Force | Out-Null
  Copy-Item $profilePkg (Join-Path $bakDir "package.json.bak") -Force
  Write-Host "Backed up profile package.json to $bakDir"
}

# 3. 若尚未克隆仓库，克隆到临时或工作目录（如已在仓库目录内则跳过 git clone）
$workDir = Join-Path $env:TEMP "dsh-trpg-desk-install"
if (Test-Path $workDir) { Remove-Item -Recurse -Force $workDir }
git clone https://github.com/Zekon-Xu/dsh-trpg-desk.git $workDir

# 4. 打包 .tgz 安装包（同时自动完成仓库洁净度自检）
Push-Location $workDir
node scripts/pack.mjs
if ($LASTEXITCODE -ne 0) { Pop-Location; throw "pack.mjs failed" }
$trpgTgz = (Resolve-Path ".\dist\local-dsh-trpg-desk-2.2.0.tgz").Path
$hudTgz  = (Resolve-Path ".\dist\local-starfield-hud-1.1.1.tgz").Path
Pop-Location

# 5. 若之前装过旧版同名插件，先干净卸载
$existingContent = if (Test-Path $profilePkg) { Get-Content $profilePkg -Raw } else { "" }
if ($existingContent -match "@local/dsh-trpg-desk") {
  & $cli plugin --profile $profileName remove "@local/dsh-trpg-desk"
}
if ($existingContent -match "@local/starfield-hud") {
  & $cli plugin --profile $profileName remove "@local/starfield-hud"
}

# 6. 使用绝对路径安装 v2.2.0 跑团台与星空 HUD
& $cli plugin --profile $profileName add $trpgTgz
if ($LASTEXITCODE -ne 0) { throw "Failed to install @local/dsh-trpg-desk@2.2.0" }

& $cli plugin --profile $profileName add $hudTgz
if ($LASTEXITCODE -ne 0) { throw "Failed to install @local/starfield-hud@1.1.1" }
```

### 3.2 macOS / Linux (bash / zsh) 标准执行流程

```bash
# 1. 设置探测到的 CLI 路径与目标 Profile（macOS 桌面端示例；Linux CLI 模式请改为实际路径与 profile）
CLI="/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh"
if [ ! -x "$CLI" ]; then
  CLI="$(command -v dsh)"
fi
PROFILE_NAME="desktop"

# 2. 备份当前 profile 的 package.json
PROFILE_PKG="$HOME/.dsh/profiles/$PROFILE_NAME/package.json"
if [ -f "$PROFILE_PKG" ]; then
  BAK_DIR="/tmp/dsh-profile-backup-$(date +%Y%m%d-%H%M%S)"
  mkdir -p "$BAK_DIR"
  cp "$PROFILE_PKG" "$BAK_DIR/package.json.bak"
  echo "Backed up profile package.json to $BAK_DIR"
fi

# 3. 克隆并构建 v2.2.0 .tgz 包
WORK_DIR="/tmp/dsh-trpg-desk-install"
rm -rf "$WORK_DIR"
git clone https://github.com/Zekon-Xu/dsh-trpg-desk.git "$WORK_DIR"
(cd "$WORK_DIR" && node scripts/pack.mjs)

TRPG_TGZ="$WORK_DIR/dist/local-dsh-trpg-desk-2.2.0.tgz"
HUD_TGZ="$WORK_DIR/dist/local-starfield-hud-1.1.1.tgz"

# 4. 如已存在旧版同名插件则先移除
if [ -f "$PROFILE_PKG" ] && grep -q "@local/dsh-trpg-desk" "$PROFILE_PKG"; then
  "$CLI" plugin --profile "$PROFILE_NAME" remove "@local/dsh-trpg-desk" || true
fi
if [ -f "$PROFILE_PKG" ] && grep -q "@local/starfield-hud" "$PROFILE_PKG"; then
  "$CLI" plugin --profile "$PROFILE_NAME" remove "@local/starfield-hud" || true
fi

# 5. 安装两个插件
"$CLI" plugin --profile "$PROFILE_NAME" add "$TRPG_TGZ"
"$CLI" plugin --profile "$PROFILE_NAME" add "$HUD_TGZ"
```

---

## Step 4 — AI 安装后自动化自检清单（必须逐项核验）

命令执行完毕后，AI **必须按下面 4 项完成核验**：

### 核验 1：检查 `profiles/<profile>/package.json` 注册表
读取 `~/.dsh/profiles/<profile>/package.json`，确认：
- `dependencies` 中包含 `"@local/dsh-trpg-desk"`（`2.2.0`）与 `"@local/starfield-hud"`（`1.1.1`）；
- `dsh.profile.bundles` 数组中同时包含 `"@local/dsh-trpg-desk"` 与 `"@local/starfield-hud"`。

### 核验 2：检查 `node_modules` v2.2.0 巨型引擎 5 大模块与 ~11 MB 字体分片完整性
确认 `~/.dsh/profiles/<profile>/node_modules/` 下以下文件全部存在且非空：
- `@local/dsh-trpg-desk/index.js`、`client.js`、`model-config.js`、`cordis.patch.yml`
- `@local/dsh-trpg-desk/systems/director-config.js`
- `@local/dsh-trpg-desk/systems/items-economy-skills.js`
- `@local/dsh-trpg-desk/systems/world-presets.js`（28 套内置标准剧本库，含 #1 默认主推《云津问剑录》与 #22–#28 七大豪华桌游专场）
- `@local/dsh-trpg-desk/systems/traits-werewolf.js`（4,010 个初始词条与 12 大热插拔桌游/狼人杀模块引擎）
- `@local/dsh-trpg-desk/systems/world-map.js`（纯文字世界大地图、副本邀约判定与多视角平行旁白引擎）
- `@local/dsh-trpg-desk/fonts/maple-mono-cn-semi.bin`（**约 11 MB**，字节数 `> 10000000`）与 `maple-mono-cn-semi.meta.json`
- `@local/starfield-hud/index.js`、`client.js`、`cordis.patch.yml`

Windows PowerShell 一键核验脚本：
```powershell
$nm = "$HOME\.dsh\profiles\desktop\node_modules"
$required = @(
  "$nm\@local\dsh-trpg-desk\index.js",
  "$nm\@local\dsh-trpg-desk\client.js",
  "$nm\@local\dsh-trpg-desk\model-config.js",
  "$nm\@local\dsh-trpg-desk\systems\director-config.js",
  "$nm\@local\dsh-trpg-desk\systems\items-economy-skills.js",
  "$nm\@local\dsh-trpg-desk\systems\world-presets.js",
  "$nm\@local\dsh-trpg-desk\systems\traits-werewolf.js",
  "$nm\@local\dsh-trpg-desk\systems\world-map.js",
  "$nm\@local\dsh-trpg-desk\cordis.patch.yml",
  "$nm\@local\dsh-trpg-desk\fonts\maple-mono-cn-semi.bin",
  "$nm\@local\starfield-hud\index.js",
  "$nm\@local\starfield-hud\client.js"
)
foreach ($f in $required) {
  if (-not (Test-Path $f)) { throw "MISSING FILE: $f" }
}
$fontSize = (Get-Item "$nm\@local\dsh-trpg-desk\fonts\maple-mono-cn-semi.bin").Length
Write-Host "All v2.2.0 plugin files verified! Font slice binary size: $fontSize bytes"
```

### 核验 3：运行中宿主的本地 HTTP 路由探活（可选）
若当前机器上 DSH 正在运行，可动态查询 `127.0.0.1` 上由 `DeepSeek` 进程监听的端口并探活 `/dsh-trpg/presets` 或 `/dsh-trpg/campaigns`（重启前返回 `200`/`401` 或 `404` 均属正常，重启后全面就绪）。

### 核验 4：【必须明确告知用户】彻底退出系统托盘并重启客户端！

在向用户汇报安装成功时，**你必须在回复中醒目提醒用户执行以下重启操作**：

> **必须完全退出客户端（含系统托盘 / 菜单栏图标）再重新打开，按 `Ctrl+F5` 刷新无效！**
>
> DeepSeek Harness 桌面端在启动时一次性执行 `collectIndexInjections()` 采集前端注入清单。请右键右下角系统托盘图标选择 **退出 / Quit**（macOS 按 `Cmd + Q`），确认后台无残留进程后重新打开客户端。

---

## Step 5 — 重启后的 v2.2.0 快速上手指引（附带告诉用户）

1. **顶栏极速跑团模型配置（紧挨「回到对话」左侧，自动同步 `cordis.patch.yml`）**：
   - 打开左侧边栏剑形图标 **「跑团台」**，顶栏「回到对话」按钮正左侧即为 **`⚙ 模型配置`**——它会自动读取本机 DSH `cordis.patch.yml`（`llm-pi-ai` / `agent-default-model`，如 `DeepSeek-V4.1-Flash-1214`、`DeepSeek-V4.1-Flash`、`Kimi-K2.7-Code`、`Qwen3.8-27b`、`GLM-5.3-Flash` 等）并默认设为 **`⚡ 关闭深度思考（off）`**，点选行动秒出下一拍剧情；独立桌面端 `TRPGDesk.exe` 也会开箱自动复用本机 `.dsh` 模型配置，Web 与手机 APK 还支持一键粘贴导入 `cordis.patch.yml` 或实时拉取 `/v1/models`。
2. **28 套带时长标签的内置剧本（#1 默认旗舰《开局超豪华 S 级天赋，但怎么我剑谱是空白的？》+ #22–#28 七大豪华桌游专场）& 🗺 非线性双模文字大地图**：
   - 在 **「剧本库」** 中默认置顶推荐超豪华轻小说旗舰 **《开局超豪华 S 级天赋，但怎么我剑谱是空白的？》**（原《云津问剑录》六卷完整版，保留 `yunjin-wenjian` 存档兼容），全部 **28 套剧本** 均自带 **非线性双模纯文字世界大地图** 与 **`⏱ 游玩时长标签`**（支持 **⚡ 2～3h 速通竞技短局 + `🏆` 完赛第 1/2/3 名综合评分排行榜**、**🎬 3～5h 黄金单话剧场**、**🏛 多日长线战役** 与 **♾ 无限章节爽玩模式**）；并可随时热插拔开关 **12 大经典桌游规则模块**（狼人杀/血染钟楼/阿瓦隆/剧本杀/三国杀/CoC/D&D/构筑肉鸽/大富翁/德州梭哈/UNO/卡坦岛）与抽取 **4,010 个初始特殊词条**。
   - 打开 **「🗺 世界地图」** 已解锁地图看板可自由驱散迷雾、前往居住地休整、穿梭日常场所互动或向同伴发起 **「🤝 副本邀约组队判定（好感/信赖/霸气/分红）」**；进入副本后，「总览」在聚焦主视角之余还会同步呈现 **「📡 平行视角旁白 · 此时另一边……」** 展现留守队友的自主行动！随时支持一键 **`✏️ 重命名跑团`**、**`🗑 删除跑团`** 与 **`⏪ 撤回本幕场景`**。
   - 点击 **`「＋ 自定义新剧本（AI 自适应创造）」`** 可通过**点选推荐灵感词条 + 随机换一批 + 可选自由输入**零打字捏出专属世界观系统；并随时支持**一键删除跑团存档**、在「总览」**撤回本幕场景回退上一拍**及删除单条记录。
3. **13px 星空毛玻璃 `🎨 外观` 定制、角色专属受控商城、现场掷骰与多端联机**：
   - 面板默认采用契合 DSH 原生界面的 **`13px` 高密度无衬线排版 + 透出星空极光的毛玻璃背景**，点击顶栏 **`🎨 外观`** 可随时调节 `11px ~ 20px` 字号、4 套字体（含内置 Maple Mono CN / 宋刻衬线）与卡片通透度；
   - 在 **「总览」** 体验现场翻滚骰子动画、同伴援护与能力卡助推；在 **「商城/卡牌」** 切换**每位角色专属独立货架**（受回合冷却、游戏天数、得卡共鸣刷新与行商刷新令控制，拒绝无脑秒刷）及 54 张扑克/三大卡组；在 **「导演配置」** 自由调节突发事件权重、无限流/慢炖节奏、商店刷新规则、战争迷雾与生死复活法则；在 **「联机」** 页填入服务端地址（如 `203.0.113.10:19680` 或 `http://203.0.113.10/trpg-hub`）即可与电脑独立版、手机 APK 版或网页端好友跨端同桌跑团！
