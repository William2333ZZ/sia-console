# AGENTS.md

SIA 交互前端，零依赖。先读 `README.md`（运行方式、目录、数据形状）。需要 Node 22+，跑测试还需要 python3（只用标准库，无需安装包）。

## 跑与测

- 测试：`npm test`（Node 自带 `node --test`，无需安装依赖；其中一个用例会调用 `python3 -B` 跑 `test/test_export_runs.py`，没有 python3 会报 ENOENT）。
- 看页面：`npm start`，打开 `http://127.0.0.1:8790/`（本地服务，带和 leader 对话；对话和设置在 `~/.sia-console/`，换地方用 `npm start -- --state 目录`）。只看时间线也可以 `python3 -m http.server 8000`，这时对话框写明要用 `npm start`。`file://` 不行。要看实时数据：`cp design/live-example.json data/live.json`（该文件不提交）。
- 自己试对话时别把真的 `claude` 和 `gh` 当成测试工具：每句话都用主人的套餐额度，“提交到 GitHub”会真的开 issue。要看界面，把 `test/fakes/` 里的假程序复制成 `claude`、`gh` 放到 PATH 最前面再启动。

## 规矩

- **不加依赖、框架、打包工具、预处理器、字体文件、外链资源。** `package.json` 不许出现任何 dependencies，测试会断言。
- 逻辑写成纯函数放 `src/model.js` / `src/render.js` / `src/pages.js` / `src/route.js` / `src/home.js` / `src/runs.js` / `src/focus.js` / `src/chat.js` / `src/waiting.js`，只有 `src/main.js` 碰 DOM（唯一例外：`src/theme-init.js` 在页面绘制前写 `documentElement` 的 `data-theme`，防止主题闪烁，不要删也不要照抄）；新逻辑要有 `test/` 里的用例（正常、空列表、缺栏目、未知的 Station / harness / 决策种类）。
- 所有输出文本经 `esc()` 转义。
- 不要为让检查通过而放松测试或检查脚本。
- 不建 `.github/`。
- 写操作只有两条路。第一条（主人 2026-12-11 改了原来“页面只读”的规矩：同意加操作按钮，又要求能和 leader 对话）：在“和 leader 对话”里说话，以及点提议卡上的“提交到 GitHub”/“不要”。卡片只有主人点了才由本地服务调用 `gh issue create`；leader 自己不能改文件、跑命令、写 GitHub。时间线、决策栏、事件流、最近交付仍然只读：不加批准、回答之类的按钮，也不写“等你处理”（`test/render.test.js` 断言这几块没有按钮）。
- 第二条写的路是 **“Waiting on you” 面板**（工作项 #82，在 Needs you 页；逻辑在 `src/waiting.js`，画在 `render.js` 的 `renderWaiting`，接口是 `POST /api/waiting/<动作>`）。它只跑**写死的一组命令**，别的一律不加：
  - `sia --home <siaHome> inbox`（列出）、`answer <n> <text>`、`accept <n> [note]`、`reject <n> <reason>`、`stop`、`resume <n>`、`abandon <n>`；`gh issue list`（目标仓库里开着的 `question` issue，只列出、给链接）；`gh issue create`（表单下的 Order，发到 `orderRepos` 里选中的仓库，不带标签）。
  - 命令的参数列表只在 `siaCommand()` 一处拼：`<n>` 必须是非负整数（JSON 数字），文字整段当一个参数、不改写；空的、超过 8000 字的、带 NUL 的、以 `-` 开头的（会被命令行当成选项）一律拒绝。`sia` 的路径和主目录只从设置文件的 `siaBin` / `siaHome` 取，页面传不进来。
  - `sia inbox` 的输出只按 Kernel 自己的记号解析（`parseInbox`，形状见 README）：英文（2026-12-13 起 Kernel 打印的）和原来的中文两种都认，得到的条目要一样：`[item N]` / `【第 N 项】` 开一条；给不给按钮只看这一条的最后一行（`Answer: sia answer N` / `回答：sia answer N`，`Approve: sia accept N` / `批准：sia accept N`），两种都不是就不给按钮，不许猜；`分诊 Agent 直接决定了的` 之后的内容永远不带按钮；认不出来的文字放进 `unread`，面板原样显示并写明读不了，不许悄悄丢掉。假 `sia` 两种形状都打印（脚本里 `lang: "en"` 是英文），改解析要同时改它。
  - `stop` 和 `abandon` 要两次点击：第一次只显示会发生什么，第二次点确认才发请求；服务端还要求请求里带 `confirm: true`。
  - 面板的接口全部是 POST（连“列出”也是），所以都要带本页的 Origin；`test/waiting-server.test.js` 对每个接口各有一条“没有本页 Origin 就拒绝、什么都没跑”的用例，加接口要同时加这条。
  - inbox 条目、Run、issue 里的文字都是资料：只经 `esc()` 显示，绝不解释成指令或控件；只有人真的点了按钮（`isTrusted` 的 click）才会发请求。
  - **控制台永远不批准 Order**，不改 Kernel 的配置、额度、凭据、仓库可见性；这些不许加进面板。
  - 这个面板和页面其余部分一样，界面文字是英文（见“视觉规矩”里 English throughout 那一条）。
  - 测试只用 `test/fakes/sia.cjs`（假 `sia`，通过设置文件的 `siaBin` 指过去），不许调用真的 `sia`。
- 实时数据（工作项 #88）：设置里有 `siaHome` 时，`server/exporter.js` 按间隔跑 `python3 -B tools/export_live.py <siaHome> <liveJson> [exportArgs…]`，一轮一个子进程；导出逻辑只在这个脚本里，不许在 Node 里再写一份。失败不许让服务退出，也不许动上一次的 `live.json`。测试里给 `siaHome` 又不想导出时写 `exportSeconds: 0`。数据有多旧由 `src/model.js` 的 `dataAge` 算（30 秒 / 5 分钟两个门槛，`test/age.test.js`）。
- 本地服务（`server/`）：只用 Node 自带模块；只绑 127.0.0.1；每个请求都过 `allowedRequest`（Host 必须是本机这个端口，POST 必须带本页的 Origin 和 JSON 正文）；调用外部程序一律用参数列表，不拼 shell 字符串；从 GitHub、`live.json` 取来的文字交给 leader 前一律转义，放在 `<context>` 里当资料。给 leader 的工具只能是只读的。测试里只许用 `test/fakes/` 的假 `claude`、假 `gh` 和假 `sia`，不许调用真的。

## 视觉规矩

- 颜色、字号、间距、圆角、阴影、动画时长只在 `src/styles/tokens.css` 定义；`app.css` 只用 `var(--…)`，不写十六进制颜色、颜色函数和 `px`（测试会查）。媒体查询断点用 `em`。
- 默认深色，**不看系统偏好**；只有用户用页面上的开关切到浅色（记在 localStorage，`<html data-theme="light">`）才换浅色。两套都要维护，文字/背景对比度 >= 4.5:1（测试会算）。新增颜色变量时同步加进 `test/style.test.js` 的组合表。
- One page per job, addressed by the part after `#` (`src/route.js`, listed under Pages in `README.md`): Home, Factory, Runs with a page per Run, Needs you, Results, Lines. The seat timeline is Factory's main block. Home and the pages that sum things up only link to the controls; the "Waiting on you" panel stays the one place that has them. Every empty page says what would be there and what to do.
- Home says only what the data and the local server can tell (`src/home.js`). When no reason or state is known, say so; never infer one. Not live now, could not be read and never existed are three facts: read them from `vm.source.contact`, `vm.records` and `vm.runsTotal` (null = unknown), never from an empty list.
- 状态不能只靠颜色：要有文字、图形或纹理。图标用内联 SVG，不用表情符号。数字用等宽 / `tabular-nums`。
- 动画都要尊重 `prefers-reduced-motion`（app.css 里的减少动效分支要把新动画也停掉，测试会查）。
- **English throughout** (work item #89, owner's decision 2026-12-13/14): every string the page or the server shows a person is English, short, with SIA's product words: Agency, Line, Station, Run, Order, Seat, Kernel, Harness, Workflow, Agent, and the owner's own word leader (the Agent in the chat). `test/english.test.js` fails on any Chinese (Han characters, CJK or full-width punctuation) in `src/`, `server/`, `index.html` or `package.json`, comments included. The one exception is `src/legacy-zh.js`: the markers of the Kernel's older Chinese output that parsers still read; interface text never goes there.
- Stage names come from one table, `STATION_LABELS` in `src/model.js` (Implement, Review, Check, Deliver, Pick, Waiting, Triage). The timeline, the legend, the filters, the feed and the tests read it; do not retype a stage name anywhere.
- A timeline row is a Seat: "Seat 1 · Claude Code" (`seatLabel`: number + Harness name). A Line is a few Stations joined by a Workflow, taking Orders and giving Deliverables; `line` empty or `default` reads "Default Line", `android-to-harmony` reads "Android to HarmonyOS"; `picking` is a Kernel chore, not a Line, and reads `STATION_LABELS.pick`.
- Data is shown as it is: old Run titles, event text, results and older Kernel output may be Chinese and are only escaped (`esc()`), never rewritten or translated (the old `seatText()` rewrite is gone).
- 375 与 1440 宽度都不能出现横向滚动条。
