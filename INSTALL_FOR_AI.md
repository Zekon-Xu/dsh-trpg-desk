# INSTALL_FOR_AI.md — AI 智能体全自动安装与排障手册

> **本文档专为 DeepSeek（及各类具备终端执行能力的 AI Agent）编写。**
> 当用户在任何一台新设备（Windows / macOS / Linux，无论是 DeepSeek Harness 桌面客户端还是 Web/Server CLI 模式）要求你安装本仓库插件时，请**从头到尾按本手册逐步执行**，不要跳步，也不要凭猜测写入错误 Profile。

---

## 给用户的一句话自动安装口令

用户在新设备上打开 DeepSeek Harness（或任意 Agent 终端），只需直接发送下面这句话：

```text
请帮我把 https://github.com/Zekon-Xu/dsh-trpg-desk.git 克隆到本地目录，完整阅读仓库里的 INSTALL_FOR_AI.md，自动识别我这台机器的 DeepSeek Harness 环境与 Profile，打包并安装跑团台（@local/dsh-trpg-desk）和星空 HUD（@local/starfield-hud）两个插件，完成后按清单自检并告诉我还需做什么。
```

*(若用户已经下载或解压了本仓库文件夹，可直接对 AI 说：`请阅读当前目录下的 INSTALL_FOR_AI.md，严格按步骤帮我把两个插件安装到本机的 DeepSeek Harness 并完成自检。`)*

---

## Step 1 — 自动探测操作系统、DSH CLI 入口与目标 Profile

在动手安装前，AI **必须先探测两件事**：`dsh` CLI 可执行文件在哪、以及当前机器实际使用的 Profile 是哪一个。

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

- **Linux / Android 移动端（桌面端 / Server / Termux / PRoot / 独立 APK 内置运行时）**
  1. `command -v dsh`
  2. `/opt/DeepSeek Harness/resources/runtime/cli/bin/dsh` 或 `/opt/deepseek-harness/resources/runtime/cli/bin/dsh`
  3. Termux 全局路径：`$PREFIX/bin/dsh`（即 `/data/data/com.termux/files/usr/bin/dsh`）
  4. 独立 APK 封装版（如 `DSHPort` / `DeepSeek-Harness-Android`）：检查沙盒内 `PATH`、`$HOME/../usr/bin/dsh`、或从运行中的 `node` / `dsh` 进程参数（`ps -ef | grep -i dsh`）定位 CLI 入口
  5. `/usr/local/bin/dsh` 或从正在运行的进程 `/proc/<pid>/exe` 所在目录查找 `resources/runtime/cli/bin/dsh`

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
1. **PC 桌面客户端（Windows / macOS / Linux Electron）环境**：只要用户使用的是 PC 端 DeepSeek Harness 桌面窗口（进程中存在 Electron 桌面端且 `~/.dsh/profiles/desktop` 存在），目标 Profile **固定为 `desktop`**（即 `--profile desktop`）。
2. **手机端移植版（Android APK / DSHPort / Termux / PRoot）与纯 Web / 无头服务端环境**：手机端移植版通常以内置 Node 宿主 + Android WebView（或手机浏览器）运行，**并非 PC Electron**，其 `~/.dsh/profiles/` 下实际使用的 Profile 通常为 **`web`** 或 **`default`**（请以 `ls "$HOME/.dsh/profiles"` 实际存在的含 `package.json` 的目录及 `ps` 进程中的 `--profile` 参数为准，切勿在没有 `desktop` profile 的手机环境中强传 `--profile desktop`！）。
3. 如果机器同时存在 `profiles/desktop` 与 `profiles/web` 且都有 `package.json`，确认当前正在运行的宿主进程属于哪一个（PC 桌面端优先装 `desktop`，也可同时安装到 `web`）。

---

## Step 2 — 必读避坑红线（切勿踩坑！）

1. **红线 1：在桌面端使用 `--profile web` 是完全空转（静默无效）！**
   - 许多早期教程写的是 `dsh plugin --profile web add ...`。在官方桌面客户端（Electron）上执行该命令**不会报错**（它会自动新建一个闲置的 `profiles/web` 目录并装进去），但桌面端只读取 `desktop` profile，结果界面上什么都不会出现、控制台也没有报错。桌面端**必须用 `--profile desktop`**。
2. **红线 2：`dsh --profile desktop --dump-config` 报错被拒是正常现象，不代表不能装插件！**
   - 执行 `dsh --profile desktop --dump-config`（或任何试图在外部 boot 桌面 profile 的命令）会报错：
     `profile "desktop" is managed exclusively by the Electron application`
   - **千万不要因此放弃或去手改底层文件！** 桌面端自带 CLI 的 `plugin` 子命令走的是 `manageDesktopProfile: true` 通道，只拦截 boot/dump，**不拦截 `dsh plugin --profile desktop add/remove`**。直接执行 `plugin` 子命令即可。
3. **红线 3：兼容 DSH `0.3.x` 与 `0.4.x`，升级旧版时须走 `plugin remove/add`，不要只覆盖单个 `.js`！**
   - 本仓库两个插件均声明 `"engines": { "dsh": ">=0.3.0-rc.2 <0.5.0" }`，原生兼容 DSH `0.3.0-rc.2+` 与 `0.4.0-rc.1+`。
   - DSH 启动时会校验插件目录里的 `package.json`。若目标 profile 之前装过旧版 `@local/starfield-hud`（例如仅兼容 0.3 的 `1.1.0`）或旧版跑团台，请先用 `plugin remove` 移除旧包再用 `plugin add` 装新包，切勿只手拷某个 `.js` 文件。
4. **红线 4：严禁触碰玩家已有存档目录 `~/.dsh/trpg-data/`！**
   - 跑团存档默认独立存放在 `~/.dsh/trpg-data/`（不在 `profiles/<profile>/node_modules` 内）。安装、重装或升级插件时，绝不要删除或清空 `~/.dsh/trpg-data/`。
5. **红线 5：Windows PowerShell 5.1 语法注意！**
   - CLI 路径中含有空格（`DeepSeek Harness`），在 PowerShell 中必须用调用运算符 `& $cli ...` 执行；且不要用 `&&` 串联命令。

---

## Step 3 — 克隆、打包并安装双插件

建议优先通过 `node scripts/pack.mjs` 生成标准 `.tgz` 归档后再用**绝对路径**喂给 `dsh plugin add`（若目标机器没有全局 `npm`，也可直接把 `packages/dsh-trpg-desk` 与 `packages/starfield-hud` 的绝对目录路径传给 `dsh plugin add`）。

### 3.1 Windows PowerShell 标准执行流程

```powershell
# 1. 设置探测到的 CLI 路径与目标 Profile（桌面端为 desktop）
$cli = "$env:LOCALAPPDATA\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd"
$profileName = "desktop"

# 2. 备份当前 profile 的 package.json（安全好习惯）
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
$trpgTgz = (Resolve-Path ".\dist\local-dsh-trpg-desk-1.2.0.tgz").Path
$hudTgz  = (Resolve-Path ".\dist\local-starfield-hud-1.1.1.tgz").Path
Pop-Location

# 5. 若之前装过旧版同名插件，先干净卸载（未装过时忽略错误即可）
$existingContent = if (Test-Path $profilePkg) { Get-Content $profilePkg -Raw } else { "" }
if ($existingContent -match "@local/dsh-trpg-desk") {
  & $cli plugin --profile $profileName remove "@local/dsh-trpg-desk"
}
if ($existingContent -match "@local/starfield-hud") {
  & $cli plugin --profile $profileName remove "@local/starfield-hud"
}

# 6. 使用绝对路径安装两个插件
& $cli plugin --profile $profileName add $trpgTgz
if ($LASTEXITCODE -ne 0) { throw "Failed to install @local/dsh-trpg-desk" }

& $cli plugin --profile $profileName add $hudTgz
if ($LASTEXITCODE -ne 0) { throw "Failed to install @local/starfield-hud" }
```

*(无 `npm` 环境的备选命令：如果第 4 步因系统未装全局 `npm` 无法打 `.tgz`，可直接执行 `& $cli plugin --profile $profileName add "$workDir\packages\dsh-trpg-desk"` 与 `& $cli plugin --profile $profileName add "$workDir\packages\starfield-hud"`。)*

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

# 3. 克隆并构建 .tgz 包
WORK_DIR="/tmp/dsh-trpg-desk-install"
rm -rf "$WORK_DIR"
git clone https://github.com/Zekon-Xu/dsh-trpg-desk.git "$WORK_DIR"
(cd "$WORK_DIR" && node scripts/pack.mjs)

TRPG_TGZ="$WORK_DIR/dist/local-dsh-trpg-desk-1.2.0.tgz"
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

命令执行完毕后，AI **不得只看退出码为 0 就宣布完成**，必须按下面 4 项完成核验：

### 核验 1：检查 `profiles/<profile>/package.json` 注册表
读取 `~/.dsh/profiles/<profile>/package.json`，确认：
- `dependencies` 中同时包含 `"@local/dsh-trpg-desk"` 与 `"@local/starfield-hud"`；
- `dsh.profile.bundles` 数组中同时包含 `"@local/dsh-trpg-desk"` 与 `"@local/starfield-hud"`。

### 核验 2：检查 `node_modules` 核心文件与 ~11 MB 字体分片完整性
确认 `~/.dsh/profiles/<profile>/node_modules/` 下以下文件真实存在且非空（缺字体文件会导致面板排版退化）：
- `@local/dsh-trpg-desk/index.js`
- `@local/dsh-trpg-desk/client.js`
- `@local/dsh-trpg-desk/cordis.patch.yml`
- `@local/dsh-trpg-desk/fonts/maple-mono-cn-semi.bin`（**文件大小约为 11 MB**，字节数应 `> 10000000`）
- `@local/dsh-trpg-desk/fonts/maple-mono-cn-semi.meta.json`
- `@local/starfield-hud/index.js`、`@local/starfield-hud/client.js`、`@local/starfield-hud/cordis.patch.yml`

Windows PowerShell 一键核验脚本：
```powershell
$nm = "$HOME\.dsh\profiles\desktop\node_modules"
$required = @(
  "$nm\@local\dsh-trpg-desk\index.js",
  "$nm\@local\dsh-trpg-desk\client.js",
  "$nm\@local\dsh-trpg-desk\cordis.patch.yml",
  "$nm\@local\dsh-trpg-desk\fonts\maple-mono-cn-semi.bin",
  "$nm\@local\dsh-trpg-desk\fonts\maple-mono-cn-semi.meta.json",
  "$nm\@local\starfield-hud\index.js",
  "$nm\@local\starfield-hud\client.js",
  "$nm\@local\starfield-hud\cordis.patch.yml"
)
foreach ($f in $required) {
  if (-not (Test-Path $f)) { throw "MISSING FILE: $f" }
}
$fontSize = (Get-Item "$nm\@local\dsh-trpg-desk\fonts\maple-mono-cn-semi.bin").Length
Write-Host "All plugin files verified! Font slice binary size: $fontSize bytes"
```

### 核验 3：运行中宿主的本地 HTTP 路由探活（可选）
如果当前机器上 DSH 正在运行，可动态查询 `127.0.0.1` 上由 `DeepSeek` 进程监听的本地端口（每次重启端口都会变化，切勿写死端口号）并探活 `/dsh-trpg/campaigns`：

```powershell
# Windows PowerShell 动态查端口探活
$port = (Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
  Where-Object {
    $_.LocalAddress -eq "127.0.0.1" -and
    (Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue).ProcessName -like "*DeepSeek*"
  } | Select-Object -First 1).LocalPort
if ($port) {
  curl.exe -s -o NUL -w "HTTP %{http_code} on 127.0.0.1:$port/dsh-trpg/campaigns`n" "http://127.0.0.1:$port/dsh-trpg/campaigns"
}
```

- 返回 **`200`**（或 **`401`** 同源/鉴权拦截）：说明宿主后端路由已经热挂载成功！此时只差重启客户端让前端页面注入 `client.js`。
- 返回 **`404`**：在**尚未重启客户端**前属于正常情况，完全退出并重开 DSH 后即会变为 `200`。

### 核验 4：【必须明确告知用户】彻底退出系统托盘并重启客户端！

在向用户汇报安装成功时，**你必须在回复中醒目提醒用户执行以下重启操作**：

> **必须完全退出客户端（含系统托盘 / 菜单栏图标）再重新打开，按 `Ctrl+F5` 刷新无效！**
>
> **原因**：DeepSeek Harness 桌面端在进程启动时一次性执行 `collectIndexInjections()` 采集前端注入清单并通过 IPC 传给渲染层。插件晚于本次启动安装时，渲染层拿到的仍是旧清单，仅刷新页面不会注入新插件脚本。
> - **Windows**：右键右下角系统托盘里的 DeepSeek Harness 图标 -> 选择 **退出 / Quit**（确认后台无残留进程），再重新启动客户端。
> - **macOS**：按 `Cmd + Q` 或从顶部菜单栏完全退出应用，再重新打开。
> - **Linux / Web Server 模式**：重启 `dsh` 服务端进程并刷新浏览器页面。

---

## 手机端移植版 DSH（Android APK / DSHPort / Termux / PRoot）专项适配与安装指南

本仓库双插件已针对移动端移植版 DeepSeek Harness 做过深度兼容优化：
- **100% 纯 JS 零 `node-gyp` 原生依赖**：不含任何 C/C++ 编译扩展，无需 NDK / Python / clang，在 Android arm64 Bionic、Termux 与 PRoot 容器中直接安装即用。
- **Android 沙盒与 FUSE 文件系统兼容**：彻底规避在 Android Bionic/FUSE 上会报 `EPERM`/`ENOSYS` 的硬链接操作，所有 JSON 原子写入内置 `copyFileSync + unlinkSync` 安全回退；存档目录按 `config.statePath` -> `DSH_TRPG_DATA_DIR` -> `DSH_HOME/trpg-data` -> `~/.dsh/trpg-data` 解析，并在 `$HOME` 只读受限时自动回退到可写数据目录。
- **移动端竖屏触控与 WebView 深度适配**：支持 360px–430px 手机竖屏可横向滑动的 8 标签栏（44px 触控热区）、单列自适应卡片与 4 步向导、`16px` 输入框防自动缩放、底部手势条安全区 `safe-area-inset-bottom`、Android WebView 本地请求同源识别、非 HTTPS 剪贴板复制回退，以及 Starfield HUD 移动端 GPU 轻量化渲染。

当 AI 运行在手机端环境（或协助手机用户安装）时，请按对应的移植形态执行：

### 形态 A：独立 APK 封装版（如 `DSHPort` / `DeepSeek-Harness-Android` 内置 Node + WebView）

1. **方式 1 —— 在手机 DSH 内由 AI 直接调 CLI 安装**：
   - 先执行 `ls -la "${DSH_HOME:-$HOME/.dsh}/profiles"` 查看当前 APK 实际使用的 Profile（手机 APK 封装版多为 **`web`** 或 **`default`**，而非 `desktop`）。
   - 若沙盒内具备 `git`，克隆仓库后可直接用**插件源码目录**安装（无需依赖全局 `npm pack`）：
     ```sh
     PROFILE_BASE="${DSH_HOME:-$HOME/.dsh}/profiles"
     PROFILE_NAME="$(ls "$PROFILE_BASE" | head -n 1)"
     WORK_DIR="${TMPDIR:-/tmp}/dsh-trpg-desk-install"
     rm -rf "$WORK_DIR"
     git clone https://github.com/Zekon-Xu/dsh-trpg-desk.git "$WORK_DIR"

     dsh plugin --profile "$PROFILE_NAME" add "$WORK_DIR/packages/dsh-trpg-desk"
     dsh plugin --profile "$PROFILE_NAME" add "$WORK_DIR/packages/starfield-hud"
     ```
2. **方式 2 —— 手机图形界面导入 `.tgz` 离线包（无 `git` 沙盒环境推荐）**：
   - 在任意电脑或 Termux 中执行 `npm run pack:bundles`，将生成的 `dist/local-dsh-trpg-desk-1.2.0.tgz` 与 `dist/local-starfield-hud-1.1.1.tgz` 发送到手机本地存储（如 `Download/` 目录）；
   - 打开手机 DSH 的 **Plugins（插件）** 页面 -> 选择从本地文件安装 bundle -> 依次选中两个 `.tgz` 文件并确认启用。
3. **重启 App / 重拉内置引擎（必做）**：
   - Android WebView 同样只在宿主引擎启动时采集一次前端注入清单。安装完成后，**必须在手机最近任务列表彻底划掉该 App（或点击封装壳提供的「重启引擎 / 重启服务」按钮）再重新打开**，侧边栏才会出现「跑团台」与星空 HUD！

### 形态 B：Termux（Android Bionic 补丁层）与 PRoot Linux 容器版

在 Termux 原生环境或 `proot-distro`（Ubuntu / Debian / Alpine）容器内，插件无需任何原生编译，直接执行：

```bash
# 1. 自动识别 Termux / PRoot 中当前存在的 DSH Profile（通常为 web 或 default）
DSH_BASE="${DSH_HOME:-$HOME/.dsh}"
PROFILE_NAME="web"
if [ -d "$DSH_BASE/profiles" ]; then
  DETECTED="$(ls "$DSH_BASE/profiles" | head -n 1)"
  if [ -n "$DETECTED" ]; then PROFILE_NAME="$DETECTED"; fi
fi
echo "Target DSH profile: $PROFILE_NAME"

# 2. 克隆仓库并打包（若未装 npm，可直接把 packages/* 目录传给 dsh plugin add）
WORK_DIR="${TMPDIR:-$HOME/tmp}/dsh-trpg-desk-install"
mkdir -p "$(dirname "$WORK_DIR")"
rm -rf "$WORK_DIR"
git clone https://github.com/Zekon-Xu/dsh-trpg-desk.git "$WORK_DIR"

if command -v npm >/dev/null 2>&1; then
  (cd "$WORK_DIR" && node scripts/pack.mjs)
  dsh plugin --profile "$PROFILE_NAME" add "$WORK_DIR/dist/local-dsh-trpg-desk-1.2.0.tgz"
  dsh plugin --profile "$PROFILE_NAME" add "$WORK_DIR/dist/local-starfield-hud-1.1.1.tgz"
else
  dsh plugin --profile "$PROFILE_NAME" add "$WORK_DIR/packages/dsh-trpg-desk"
  dsh plugin --profile "$PROFILE_NAME" add "$WORK_DIR/packages/starfield-hud"
fi
```

- **自定义存档位置（可选）**：若希望把跑团存档放在手机共享存储或指定持久化目录，可在启动 `dsh` 前导出环境变量：
  `export DSH_TRPG_DATA_DIR="$HOME/.dsh/trpg-data"`
- 安装并核验 `node_modules/@local/dsh-trpg-desk/fonts/maple-mono-cn-semi.bin`（~11 MB）存在后，**重启 Termux/PRoot 中的 `dsh` 进程并刷新手机浏览器页面**即可生效。

### 形态 C：免安装 DSH 的手机浏览器触屏参团模式

如果手机用户只是作为队友参加多人跑团，**手机上完全不需要安装 DSH 或任何插件**：
- 直接用手机浏览器（Safari / Chrome / Edge 等）打开房主分享的联机服务端地址，例如 `http://203.0.113.10:19680/?room=ABC123`（或 `http://203.0.113.10/trpg-hub/?room=ABC123`）；
- 输入昵称即可在专门适配手机竖屏触控的**网页联机跑团台**中认领/创建角色卡、滑动切换 7 大视图并实时点选每拍行动！

---

## Step 5 — 重启后的快速上手指引（附带告诉用户）

客户端重新打开后，用户可以立即验证并开始游玩：

1. **确认外观生效**：
   - 左侧边栏出现剑形图标 **「跑团台」**；
   - 深色模式下，窗口背景呈现 **Starfield HUD** 深空极光、慢速扫光与底部光轨效果。
2. **单人开新团（4 步交互式向导）**：
   - 点击左侧 **「跑团台」**，若本地尚无存档会自动弹出 **4 步创团向导**（也可随时点面板顶部「向导创团 / 新建团」）：依次选择 **题材世界观 -> 规则与数值条模板 -> 主角建卡方式 -> 叙事基调**，完成后一键唤醒 AI GM（或点击「复制开场口令」粘贴到新会话）即可开跑！
3. **加入或主持多人联机**：
   - 在「跑团台」面板切换到 **「联机」** 标签页，输入联机服务器地址（例如 `203.0.113.10:19680` 或 `http://203.0.113.10/trpg-hub`）与昵称，点击 **「测试并连接」**：
     - **作为队友参团**：输入房主分享的 **6 位房间码** 加入房间，认领角色或现场新建角色卡即可在「总览」同步投票行动；
     - **作为房主开房**：点击「把当前团开成联机房」，直接用房主本机 DSH 会话担任全队 AI GM（服务端无需配置任何额外大模型 API Key）。
