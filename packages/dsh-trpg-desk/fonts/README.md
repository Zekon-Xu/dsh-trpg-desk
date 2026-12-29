# Maple Mono CN SemiBold（跑团台界面字体）

- 来源：[Maple Mono v7.9 — MapleMono-CN.zip](https://github.com/subframe7536/maple-font/releases/tag/v7.9) 里的 `MapleMono-CN-SemiBold.ttf`（SIL Open Font License 1.1，许可全文见 [LICENSE.txt](LICENSE.txt)）。
- 由于完整 TTF 约 18 MB、CN 版没有官方 WOFF2，用 [cn-font-split 8.0.0](https://www.npmjs.com/package/cn-font-split) 把它切成 223 个 WOFF2 分片（共约 11.1 MB，单块最大约 92 KB）。
- `maple-mono-cn-semi.bin`：所有分片的原始字节首尾相接；`maple-mono-cn-semi.meta.json` 记录每个 `@font-face` 的字节段与 `unicode-range`。
- Host 的 `GET /dsh-trpg/font/maple?c=<分片号>` 按需返回对应字节段（`font/woff2`，一年强缓存）；`?meta=1` 返回分片清单。
- 面板的 `client.js` 在首次渲染时取一次 `?meta=1`，把 223 条 `@font-face` 用 `unicode-range` 注入 `<style>`；浏览器只会去取页面上实际用到的字对应的分片。加载失败则回退系统字体。
- 浏览器只会为页面上实际出现的字符去取命中的分片；英文/数字/标点集中在最后几片，因此首屏只拉几十 KB。
