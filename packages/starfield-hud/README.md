# Starfield HUD · 星海 HUD

A restrained sci-fi skin for the DeepSeek Harness Web UI: cool navy and fog surfaces, drifting cyan-violet aurora light, an occasional diagonal sweep, and two slow light rails along the bottom edge. 为 DeepSeek Harness 界面叠加一套克制的科幻皮肤。

## What it does / 效果

- Follows the active light or dark preference, including "Follow system", through one `ctx.theme.overrideTokens` layer. It never changes or locks your theme preference. The decorative layer reads the resolved color scheme through the `useTheme` standard slot prop.
- 自动跟随当前浅色 / 深色偏好（包括“跟随系统”），通过一层 `ctx.theme.overrideTokens` 叠加配色，不会修改或锁定主题设置；装饰层通过 `useTheme` 读取最终生效的配色方案。
- Deep space keeps matte navy surfaces, blue-black code wells and ice-white text; ion light uses fog-white surfaces with deep teal accents. Three very low-opacity radial glows drift on 28–46 s cycles, a soft diagonal beam crosses about every 34 s, and two fine rails glide along the bottom edge in opposite directions.
- 深色模式保留哑光海军蓝表面、蓝黑代码底与冰白文字；浅色模式使用雾白表面与深青强调色。三团低透明度径向极光以 28–46 秒周期缓慢漂移，约每 34 秒有一道柔和斜向扫光掠过界面，底部两条细光轨反向流动。
- The brand mark and sidebar top are free of frame lines or brackets. The overlay is `aria-hidden` and click-through; layout, icons, fonts, shortcuts, session data, and model behavior are untouched. No network requests are made.
- 品牌标志与侧栏顶部不再有边框线或角标；装饰层不接收点击，并对辅助技术隐藏。只改变配色与装饰，不改布局、图标、字体、快捷键、会话数据或模型行为，也不会发出网络请求。
- Motion is CSS-only and honors `prefers-reduced-motion` (glows stop, beam and runners disappear), `prefers-contrast: more` (all decoration hidden), and print.
- 动画仅用 CSS，并尊重 `prefers-reduced-motion`（极光停止、扫光与光轨隐藏）、`prefers-contrast: more`（隐藏装饰层）与打印。
- The ambient layer fades in below the window chrome and is masked to stay much calmer behind the central reading area, so light can flow near the edges without washing out conversation text.
- 极光层会在窗口安全区下方渐显，并在中央阅读区降低强度；流动光主要停留在画面边缘，不会把对话正文洗淡。
- Uses the host's window-chrome clearance variables (Windows caption height; the 48 px macOS traffic-light strip; 0 px on the Web or in fullscreen) and starts below that strip.
- 使用宿主提供的窗口安全区变量（Windows 标题栏高度；macOS 48 px 红绿灯区；Web 或全屏时为 0），从该区域下方开始显示。

## Use / 使用

Enable **Starfield HUD** in **Plugins**; it applies immediately. Turn the plugin off to remove the palette and every light layer and return to the host theme. There are no configuration fields and no extra tools. To install from a local bundle or directory, open **Plugins** and use the add-plugin action, or use `dsh plugin --profile desktop add <path-to-starfield-hud>` and fully exit and reopen the desktop app.

在**插件**页面启用**星海 HUD**即生效；关闭插件会同时移除配色与全部光效并恢复宿主主题。没有配置项，也不会注册新工具。从本地安装包或目录安装时，可在插件页面添加包含 `package.json` 的插件目录（或 `.tgz` 包），或通过桌面端 CLI 安装后完全退出客户端再重开。

## Compatibility / 兼容性

Compatible with DeepSeek Harness `0.3.x` (`>=0.3.0-rc.2`) and `0.4.x` (`0.4.0-rc.1+`), declared with `engines.dsh: ">=0.3.0-rc.2 <0.5.0"`. It relies on the host-provided `theme` and `slots` services; the HUD stylesheet is a component-local React element and is removed with the overlay.

兼容 DSH `0.3.0-rc.2+` 与 `0.4.0-rc.1+`，声明 `engines.dsh: ">=0.3.0-rc.2 <0.5.0"`；依赖宿主提供的 `theme`、`slots` 服务，HUD 样式随组件卸载一并移除。
