# DSH TRPG Desk (`dsh-trpg-desk`)

面向 **DeepSeek Harness (DSH)** 的开源持久化 AI 跑团桌面套件、深空极光 HUD 主题与零第三方依赖的多人联机房间同步服务。

让你的 DSH 客户端变身完整的单人 / 多人跑团工作台：支持 **4 步交互式向导从零创团**、**跨会话 JSON 持久存档**、**7 大跑团视图 + 面板点选（单选/复选/自由行动）**，以及 **由房主本机 DSH 担任 AI GM（服务端零额外大模型 API Key）的多人联机与浏览器免安装参团**。

---

## 一句话让 DeepSeek 自动安装（换机 / 新设备推荐）

换到任何一台装有 DeepSeek Harness 的新电脑（Windows / macOS / Linux）时，无需手动查路径，直接把下面这句话复制发给 **DeepSeek**，它会根据仓库内的 [`INSTALL_FOR_AI.md`](./INSTALL_FOR_AI.md) 自动探测环境、避开所有 Profile 陷阱并完成安装与自检：

```text
请帮我把 https://github.com/Zekon-Xu/dsh-trpg-desk.git 克隆到本地目录，完整阅读仓库里的 INSTALL_FOR_AI.md，自动识别我这台机器的 DeepSeek Harness 环境与 Profile，打包并安装跑团台（@local/dsh-trpg-desk）和星空 HUD（@local/starfield-hud）两个插件，完成后按清单自检并告诉我还需做什么。
```

> 若你已经把本仓库下载或解压到了本地，也可以直接对 DeepSeek 说：
> `请阅读当前目录下的 INSTALL_FOR_AI.md，严格按步骤帮我把两个插件安装到本机的 DeepSeek Harness 并完成自检。`
>
> *(注：插件安装完成后，桌面端需**右键系统托盘图标完全退出并重开客户端**方可加载新前端模块，详见下文或 [`INSTALL_FOR_AI.md`](./INSTALL_FOR_AI.md)。)*

---

## 组件一览

本仓库包含三个协同工作、也可按需独立使用的核心模块：

| 模块 | 版本 | 路径 | 说明 |
| --- | --- | --- | --- |
| **`@local/dsh-trpg-desk`** | `1.2.0` | `packages/dsh-trpg-desk/` | **AI-GM 持久化跑团台插件**：多团目录管理、4 步交互式创团向导、7 大跑团视图（总览 / 主角卡 / 同队 / 线索簿 / 选择记录 / 战报 / 骰点）、面板行动点选与排队、按需分片加载的 Maple Mono CN SemiBold 字体、AI GM 三大工具（`trpg_status` / `trpg_roll` / `trpg_update`）以及房主驱动的多人联机客户端。 |
| **`@local/starfield-hud`** | `1.1.1` | `packages/starfield-hud/` | **深空极光科幻 HUD 主题插件**：为 DSH 提供深空（Deep-Space）与离子亮色（Ion-Light）双套配色、极光漂移、慢速扫光与底部流动光轨特效，可在插件页随时独立开关。 |
| **`dsh-trpg-server`** | `1.2.0` | `server/` | **零依赖多人联机同步中心 + Web 管理台 + 浏览器跑团台**：纯 Node.js 标准库实现（含原生 RFC 6455 WebSocket），无需 `npm install`；内置服务端管理控制台（房间监控、回合模式、强制结算、存档快照与 JSON 导入/导出）及免安装网页跑团台（未安装 DSH 的朋友打开链接即可认领角色、看 7 大视图并投票行动）。 |

---

## 版本兼容性

- **DeepSeek Harness (DSH)**：同时兼容 **`0.3.x`**（`>= 0.3.0-rc.2`）与 **`0.4.x`**（`0.4.0-rc.1` 及以上版本）。两个插件均声明 `"engines": { "dsh": ">=0.3.0-rc.2 <0.5.0" }`。
- **全平台与手机移植版支持**：完整支持 **Windows / macOS / Linux** 桌面与服务端，并专项适配 **手机端移植版 DSH**（Android 独立 APK 封装如 `DSHPort` / WebView、Termux Bionic 补丁层、PRoot Linux 容器及手机浏览器竖屏触控 UI；纯 JS 零 `node-gyp` 原生依赖）。
- **Node.js**：`>= 20.0.0`（推荐 Node.js 20 LTS 或 22 LTS）。
- **默认本地存档位置**：默认 `~/.dsh/trpg-data/`（支持通过环境变量 `DSH_TRPG_DATA_DIR` 或 `DSH_HOME` 自定义路径，并在受限 Android 沙盒下自动回退至可写目录）。插件升级或卸载不会删除玩家存档；每次写入自动生成 `.bak` 备份。

---

## 安装指南

### 1. 打包 `.tgz` 本地安装归档

在仓库根目录执行打包命令（会先自动运行 `audit:clean` 洁净度检查，随后将两个插件打包至 `dist/` 并输出 SHA-256 校验和）：

```bash
npm run pack:bundles
```

生成的安装包位于 `dist/`：
- `dist/local-dsh-trpg-desk-1.2.0.tgz`
- `dist/local-starfield-hud-1.1.1.tgz`

你可以直接在 DSH 的 **Plugins（插件）** 页面点击「安装本地插件 / 安装本地 bundle」，依次选择上述两个 `.tgz` 文件（或分别指向 `packages/dsh-trpg-desk` 与 `packages/starfield-hud` 目录），确认两者均处于「已启用」状态后重启客户端。

### 2. 使用 DSH 桌面端 CLI 安装（Electron 桌面客户端推荐）

DSH 官方桌面端固定读取 **`desktop` profile**（注意：桌面端不读取 `web` profile）。使用客户端内置的 `dsh` CLI 可一键完成安装或升级：

```powershell
# Windows PowerShell 示例（自动定位当前用户安装目录）
$cli = "$env:LOCALAPPDATA\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd"

# 方式 A：从构建好的 .tgz 包安装
& $cli plugin --profile desktop add ".\dist\local-dsh-trpg-desk-1.2.0.tgz"
& $cli plugin --profile desktop add ".\dist\local-starfield-hud-1.1.1.tgz"

# 方式 B：或直接从源码目录安装
# & $cli plugin --profile desktop add ".\packages\dsh-trpg-desk"
# & $cli plugin --profile desktop add ".\packages\starfield-hud"
```

> **重要：安装后必须完全退出客户端（含系统托盘）再重新打开！**
>
> DSH 桌面端宿主在启动阶段一次性采集前端注入脚本（`collectIndexInjections`）。刚装完插件时仅按 `Ctrl+F5` 刷新窗口不会加载新注入的前端模块，请右键系统托盘图标**完全退出** DeepSeek Harness，再重新启动。
>
> 重启后，左侧边栏会出现剑形图标 **「跑团台」**，深色模式下界面呈现深空极光 HUD 主题。

如需卸载插件（存档文件仍安全保留在 `~/.dsh/trpg-data/`）：

```powershell
& $cli plugin --profile desktop remove @local/dsh-trpg-desk
& $cli plugin --profile desktop remove @local/starfield-hud
```

### 3. 手机端移植版 DSH 安装（Android APK / DSHPort / Termux / PRoot）

两个插件均为 **100% 纯 JS 零 `node-gyp` 原生依赖**，已内置 Android Bionic/FUSE 文件系统原子写兼容、沙盒目录回退、WebView 同源/剪贴板兼容、竖屏横向滑动标签栏（44px 触控热区 + 底部安全区）及 Starfield HUD 移动端 GPU 轻量化模式（完整自动化脚本见 [`INSTALL_FOR_AI.md`](./INSTALL_FOR_AI.md)）：

- **独立 APK 封装版（如 `DSHPort` / Android WebView 内置 arm64 运行时）**：
  - **界面导包**：将 `npm run pack:bundles` 生成的两个 `dist/*.tgz` 传到手机存储，在手机 DSH 的 **Plugins** 页面选择本地 `.tgz` 安装；
  - **内置 CLI 安装**：手机端移植版通常使用 `web` 或 `default` profile（先查 `ls ~/.dsh/profiles`），可直接让手机端 DeepSeek 按 [`INSTALL_FOR_AI.md`](./INSTALL_FOR_AI.md) 执行 `dsh plugin --profile <profile> add`；
  - **重启生效**：装完后请在手机多任务界面**彻底划掉重启 App（或点击「重启引擎」）**，以刷新 WebView 启动期前端注入。
- **Termux（Bionic 补丁层）与 PRoot Linux 容器版**：无需任何编译工具链，直接克隆仓库并对检测到的 profile（多为 `web`）执行 `dsh plugin --profile web add ./packages/dsh-trpg-desk` 与 `./packages/starfield-hud`（支持 `DSH_TRPG_DATA_DIR` / `DSH_HOME` 自定义存档目录），重启 `dsh` 服务并刷新手机浏览器即可。
- **免装 DSH 的手机浏览器参团**：如果只是作为队友联机参团，手机无需安装 DSH，直接用手机浏览器访问联机服务端 `http://<IP>:19680/?room=<房间码>` 即可触屏建卡、浏览 7 大视图并投票行动。

---

## 如何用插件内向导从零创建自己的剧本

本套件不包含任何写死的私人故事存档。首次打开左侧边栏 **「跑团台」**（或随时点击面板顶部的 **「向导创团 / 新建团」** 按钮），即可通过 **4 步交互式创团向导** 在一分钟内搭建属于你的原创跑团：

### 第 1 步：题材与世界观
- 一键套用预设题材骨架：**奇幻冒险**、**赛博都市**、**悬疑调查**、**仙侠江湖**、**太空歌剧** 或 **自定义**。
- 填写**跑团标题**（例如《雾港夜航》）、**开篇话名**（例如 `第一话 · 潮声与钟塔`）以及**世界观引子（Premise）**。

### 第 2 步：规则与数值模板
根据你想玩的轻重度自由选择裁定框架（自动写入 `campaign.edition` 与 `flags.rulesTemplate`）：
- **纯叙事无数值（Pure Narrative）**：聚焦剧情演绎、线索推理与人物抉择，不设复杂数值计算。
- **D20 轻检定（D20 Light Check）**：采用经典的 `1d20 + 修正 vs DC` 检定（自然 20 必成 / 自然 1 必败，支持优势与劣势）及双核心资源槽。
- **自定义属性与资源条（Custom Stat Bars）**：自由定义并编辑角色属性与资源条名称（例如 `生命 / 理智 / 灵力 / 信用点 / 热度`），适配克系调查、赛博潜行或修真养成等任意规则。

### 第 3 步：主角与同伴建卡方式
- **由 AI GM 开场互动建卡**：先以空白角色卡起步，开场后与 AI 主持人边聊边捏人，由 AI 调用 `trpg_update(action="character", create=true)` 落盘建卡。
- **现在先填主角名 / 身份 / 初始特质**：直接在向导里输入主角姓名、职业/身份、流派/出身与性格特质，创团瞬间即预填好主角卡。

### 第 4 步：叙事基调与约定
- 勾选或填写叙事风格标签、推进节奏与内容边界（写入 `campaign.storyDirection`，持久注入 AI GM 的系统提示词）。
- 若你已连接多人联机服务器，可在此步直接勾选 **「建好后同时开启联机房间」**。

### 唤醒 AI GM 与日常游玩操作

1. **自动开场 / 复制开场口令**：
   - 点击完成创团后，若当前已有活跃的 DSH 对话会话，插件会自动发送结构化的 `【跑团台 · 新团开场向导】` 消息唤醒 AI GM，引导其建立/完善主角卡并写出第一幕场景。
   - 若尚未打开对话会话，界面会弹出 **「复制开场口令」** 按钮——新开一个 DSH 对话并粘贴发送，AI GM 即可立即接管主持。
2. **在「总览」面板点选行动**：
   - 每一拍场景不仅展示前情与当前局面（`scene.context`），还会为最多 **7 个行动选项** 逐条附上心理依据或线索提示（`scene.choiceContexts`）。
   - **单选轮（`single`）**：点击任意选项直接提交。
   - **复选轮（`multiple`）**：勾选多项行动后点击「说出口」一并提交。
   - **自由行动输入**：选项下方常驻自定义输入框，既可单独描写任意天马行空的行动，也可与勾选项组合提交。
3. **即时刷新与点选排队**：
   - 提交后焦点留在跑团台面板（不强行切走视图），选择先记入 `choiceHistory`，同时把 `【跑团台 · 玩家点选】` 送入对话。AI GM 会**优先更新下一拍 `scene`** 让面板第一时间刷新出新剧情与新选项，随后再补记战报、线索与人物状态；即使 GM 仍在收尾，你也可以继续点选，操作会自动安全排队。
4. **跨会话无缝续玩**：
   - 跑团数据全部落在本地 JSON 存档中，不依赖单一聊天上下文。任何时候新开 DSH 会话，只需点击面板右上角 **「复制续玩口令」**（或直接对 AI 说 `"继续跑团，读取存档"`），AI GM 就会调用 `trpg_status` 精准接上进度。

---

## 多人联机与 Web 管理台部署指南

### 架构设计：Host-GM 零额外 API Key 联机

`dsh-trpg-desk` 采用 **房主客户端驱动（Host-GM）** 架构：
- **服务端零大模型成本、零第三方依赖**：`dsh-trpg-server` 只做房间状态权威同步、角色认领、小队行动聚合与 WebSocket 实时广播，不需要配置任何 LLM API Key。
- **跨端混合组队**：房主使用 DSH 客户端主持；队友既可以用自己的 **DSH 跑团台插件** 加入，也可以不装任何软件、直接用手机或电脑浏览器打开 **网页联机跑团台** 参团。
- **两种回合推进模式**：
  - **全员表态后开拍（`all-ready`）**：所有在线且已认领角色的成员均提交本拍行动后（或房主点击「立即结算本拍」），服务端自动打包 `turn_dispatched` 推送给房主 DSH，唤醒房主本地 AI GM 统一裁定全队行动。
  - **单人即点即推（`instant`）**：任意成员提交行动即刻触发一拍推进，适合自由探索或快节奏对戏。

```mermaid
flowchart LR
  subgraph Clients["玩家与主持人终端"]
    Host["房主 DSH 客户端 (本地 AI GM · 零额外 API Key)"]
    Peer["队友 DSH 客户端 (@local/dsh-trpg-desk)"]
    WebUI["浏览器玩家与管理员 (网页跑团台 & Web 管理台)"]
  end

  subgraph Edge["公网跳板机 (可选)"]
    Nginx["Nginx 反向代理 (如 203.0.113.10:19680 或 :80/trpg-hub/)"]
  end

  subgraph Backend["应用服务器"]
    Hub["dsh-trpg-server (如 192.0.2.10:19680 · REST + WebSocket)"]
    Store[("JSON 房间存档与快照 (server/data/)")]
  end

  Host <-->|"REST + WS (接收小队批次 / 回写新存档)"| Nginx
  Peer <-->|"REST + WS (认领角色 / 提交行动)"| Nginx
  WebUI <-->|"HTTP + WS (网页参团 / 房间管理)"| Nginx
  Nginx <-->|"HTTP/1.1 + WebSocket Upgrade"| Hub
  Host -.->|"局域网直连 (可选)"| Hub
  Peer -.->|"局域网直连 (可选)"| Hub
  Hub --> Store
```

### 1. 启动后端同步服务 (`server/index.js`)

服务端仅使用 Node.js 内置模块，拷贝 `server/` 目录到任何装有 Node.js 20+ 的机器即可直接启动：

```bash
# 在仓库根目录直接启动（默认监听 0.0.0.0:19680）
npm run start:server

# 或指定环境变量直接运行
PORT=19680 HOST=0.0.0.0 DATA_DIR=./server/data ADMIN_PIN=your-secret-pin node server/index.js
```

支持的环境变量：

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `19680` | HTTP 与 WebSocket 共用的监听端口 |
| `HOST` | `0.0.0.0` | 监听网卡地址 |
| `DATA_DIR` | `./data`（相对服务目录或指定路径） | 房间存档（`rooms/`）与快照备份（`backups/`）持久化目录 |
| `ADMIN_PIN` | 空（可选） | Web 管理控制台的管理员口令（请求头 `x-admin-pin`）；留空时内网可直接管理或由各房主凭自身 Token 管理 |

#### 使用 `systemd` 守护进程部署（Linux 生产环境）

仓库内置了部署模板 `server/deploy/dsh-trpg-server.service`：

```bash
# 1. 部署服务端文件并创建数据目录
sudo mkdir -p /opt/dsh-trpg-server/data
sudo cp -r server/* /opt/dsh-trpg-server/

# 2. 安装并启用 systemd 服务（按需修改模板中的 Node 路径或 ADMIN_PIN）
sudo cp /opt/dsh-trpg-server/deploy/dsh-trpg-server.service /etc/systemd/system/dsh-trpg-server.service
sudo systemctl daemon-reload
sudo systemctl enable --now dsh-trpg-server

# 3. 探活验证
curl -s http://127.0.0.1:19680/api/health
```

### 2. 配置可选的 Nginx 反向代理（HTTP + WebSocket）

若后端运行在内网主机（例如 `192.0.2.10:19680`），而公网玩家通过跳板机（例如 `203.0.113.10`）接入，可参考 `server/deploy/nginx-relay.conf.example` 配置 Nginx，支持**独立端口直通**与**子路径反代（`/trpg-hub/`）**两种方式：

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

# 方式 A：独立端口转发（例如 203.0.113.10:19680 -> 192.0.2.10:19680）
server {
    listen 19680;
    server_name _;

    location / {
        proxy_pass http://192.0.2.10:19680;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }
}

# 方式 B：复用 80/443 端口的 /trpg-hub/ 子路径（当云安全组未开放 19680 端口时开箱即用）
# dsh-trpg-server 原生支持剥离 /trpg-hub 前缀，前端自动使用相对路径适配：
# location /trpg-hub/ {
#     proxy_pass http://192.0.2.10:19680/trpg-hub/;
#     proxy_http_version 1.1;
#     proxy_set_header Upgrade $http_upgrade;
#     proxy_set_header Connection $connection_upgrade;
#     proxy_set_header Host $host;
#     proxy_read_timeout 3600s;
# }
```

校验并重载 Nginx：

```bash
sudo nginx -t && sudo systemctl reload nginx
```

### 3. 使用浏览器 Web 管理控制台与网页跑团台

在浏览器打开 `http://203.0.113.10:19680`（或子路径 `http://203.0.113.10/trpg-hub/`）：

- **管理控制台（Admin Console）**：
  - 实时查看服务运行状态、在线时长、活跃房间数与在线人数；
  - 新建房间、一键复制 **`IP:Port + 房间码`** 或 **网页参团直链**；
  - 查看房间在线成员与角色认领情况，支持**切换回合模式（全员表态 / 即点即推）**、**强制结算当前拍**、**移交房主**、**踢出成员**与**关闭房间**；
  - **存档备份与迁移**：一键创建服务端时间戳快照（`Backup`）、将任意房间完整存档导出为 JSON（`Export`），或将本地/旧房间的 JSON 存档导入恢复成联机房间（`Import`）。
- **网页联机跑团台（Browser Play Table）**：
  - 将 `http://203.0.113.10:19680/?room=<6位房间码>` 发给队友，无需安装 DSH，输入昵称（及可选房间 PIN）即可在网页端**认领角色或现场新建角色卡**、实时浏览 **7 大跑团视图**、查看队友 `已表态 / 思考中` 状态并提交每拍行动。
- **紧凑嵌入模式（`?embed=1`）**：
  - 在 URL 后附加 `?embed=1`（例如 `http://203.0.113.10:19680/?embed=1` 或 `?embed=1&room=ABC123`）可启用紧凑无框视图，方便在 DSH 插件内联预览或嵌入自建导航门户。

### 4. DSH 客户端联机操作步骤

1. 在 DSH 左侧打开 **「跑团台」**，切换到 **「联机」** 页签。
2. 输入服务端地址（支持 `203.0.113.10:19680`、`192.0.2.10:19680` 或完整 URL `http://203.0.113.10/trpg-hub`）和你的昵称，点击 **「测试并连接」**。
3. **房主开房**：切换到想要主持的本地跑团，点击 **「把当前团开成联机房」**（可设房间 PIN 与回合模式），复制生成的 **6 位大写房间码** 发给队友，并保持一个打开的 DSH 聊天会话用于接收小队行动。
4. **队友加房**：队友在各自 DSH 插件的「联机」页（或浏览器网页端）填入同一服务端地址与 **6 位房间码** 加入房间，认领现有同队角色或直接创建新角色卡。
5. **开始跑团**：全队在「总览」视图点选选项或输入自定义行动；每当一拍结算派发，房主 DSH 会自动收到 `【跑团台 · 联机小队行动】` 汇总提示，AI GM 裁定并调用 `trpg_update` 后，所有终端的画面秒级同步更新。

---

## AI GM 工具与接口速查

### AI GM 内置工具（DSH Host Tools）

| 工具名 | 用途 | 核心参数 |
| --- | --- | --- |
| **`trpg_status`** | 读取当前活跃跑团的持久存档 | `view`: `overview`（默认）\| `player` \| `party` \| `clues` \| `log` \| `rolls` \| `choices` \| `full`；`limit`: 条数上限（默认 `20`，最大 `100`） |
| **`trpg_roll`** | 执行通用骰式检定并写入骰点历史 | `expression`（必填，如 `1d20+5`、`2d6+2`）、`dc`（自动判成功/失败与自然 20/1）、`mode`（`normal` \| `advantage` \| `disadvantage`）、`actor`、`label` |
| **`trpg_update`** | 原子修改跑团存档、递增 `revision` 并自动备份（房主联机时自动同步至房间服务器） | `action`: `scene`（更新场景与最多 7 项选项，有选项时必填 `context` 与等长 `choiceContexts`，支持 `selectionMode`: `single` \| `multiple`）\| `character`（更新主角/队友，或 `create: true` 新建角色卡，支持 `customStats` 等）\| `log` \| `clue` \| `clock` \| `flag` \| `ending` |

### 插件本地 HTTP 接口（DSH WebServer `/dsh-trpg/*`）

- `GET /dsh-trpg/campaigns`：列出本地多团目录与当前活跃团 ID。
- `GET /dsh-trpg/state?campaign=<id>`：读取当前活跃团（或指定团 / 联机远程团）最新状态；无存档时优雅返回空目录状态以拉起创团向导。
- `POST /dsh-trpg/campaigns/wizard`：4 步创团向导提交接口（请求头 `x-dsh-trpg-action: wizard-campaign`），创建存档、预填规则与角色卡并可选自动唤醒 AI GM。
- `POST /dsh-trpg/campaigns/create` / `POST /dsh-trpg/campaigns/activate`：快速空白建团与切换当前活跃团。
- `POST /dsh-trpg/choose`：提交单人或联机行动点选（校验 `revision`，单人模式唤醒本地 GM，联机非房主自动转发至房间服务器）。
- `GET /dsh-trpg/font/maple`：按需提供 Maple Mono CN SemiBold 的 WOFF2 字体分片（`?meta=1` 获取分片索引，`?c=<index>` 获取对应分片）。
- `/dsh-trpg/mp/*`：本地联机桥接接口组（`status`、`connect`、`create-room`、`join-room`、`leave-room`、`claim`、`submit`、`settle`、`mode`、`transfer-host`）。

### 联机服务端 REST 与 WebSocket 接口（`dsh-trpg-server`）

所有接口均同时兼容根路径（`/api/...`、`/ws`）与反向代理子路径（`/trpg-hub/api/...`、`/trpg-hub/ws`）：

| 方法与路径 | 鉴权头 | 说明 |
| --- | --- | --- |
| `GET /api/health` | 无 | 服务健康探活、版本号、运行时长、房间数与在线人数 |
| `GET /api/rooms` | 无 | 获取房间列表摘要（房间码、团名、房主在线状态、回合模式、人数、当前场景） |
| `POST /api/rooms` | 无 | 创建联机房间（支持 `pin`、`turnMode`、初始 `state`），返回 `roomCode` 与房主 `playerToken` |
| `POST /api/rooms/:code/join` | 无（有锁房需 `pin`） | 加入或重连房间，分配/复用成员槽位并返回 `playerToken` |
| `POST /api/rooms/:code/leave` | `x-player-token` | 离开房间或标记下线 |
| `GET /api/rooms/:code` | `x-player-token`（公开房可免） | 拉取房间成员状态、权威 `state` 与待处理 `pendingDispatch` |
| `POST /api/rooms/:code/claim` | `x-player-token` | 认领已有角色（`pc` 或队友 ID）或通过 `createCharacter` 现场新建并认领角色卡 |
| `POST /api/rooms/:code/submit` | `x-player-token` | 提交本拍选项与自定义行动；满足条件时自动触发 `turn_dispatched` |
| `POST /api/rooms/:code/settle` | 房主 `x-player-token` / `x-admin-pin` | 强制立即结算并派发当前已收集的行动批次 |
| `POST /api/rooms/:code/mode` | 房主 `x-player-token` / `x-admin-pin` | 动态切换 `all-ready`（全员表态）与 `instant`（即点即推）模式 |
| `POST /api/rooms/:code/state` | 房主 `x-player-token` / `x-admin-pin` | 房主 AI GM 更新存档后回写权威 `state`，新场景自动开启下一拍 |
| `POST /api/rooms/:code/transfer-host` | 房主 / `x-admin-pin`（房主离线时在线成员可接管） | 移交房主权限 |
| `POST /api/rooms/:code/kick` / `DELETE /api/rooms/:code` | 房主 `x-player-token` / `x-admin-pin` | 踢出成员 / 关闭并删除房间 |
| `GET /api/rooms/:code/export` / `POST /api/rooms/import` | 房主 / `x-admin-pin` | 导出房间 JSON 完整包 / 导入 JSON 存档创建或恢复房间 |
| `POST /api/rooms/:code/backup` / `GET /api/rooms/:code/backups` | 房主 / `x-admin-pin` | 创建服务端时间戳快照备份 / 查询备份列表 |
| `WS /ws?room=<CODE>&token=<TOKEN>&clientId=<ID>` | Query Token | 原生 WebSocket 实时通道（事件：`hello`、`room_updated`、`submission_updated`、`turn_dispatched`、`state_updated`，20 秒心跳；若环境不支持 WS，客户端自动降级为 3 秒 HTTP 轮询） |

---

## 仓库结构与开发自检

```text
dsh-trpg-desk/
├── packages/
│   ├── dsh-trpg-desk/       # @local/dsh-trpg-desk 跑团台主插件（含向导、引擎、字体分片、联机桥）
│   └── starfield-hud/       # @local/starfield-hud 深空极光 HUD 主题插件
├── server/                  # dsh-trpg-server 零依赖联机同步服务 + Web 管理台/跑团台 + 部署模板
├── scripts/
│   ├── audit-clean.mjs      # 自动化脱敏与仓库洁净度扫描脚本
│   └── pack.mjs             # 洁净度检查 + 构建 dist/*.tgz 安装包并输出 SHA-256
├── tests/
│   ├── plugin.test.mjs      # 插件、创团向导与联机桥自动化测试
│   └── server.test.mjs      # 联机服务端 REST/WebSocket 与回合调度自动化测试
├── AGENTS.md                # AI 智能体仓库协作与快速导向说明
├── INSTALL_FOR_AI.md        # 专供 DeepSeek / AI Agent 执行的跨平台全自动安装与排障手册
├── LICENSE                  # MIT 许可证（及内置字体 SIL OFL 1.1 声明）
└── package.json             # 根工作区脚本入口
```

常用开发与校验命令：

```bash
# 运行脱敏与洁净度扫描（确保不含任何私人路径、IP 或特定剧本残留）
npm run audit:clean

# 运行插件与联机服务端全套自动化测试
npm test

# 审计并构建两个插件的 .tgz 离线安装包到 dist/
npm run pack:bundles

# 本地启动多人联机与 Web 管理台服务
npm run start:server
```

---

## 开源许可

- 本项目源代码采用 **[MIT License](LICENSE)** 开源许可。
- `packages/dsh-trpg-desk/fonts/` 下随包分发的 **Maple Mono CN SemiBold** 字体分片版权归 The Maple Mono Project Authors 所有，采用 **[SIL Open Font License 1.1](LICENSE)** 许可（完整协议见 `packages/dsh-trpg-desk/fonts/LICENSE.txt`）。
