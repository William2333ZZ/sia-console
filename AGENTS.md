# AGENTS.md

SIA 交互前端，零依赖。先读 `README.md`（运行方式、目录、数据形状）。

## 跑与测

- 测试：`npm test`（Node 自带 `node --test`，无需安装）。
- 看页面：`python3 -m http.server 8000`，打开 `http://127.0.0.1:8000/`。`file://` 不行。

## 规矩

- **不加依赖、框架、打包工具、预处理器、字体文件、外链资源。** `package.json` 不许出现任何 dependencies，测试会断言。
- 逻辑写成纯函数放 `src/model.js` / `src/render.js`，只有 `src/main.js` 碰 DOM；新逻辑要有 `test/` 里的用例（正常、空列表、缺栏目）。
- 所有输出文本经 `esc()` 转义。
- 不要为让检查通过而放松测试或检查脚本。
- 不建 `.github/`。

## 视觉规矩

- 颜色、字号、间距、圆角、阴影只在 `src/styles/tokens.css` 定义；`app.css` 只用 `var(--…)`，不写十六进制颜色和 `px`（测试会查）。媒体查询断点用 `em`。
- 明暗两套都要维护，文字/背景对比度 >= 4.5:1（测试会算）。新增颜色变量时同步加进 `test/style.test.js` 的组合表。
- 版面主次：先“有没有事等我处理”，再席位，再历史。不要把区块等大平铺。
- 状态不能只靠颜色：要有文字或图形。图标用内联 SVG，不用表情符号。数字用 `tabular-nums`。
- 界面中文；术语保留英文：Agency、Line、Station、Workflow、Agent、Kernel、Order、Deliverable、Run、Capacity；“席位”不译。
- 375 与 1440 宽度都不能出现横向滚动条。
