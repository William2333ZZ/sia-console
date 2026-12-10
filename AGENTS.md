# AGENTS.md

SIA 交互前端，零依赖。先读 `README.md`（运行方式、目录、数据形状）。需要 Node 22+，跑测试还需要 python3（只用标准库，无需安装包）。

## 跑与测

- 测试：`npm test`（Node 自带 `node --test`，无需安装依赖；其中一个用例会调用 `python3 -B` 跑 `test/test_export_runs.py`，没有 python3 会报 ENOENT）。
- 看页面：`python3 -m http.server 8000`，打开 `http://127.0.0.1:8000/`。`file://` 不行。要看实时数据：`cp design/live-example.json data/live.json`（该文件不提交）。

## 规矩

- **不加依赖、框架、打包工具、预处理器、字体文件、外链资源。** `package.json` 不许出现任何 dependencies，测试会断言。
- 逻辑写成纯函数放 `src/model.js` / `src/render.js`，只有 `src/main.js` 碰 DOM（唯一例外：`src/theme-init.js` 在页面绘制前写 `documentElement` 的 `data-theme`，防止主题闪烁，不要删也不要照抄）；新逻辑要有 `test/` 里的用例（正常、空列表、缺栏目、未知的 Station / harness / 决策种类）。
- 所有输出文本经 `esc()` 转义。
- 不要为让检查通过而放松测试或检查脚本。
- 不建 `.github/`。
- 页面是只读的：不加任何批准、回答之类的操作，也不写“等你处理”。用户只看，决策由 Agent 做。

## 视觉规矩

- 颜色、字号、间距、圆角、阴影、动画时长只在 `src/styles/tokens.css` 定义；`app.css` 只用 `var(--…)`，不写十六进制颜色、颜色函数和 `px`（测试会查）。媒体查询断点用 `em`。
- 默认深色，**不看系统偏好**；只有用户用页面上的开关切到浅色（记在 localStorage，`<html data-theme="light">`）才换浅色。两套都要维护，文字/背景对比度 >= 4.5:1（测试会算）。新增颜色变量时同步加进 `test/style.test.js` 的组合表。
- 版面主次：时间线占最大；其次决策与事件流，再次版本条。
- 状态不能只靠颜色：要有文字、图形或纹理。图标用内联 SVG，不用表情符号。数字用等宽 / `tabular-nums`。
- 动画都要尊重 `prefers-reduced-motion`（app.css 里的减少动效分支要把新动画也停掉，测试会查）。
- 界面中文；术语保留英文：Agency、Line、Station、Workflow、Agent、Kernel、Run、Harness；**“产线”只指 Line**（几个 Station 由 Workflow 连起来，收 Order、出 Deliverable；用户原话：“安卓转鸿蒙的控制台实际也是一种新的产线……是一种产线的逻辑”）。时间线上的一行是一个 Agent 的位置，界面叫“N 号 Claude Code”“N 号 Codex”（序号 + Harness 名），不叫“产线 N”，也不用“席位”“工位”这两个词（测试断言渲染结果里没有 `/产线 \d/`）。Line 的中文名：`line` 为空或 default →“默认产线”，`android-to-harmony` →“安卓转鸿蒙”；`picking` 不是产线，是 Kernel 的杂务，写“选活”。数据里的字段名 `seats` 不改，残留的“席位 N”/“产线 N”只在这些显示点用 `seatText()` 改成“N 号”（残留的其它“席位”改成“Agent”）：事件文本、最近交付的说明、Run 详情的标题与结果（`test/run-detail.test.js` 断言了这一点）；`esc()` 保持纯转义（它也用在 `data-*` 标识上），决策理由、last_line 等其它原文不改字。新增显示点要先在这里登记。
- 375 与 1440 宽度都不能出现横向滚动条。
