# 跑团台 (`@local/dsh-trpg-desk`)

给 DeepSeek Harness 用的通用跑团桌面插件：跨会话持久存档、多团切换、四步互动创团向导、AI 主持人工具（读档 / 掷骰 / 更新存档）以及房主代主持的多人联机同步。

## 核心能力

- **零预置剧本、即装即创**：首次安装无存档时不会报错，打开面板会自动进入**四步创团向导**（题材世界观 → 规则与数值模板 → 主角建卡方式 → 叙事基调与安全约定），一键唤醒 AI GM 开场，或一键复制开场口令粘贴到新会话。
- **既有存档平滑接管**：默认数据目录位于 `~/.dsh/trpg-data`。若目录内已有单团 `campaign.json`，首次启动会自动纳管进 `campaigns/index.json`，原修订号与备份完整保留。
- **八个面板页签**：总览、主角卡、同队、线索簿、选择记录、战报、骰点、**联机**。
- **在总览直接行动**：每幕最多 7 个选项，支持单选即点即交、复选（`selectionMode=multiple`）与自由文本输入；单人模式下自动唤醒本机活跃会话里的 AI GM，联机模式下提交至联机房间汇总。
- **多人联机协同（Host-GM 模式）**：
  - 只需房主一人的 DSH 会话担任 AI GM，其余队友既可用各自的 DSH 插件连接，也可直接用浏览器打开联机服网页参团（无需额外配置 API Key）。
  - 房主本地执行 `trpg_update` 或 `trpg_roll` 后自动把最新状态同步到联机房间；当房间凑齐本拍表态（或房主手动结算 / 即点即推模式触发）时，插件自动去重汇总每位队友的行动并唤醒房主会话的 AI GM。
- **按需分片字体**：内置 **Maple Mono CN SemiBold（600）** 的 223 个 WOFF2 分片（SIL OFL 1.1，见 [fonts/LICENSE.txt](fonts/LICENSE.txt)），由 `GET /dsh-trpg/font/maple` 按页面实际字符懒加载。

## AI GM 工具

- `trpg_status`：读取当前活跃团的总览、主角卡、队伍、线索、战报、骰点、选择记录或完整 JSON。
- `trpg_roll`：掷骰并写入当前团骰点记录（如 `1d20+5`、`2d6+2`，支持 `dc` 与 `advantage` / `disadvantage`）。
- `trpg_update`：原子更新当前团存档（`scene` / `character` / `clue` / `clock` / `flag` / `log` / `ending`），每次写入自动递增 `revision` 并保留 `.bak` 备份。

## 本机 HTTP 接口

- `GET /dsh-trpg/campaigns`：获取当前活跃团 ID 与全部团目录。
- `GET /dsh-trpg/state?campaign=<id>`：读取指定团或当前团存档（联机非房主模式下自动返回同步缓存存档；无任何团时返回 `{ empty: true, campaigns: [] }`）。
- `POST /dsh-trpg/campaigns/wizard`（Header `x-dsh-trpg-action: wizard-campaign`）：四步向导创团并可选唤醒 AI GM 或同步开启联机房间。
- `POST /dsh-trpg/campaigns/create`（Header `x-dsh-trpg-action: create-campaign`）：快速新建空白团。
- `POST /dsh-trpg/campaigns/activate`（Header `x-dsh-trpg-action: activate-campaign`）：切换当前活跃团。
- `POST /dsh-trpg/choose`（Header `x-dsh-trpg-action: choose`）：提交总览选项或自定义行动。
- `GET /dsh-trpg/font/maple`：分片字体元数据（`?meta=1`）与字节分片（`?c=N`）。
- `/dsh-trpg/mp/*`：联机状态查询（`status`）、连接测试（`connect`）、开房（`create-room`）、加房（`join-room`）、退房（`leave-room`）、认领/建卡（`claim`）、提交行动（`submit`）、结算本拍（`settle`）、切换回合模式（`mode`）与移交房主（`transfer-host`）。

## 兼容性

声明 `engines.dsh: ">=0.3.0-rc.2 <0.5.0"`，兼容 DeepSeek Harness `0.3.0-rc.2+` 与 `0.4.0-rc.1+`。桌面端安装或升级插件后，请从系统托盘完全退出客户端再重开以加载前端注入脚本。
