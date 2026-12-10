# SIA console

SIA（Super Intelligent Agency）的交互前端。当前只有一个页面：**总览**，数据来自 `data/sample.json`（不联网、不接 SIA）。零依赖：没有 `dependencies`，不需要 `npm install`。

## 运行

- **可用：静态服务**。在仓库根目录运行 `python3 -m http.server 8000`，打开 <http://127.0.0.1:8000/>。
- **不可用：直接双击打开 `index.html`（`file://`）**。浏览器会拦截 `file://` 下的 ES 模块和 `fetch`，页面会提示数据加载失败。

## 测试

```
npm test
```

只用 Node 自带的 `node --test`，覆盖：示例数据形状、数据到页面内容的纯函数（正常/空列表/缺栏目）、样式里没有散落的十六进制颜色和像素值、明暗两套配色的对比度 >= 4.5、`package.json` 无依赖。

## 目录

```
index.html            页面骨架
src/main.js           读数据、把内容放进页面（唯一碰 DOM 的地方）
src/model.js          纯函数：原始数据 -> 视图模型
src/render.js         纯函数：视图模型 -> HTML 字符串（转义、内联 SVG 图标）
src/styles/tokens.css 设计变量（唯一允许写颜色值的文件）
src/styles/app.css    页面样式，只用变量
data/sample.json      示例数据
test/                 node --test 测试
```

## 数据形状（`data/sample.json`）

时间一律为带时区的 ISO 8601 字符串。任一栏目缺失或格式不对，页面显示空状态而不是报错。

```jsonc
{
  "generated_at": "2026-12-10T09:30:00+08:00",   // 数据截至；"已等多久"以它为基准
  "version": "v0.14.2",                           // 现在的版本号
  "kernel_version": "k0.9.1",
  "capacity": { "used_percent": 63, "window_days": 7, "resets_at": "..." },
  "seats": [
    { "id": "seat-1", "name": "席位 1", "state": "busy",   // "busy" | "idle"
      "order": { "id": 541, "title": "..." },               // 仅 busy
      "program": "claude-code",                             // "claude-code" | "codex"，仅 busy
      "station": "实现" },                                  // 做到哪一站，仅 busy
    { "id": "seat-4", "name": "席位 4", "state": "idle" }
  ],
  "pending": [                                    // 等决定方处理的事
    { "id": "p-1", "kind": "approval",            // "approval"（请批准）| "question"（问题）
      "title": "...", "order": 541, "since": "..." }
  ],
  "releases": [                                   // 最近换上的版本，页面最多显示 12 条
    { "at": "...", "version": "v0.14.2", "summary": "一句话说明", "order": 536 }
  ],
  "open_orders": { "p0": 1, "p1": 5, "p2": 9 }   // 未关闭的工作项数量
}
```

## 视觉

见 `AGENTS.md`。设计变量全部在 `src/styles/tokens.css`，明暗两套随系统（`prefers-color-scheme`）。

## 没做

不接 SIA 真实数据、无后端/登录、只有总览一页、没有批准/回答操作。
