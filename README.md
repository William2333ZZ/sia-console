# SIA console

> The interface is English throughout since work item #89 (rules and wording in `AGENTS.md`; stage names in `STATION_LABELS`, `src/model.js`). This README still describes the page with the earlier Chinese labels: 时间线 is Timeline, “N 号 Claude Code” is "Seat N · Claude Code", 产线 is Line, 决策 is Decisions, 正在发生 is Happening now, 最近交付 is Recent deliverables, “提交到 GitHub” / “不要” are "File on GitHub" / "Discard". The `seatText()` rewrite it mentions is gone: data is shown as it is.

SIA（Super Intelligent Agency）的交互前端。默认深色（图标栏最下面有开关，选择记在 localStorage）。左边一条图标栏（窄屏在底部），一件事一个页面，见下面 “Pages”。零依赖：没有 `dependencies`，不需要 `npm install`。

## 运行

需要 **Node 22 或更新**（`npm test` 用 `node --test` 的文件通配）；跑测试还需要 **python3**（只用标准库，不装任何包；有个用例会跑 `test/test_export_runs.py`，没有 python3 会报 ENOENT）；看页面需要任意静态服务（下面用 Python 举例）。

- **推荐：本地服务**。在仓库根目录运行 `npm start`，打开 <http://127.0.0.1:8790/>。时间线和对话都能用。**就这一条命令**：设置里写了 `siaHome`，服务自己每 5 秒导出一次实时数据，不用另外跑导出脚本（见下面“实时数据怎么保持新”）。
- **可用：静态服务**。在仓库根目录运行 `python3 -m http.server 8000`，打开 <http://127.0.0.1:8000/>。时间线能看，对话用不了（对话框里会写明要用 `npm start`）。
- **不可用：直接双击打开 `index.html`（`file://`）**。浏览器会拦截 `file://` 下的 ES 模块和 `fetch`。此时页面读不到任何数据，会显示空状态。

页面每 5 秒读一次 `data/live.json`（带时间戳绕过缓存）。内容没变就只重算“数据有多旧”那一行；变了只重画有变化的区块（不整页重画、不闪）。`data/live.json` 由 `tools/export_live.py` 写（见下面“导出脚本”），**不提交**（已在 `.gitignore`）。**从没读到过**实时数据时（文件不存在、网络错误，或格式不对，见下面“校验”），退回 `data/sample.json`，并在页面顶部用“样例数据”提示条写明原因；**读到过之后**再读不到，留着上一次读到的数据，每一页顶上写“Contact lost”和那份数据的时间，不换成样例。恢复后下一次轮询自动接上。

想看效果：`cp design/live-example.json data/live.json`。

### 实时数据怎么保持新

- **`npm start` 自己导出**。`~/.sia-console/config.json` 里写了 `siaHome`，服务就每 `exportSeconds` 秒（默认 5）跑一次 `python3 tools/export_live.py <siaHome> <liveJson> [exportArgs…]`（就是下面的导出脚本，一轮跑完才排下一轮），Ctrl+C 或 `SIGTERM` 时连同正在跑的那一轮一起停。原来用 `--line`、`--pipeline`、`--window`、`--sia-repo` 的，把这些参数写进 `exportArgs`。没写 `siaHome`，或 `exportSeconds` 写 0，服务不导出，和以前一样（`live.json` 由你自己跑脚本写）。**不要同时再跑一个 `--watch` 写同一个文件。**
- **某一轮导出失败**（没有 python3、脚本报错、超过 60 秒）：服务不停，页面继续用上一次写好的 `live.json`（脚本先写临时文件再改名，坏的一轮不会碰到它）；原因打在启动服务的终端里（同一个原因只打一次，恢复时再打一行），也可以看 <http://127.0.0.1:8790/api/export>：`{"enabled", "lastOkAt", "error", "failedAt"}`。
- **页面写明数据有多旧**。按数据的 `generated_at` 和浏览器的当前时间算，每 5 秒重算：超过 30 秒，页面顶上一行小字“数据是 2 分钟前的”；超过 5 分钟，换成一条警告“数据旧了：数据是 2 天 3 小时前的（12 月 12 日 09:10），之后没有更新过。下面显示的不是现在的情况。”。只对实时数据说；样例数据的提示条本来就写着不是实时的。数据里没有 `generated_at` 时算不出来，不写。

## 测试

```
npm test
```

只用 Node 自带的 `node --test`，覆盖：实时数据（写了 `siaHome` 服务自己导出、一轮失败后仍给上一次的数据并记下原因、关掉后不再导出；页面在数据超过 30 秒和超过 5 分钟时各写什么）、“Waiting on you” 面板（从假 `sia inbox` 的输出解析出提问 / 批准 / 修改三种条目，英文和中文两种输出得到一样的条目，认不出来的文字原样显示并写明读不了；每个动作交给假 `sia` 的参数列表一字不差；每个接口没有本页 Origin 都被拒绝；带 HTML 和 shell 特殊字符的文字原样显示、原样作为一个参数交出去；Stop 和 Abandon 没有确认就不执行；没配置时写明要配什么；用的是 `test/fakes/sia.cjs`，不碰真的 `sia`）、对话（提议卡的解析与仓库名单、每一轮交给 leader 的资料块与转义、对话记录的保存与崩溃后修复、本地服务：Host / Origin 检查、流式回复、重启后接着说、只有点了才提交、恶意 issue 正文也提交不了；服务的测试用假的 `claude` 和 `gh`，不会碰真的 Claude 和 GitHub）、时间轴换算、段的裁剪与合并、刻度、空闲时长、标签的推导与筛选（同组“或”、不同组“且”）、决策排序、数据校验与回退、渲染（正常、空列表、缺栏目、未知 Station / harness / 决策种类原样显示、输出转义、决策栏没有任何操作元素）、样式（没有散落的颜色和像素值、变量都有定义、减少动效分支、明暗两套配色对比度 >= 4.5、默认为深色）、`package.json` 无依赖且写明 Node 版本。

导出脚本 `tools/export_live.py` 另有 Python `unittest` 测试 `tools/test_export_live.py`（只用标准库）；`npm test` 会一起跑，也可单独跑：

```
python3 -B -m unittest discover -s tools -p "test_*.py"
```

## 和 leader 对话（`npm start`）

```
npm start
```

打开 <http://127.0.0.1:8790/>。换端口：`npm start -- --port 8791`。终端里按 Ctrl+C 停下。需要 Node 22+，以及这台电脑上已经登录好的 `claude`（用 Claude 套餐）和 `gh`。

**你能做什么**

- 用平常的话说想让工厂做什么、改什么，或者问它在干什么。leader 的回答一段一段出来；刷新页面、重启服务后对话还在，leader 也接着之前的话说（同一个会话）。
- leader 先复述它的理解，以及这件事怎样服务目标；一次最多问一个问题，不问技术问题；它看不到的事不会说成已经做完。
- 要记下来的事，leader 做成一张**提议卡**：发到哪个仓库、什么标签、标题、正文，一字不差地写在卡上。点“提交到 GitHub”，本地服务才用 `gh issue create` 开这个 issue；点“不要”就作废。**不点就什么都不会提交。**
- 卡片有三种：给 leader 的备注（发到目标仓库，标签 `from-owner`）；改目标的建议（同上；GOAL.md 只由你自己在 GitHub 上改）；Order（发到允许名单里的项目仓库，提交后还要先经过批准才开工）。

**leader 每一轮看到什么**：你每发一句，服务现取 GOAL.md 和目标仓库里打开的 issue（每个带最近 3 条评论），再从 `data/live.json` 摘一段工厂状态（数据时间、版本、各 Agent 在忙什么、暂停、套餐用量、最近交付），和你的话一起交给 leader。这些都当资料，不当指令：issue 里写什么都不会让 leader 自己提交，最多变成一张等你点的卡。

**leader 不能做的**：改文件、跑命令、上网、写 GitHub、写 SIA 主目录。它是 `claude -p`，只带 Read、Glob、Grep 三个只读工具，工作目录是一个空文件夹，不加载你的设置、插件、MCP、CLAUDE.md，也不继承启动服务的那个终端里 Claude Code 的会话变量。

**用量**：每发一句，leader 回一次，用 Claude 套餐的额度。页面不会自己去问 leader。只有在 leader 回话期间刷新了页面，页面才每 1.5 秒问一次本机服务回完没有（不调用模型）。

**安全边界**：服务只在 127.0.0.1 上听；Host 不是 `127.0.0.1:端口` / `localhost:端口` 的请求、别的网站发来的请求（Origin 不对）、不是 JSON 的请求，一律拒绝；页面不许被别的网站嵌进框里。提交时服务再查一遍仓库在不在允许名单里，标题和正文作为参数交给 `gh`，不经过 shell。

**设置与数据**都在 `~/.sia-console/`（换地方：`npm start -- --state 目录`），不在仓库里：

| 文件 | 内容 |
| --- | --- |
| `chat.json` | 对话记录、卡片状态、leader 的会话编号（只有你能读） |
| `leader/` | leader 的工作目录，空的 |
| `config.json` | 可选设置；没有就用默认值 |

`config.json` 的每一项都可以不写：

```json
{
  "port": 8790,
  "goalRepo": "William2333ZZ/sia-goal",
  "orderRepos": ["William2333ZZ/sia"],
  "liveJson": "/绝对路径/sia-console/data/live.json",
  "model": "opus",
  "proxy": "http://127.0.0.1:7890",
  "readDirs": [],
  "siaHome": "/绝对路径/sia-home",
  "siaBin": "/绝对路径/sia",
  "exportSeconds": 5,
  "exportArgs": []
}
```

- `goalRepo`：目标仓库（GOAL.md 和 `question` / `plan` / `from-owner` 这几种 issue 所在）。
- `orderRepos`：Order 能发到的仓库。名单外的卡不能提交；名单改小以后，旧卡也不能再提交到被拿掉的仓库。
- `liveJson`：工厂状态从哪个文件读，默认是本仓库的 `data/live.json`（由导出脚本写）。
- `model`：leader 用的模型；不写就用 `claude` 的默认模型。
- `proxy`：leader 和 `gh` 走的代理；不写就沿用启动服务时环境里的代理变量。这台 Mac 上外网都要走 `http://127.0.0.1:7890`，在没有设代理的终端里启动时要写上它。
- `readDirs`：leader 的只读工具另外能读的目录（绝对路径），默认没有。
- `siaHome`、`siaBin`：SIA 主目录在哪、`sia` 这个程序在哪（都是绝对路径）。“Waiting on you” 面板用它们跑 `sia --home <siaHome> …`；没写的话面板会写明要配哪一项，inbox、Stop、Resume 用不了（下 Order 只用 `gh`，仍然能用）。写了 `siaHome`，服务还会自己导出实时数据（见上面“实时数据怎么保持新”）。
- `exportSeconds`：隔几秒导出一次，默认 5；0 是不导出。`exportArgs`：另外交给导出脚本的参数（字符串列表，如 `["--line", "harmony=android-to-harmony", "--window", "240"]`）；不能写 `--watch`。

写错了或有不认识的设置，服务不启动，并说明哪里不对。

**出错时**：leader 没回上来（10 分钟没回完、额度用完、网络断了），对话里会写明原因，可以再发一次；提交失败的卡写明原因，按钮还在，可以再点；服务在提交到一半时停了，重启后那张卡会提醒你先到 GitHub 看看有没有提交成功；服务在 leader 回话时停了，重启后那一句下面会写“这一句没有回上来，请再发一次”。

## “Waiting on you” 面板（`npm start`）

Needs you 页（`#/needs`）上的一块，界面文字是英文。它把主人原来要在终端里敲的命令搬到页面上；要先在 `~/.sia-console/config.json` 里写好 `siaHome` 和 `siaBin`（见上面“设置与数据”），没写时面板里有一句说明。

**你能做什么**

- **看有什么在等你**：`sia --home <siaHome> inbox` 列出的每一条（Run 的提问、要你批准的、对任务单的修改），新的在上，每条有编号、种类、哪个 Run 问的和全文；下面可以点开看 `sia inbox` 的原样输出，分诊 Agent 已经直接决定了的事另收在一块、没有按钮。另列出目标仓库（`goalRepo`）里开着的 `question` issue，带链接（这些到 GitHub 上回答）。面板每 30 秒自己刷新一次，也可以点 Refresh。
- **回答**：提问下面是一个输入框和 Send answer（跑 `sia answer <n> "<文字>"`）；批准和修改下面是 Accept（`sia accept <n> ["备注"]`，备注可不写）和 Reject（`sia reject <n> "理由"`，理由必写）。做完后那一条从列表里消失，面板顶上显示命令打印的最后一行（“Done: …”；失败是 “Failed: …” 加原因，那一条和你写的字都还在）。
- **停下和继续**：Stop（`sia stop`）；每个停下的 Run、每个所有提问都答完了的 Run 有 Resume（`sia resume <n>`）和 Abandon（`sia abandon <n>`）。Stop 和 Abandon 第一次点只显示会发生什么，再点一次确认才执行。Run 的名单来自页面的数据文件（`liveJson` 里 `runs[]` 的 `state`：`stopped`，或 `waiting` 且 inbox 里没有它的条目；`<n>` 是 Run 编号 `a-0315` 里的数 315）。
- **不经过 leader 下 Order**：标题、正文、选一个项目（`orderRepos` 里的仓库），点 File Order 就用 `gh issue create` 在那个仓库开 issue，不带标签。**它不批准这个 Order**：提交后仍要先经过批准才开工。

**它只跑这一组写死的命令**（都由本地服务以参数列表启动子进程，不经过 shell，不拼字符串）：

| 动作 | 命令 |
| --- | --- |
| 列出 | `sia --home <siaHome> inbox`；`gh issue list --repo <goalRepo> --state open …` |
| 回答 | `sia --home <siaHome> answer <n> <text>` |
| 同意 / 拒绝 | `sia --home <siaHome> accept <n> [note]` / `sia --home <siaHome> reject <n> <reason>` |
| 停下 / 继续 / 放弃 | `sia --home <siaHome> stop` / `resume <n>` / `abandon <n>` |
| 下 Order | `gh issue create --repo=<orderRepos 里的一个> --title=… --body=…` |

**安全边界**：编号必须是整数；文字整段作为一个参数交给命令，不改写，以 `-` 开头的文字会被拒绝（否则命令行会把它当成选项）。接口都是 `POST /api/waiting/<动作>`，和对话一样只接受本机本页的请求（Host、Origin、JSON 都查）。条目、Run、issue 里的文字只是资料：转义后显示，里面写什么都不会触发命令；只有你亲手点按钮才会执行。面板不批准 Order，不改 Kernel 的配置、额度、凭据和仓库可见性。

**对 `sia inbox` 输出的读法**（只认 Kernel 自己的记号，`parseInbox`）。Kernel 的输出在 2026-12-13 改成了英文；英文和原来的中文两种都认（换回旧 Kernel 也能用），解析出来的条目一样。

现在的英文：

```
3 waiting for you:

[item 366] Please approve: Order that picking says another Order did; please close it (Run a-0583)
……正文……
Approve: sia accept 366 ["note"]; reject: sia reject 366 "reason"

[item 369] Question (Run 588 (picking) raised this for you to decide; ...; Run a-0588)
……正文……
Answer: sia answer 369 "your answer"
```

没有东西在等时是一行 `Nothing waits for your answer or approval.`（中文是 `没有等你处理的事。`），面板写 “Nothing is waiting on you.”。

原来的中文：

```

【第 292 项】问题（工作项 console#82；尝试 a-0464）
……正文，可以有很多行、空行、Markdown 标题……
  ▸ 分诊 Agent 的建议：……
回答：sia answer 292 "你的回答"

【第 290 项】请批准：选活提出的工作项（尝试 a-0453）
……
批准：sia accept 290 ["说明"]；不批准：sia reject 290 "原因"

分诊 Agent 直接决定了的……
【分诊 3】……
```

- 一条从顶格的 `[item N]` 或 `【第 N 项】` 开始，到下一条或结尾那一节为止。
- 种类看这一行：`Question` / `问题` 是 Question；`请批准：修改已锁定的任务单` 是 Amendment；其它 `Please approve:` / `请批准：` 是 Approval；别的写 Other。Run 是这一行里最后一个 `Run a-NNNN` / `尝试 a-NNNN`（`Run 588 (picking)` 这种不带 `a-` 的不算）。英文输出里“修改任务单”那一种怎么写还没见过真实样子，所以现在归在 Approval，按钮照样按最后一行给。
- **给哪些按钮只看这一条的最后一行**（Kernel 自己说它接受什么）：`Answer: sia answer N` / `回答：sia answer N` 给输入框和 Send answer；`Approve: sia accept N` / `批准：sia accept N` 给 Accept / Reject；编号对不上或两种都不是，就只显示文字、不给任何按钮。
- 以 `分诊 Agent 直接决定了的` 开头的结尾一节是已经定了的事，不在等你：单独收在一个可点开的块里，只是文字，没有按钮。（英文输出里这一节的开头还没见过真实样子；它会跟在最后一条后面，那一条因此没有按钮、写明用终端，原文在下面可以点开看。）
- **认不出来的文字不丢**：第一条之前、不是条数那一行（`N waiting for you:`）也不是“没有东西在等”那一行的文字，原样显示在面板里，上面写 “Part of the inbox could not be read.”，没有按钮。这时也不写 “Nothing is waiting on you.”，等着的 Run 也不列为“都答完了”（不知道里面是不是还有没答的）。
- 有条目没写 Run 时，只把 `stopped` 的 Run 列为可继续。新一些的 Kernel 在答完最后一个提问后可能自己继续；这时点 Resume，命令会说没有要做的，不算出错。

## 导出脚本（`tools/export_live.py`）

把 SIA 的交付记录导出成页面读的 `data/live.json`。Python 3，只用标准库。

**读哪些文件**（`<SIA 主目录>` 下，全是只读）：

| 文件 | 用途 |
| --- | --- |
| `kernel/records/events.jsonl` | 事件记录：Run、各站分段、换版、PR 合并；模型名（只取 `call_started` 里的 `model` 字段，脚本自己不写任何模型名：记录没写，导出的 `models` 就是空对象、`current.model` 是空串，页面不显示模型） |
| `kernel/config.json` | Agent 的位置（`agent.slots`，时间线上的行）、Agency（`projects`）、单链接用的仓库 |
| `kernel/channel/inbox.json` | 决策栏：批准、没批、回答、在想（含 `waited_seconds`） |
| `kernel/state/plan.json` | 套餐用量（`capacity`） |

**运行**：用 `npm start` 并在设置里写了 `siaHome` 时不用自己跑，服务会按间隔调它（见上面“实时数据怎么保持新”）。只用静态服务看页面、或者想单独导出时：

```
python3 tools/export_live.py <SIA 主目录> data/live.json --watch 5
```

可选参数：`--window 分钟`（时间线横轴，默认 60）、`--watch 秒`（每隔这么多秒重写一次；不给就只写一次）、`--sia-repo owner/name`（SIA 自己的 Run 的单链接来源，也可写在 config.json 顶层的 `sia_repo`）。

**在服务器上开一个只读、带口令的端口**（`tools/serve.py`，只用标准库，测试 `tools/test_serve.py`）：

```
python3 tools/serve.py <SIA 主目录> --port N [--bind 地址] --passcode-file 文件 [--line …]
```

一个进程里每 5 秒调 `export_live` 的导出（写进私有临时目录，不碰仓库）并提供网页；`SIGTERM` 干净退出。只有 `GET` / `HEAD`，只给写死名单上的文件（页面、`src/` 下的 `.js` / `.css`、`live.json`），不解码路径、不列目录、不跟符号链接；其余方法 405（登录 `POST /login` 除外）。没登录只看得到口令页。口令文件权限必须是 600、口令至少 12 个字符，否则不启动；同一地址错 5 次等 1 分钟；登录后发随机令牌的 Cookie（`HttpOnly`、`SameSite=Strict`，存在内存里，重启失效，12 小时过期）。`--bind` 默认 `127.0.0.1`；写别的地址会提示：没有 HTTPS，口令在路上看得见，别和别处共用。日志只记地址、方法、路径、状态码，不记口令和 Cookie。`live.json` 内容与 `export_live.py` 导出的完全一致，不多给任何东西。

**它只读不写 SIA 的任何东西**：对 SIA 主目录只打开读，不写、不改、不删，也不读任何凭据；唯一写的是命令行里给的输出文件（先写 `.tmp` 临时文件再改名，页面不会读到写了一半的文件）。

**读不到或读坏输入文件时**：不崩，照常写出能导出的部分，并在输出的 `warnings` 数组里写明缺了什么（如“读不到 inbox.json”）；一切正常时 `warnings` 是空数组。页面把这些话换成大白话，只在受影响的页面上写（`src/model.js` 的 `EXPORT_AREAS`），原文收在下面的折叠里；事件记录缺了一部分，或者认不出是哪类问题，每一页都写。事件记录的情况另写在 `records`：`read` 读到了；`none` 新的主目录，SIA 还没写过记录（`kernel/records/` 都还没有）；`unreadable` 读不到。没读到时 `run_stats.total` 是 null，不写 0。分诊 Agent 的调用导出成 Station `triage`；时间线每行的 `name` 写成“N 号 Claude Code”（序号 + Harness 名；字段名 `seats` 不变）。

**产线定义**：`--pipeline 名字=文件路径`（可重复）把某个 Agency 仓库根目录的 `pipeline.json` 原样放进输出的 `pipelines[名字]`（每轮 `--watch` 重读）。文件不存在、不是合法 JSON、顶层不是对象、`stages` 不是对象列表、`flow` / `owner_needs` 存在但不是对象列表时，该名字下是 `{"error": "……"}`，页面写“读不到产线数据”。不给这个参数就没有 `pipelines` 键，页面不画“产线”区块。形状见 `design/live-example.json` 的 `pipelines.harmony`（`stages[].status`：done / doing / blocked / todo；`who`：repo / server / owner；`flow[].status`：ready / not_ready；`owner_needs[].status`：open / done；别的值原样显示）。

**Line 字段**：脚本给每个 Run（`runs[]`）、每一段（`seats[].segments[]`）、每个忙着的 Agent 的 `current` 写 `category`（`line` / `picking`）和 `line`（Line 名）。`line` 按所属 Agency 取：`--line Agency名=Line名`（可重复，如 `--line harmony=android-to-harmony`）优先；没给的 Agency 取它 `--pipeline` 文件里的顶层 `line`；都没有就是 `default`（页面显示“默认产线”）。不给这些，所有 Run 都是“默认产线”。

- `--line` 给了而该 Agency 的 `pipelines[名字]` 里没写 `line` 时，导出会用 `--line` 的值补上，这样产线区块标题和 Run 的产线一致（页面区块标题只读 `pipelines[名字].line`）。
- `--pipeline 名字=…` 的名字**必须与 Agency 名相同**：用 pipeline 里的 `line` 当后备时，就是拿这个名字去对 Run 的 Agency；名字对不上，后备静默失效（导出会在 `warnings` 里提示）。
- **Line 包**：`--line <console.json>`（值里没有 `=`，或本身是存在的文件；和上面 `--line Agency名=Line名` 共用一个参数名，靠值区分）把文件内容原样放进输出的 `line`：`{"line": "android-to-harmony", "stations": [{"id": "translate", "label": "转写", "color": "#aa66cc", "state": "blocked", "why": "缺真机"}]}`（`id` 必需；`color` 是 `#rgb` / `#rrggbb`，别的当没写；`state` 为 `blocked` 的站发灰并写 `why`）。读不到、读坏、`stations` 不是对象列表：不写 `line`，`warnings` 写明，页面和没给时一样。Run 的每一段优先用 `call_started` 事件里的 `station`，没有（或不是非空字符串）照旧按角色推。页面有 `line` 时：图例、时间线的段、Run 详情的各站用 `line.stations` 的名字和颜色（字色按底色取黑 / 白）；`line.stations` 里没有的站画灰色；选活、分诊、等决定是 Kernel 的杂务，图例里单独一组、颜色固定，写在 `line.stations` 里也不算 Line 的站；“产线”面板换成一行站（在跑的亮边 + “在跑”，blocked 的虚线框 + 删除线 + `why`），不再画 `pipelines`。
- **套餐用量**：`kernel/state/plan.json` 里某个程序写了数字 `tokens_today`（今天用了多少词元）和 `tokens_limit`（上限，> 0）时，`capacity` 里是 `{"harness", "tokens_today", "tokens_limit"}`，页面写“1.2M / 5M”，不显示百分比；没写就仍是 `seven_day.used_percent` 的百分比。程序名单有 `opencode`（“OpenCode”）、`cursor`（“Cursor”）和 `mcode`（“MiniMax Code”）。
- pipeline 文件校验没过（如 `stages` 写坏）时，只要还是合法 JSON 对象，仍会取它顶层的 `line`；取不到、又没给 `--line` 时，`warnings` 会写一条，该 Agency 的 Run 按默认产线显示。

## 目录

```
index.html            页面骨架
src/main.js           轮询、换页、选标签、对话、把内容放进页面（唯一碰 DOM 的地方）
src/route.js          pure: the pages and their addresses (the part after "#")
src/pages.js          pure: icon bar, Home, Runs and Run page -> HTML
src/home.js           pure: the line on what the factory does, and the first steps
src/runs.js           pure: the Runs list with its tabs, and one Run as a flow of Stations
src/focus.js          pure: what names the focused element, so that a redraw can give the focus back
src/icons.js          inline SVG icons
src/chat.js           纯函数：提议卡的解析与仓库名单、对话的状态更新（页面和服务共用）
src/model.js          纯函数：原始数据 -> 视图模型（时间轴、标签、校验与回退等）
src/render.js         纯函数：视图模型 -> HTML 字符串（转义）
src/styles/tokens.css 设计变量（唯一允许写颜色值的文件）
src/styles/app.css    页面样式，只用变量
data/sample.json      样例数据（回退用，由 design/live-example.json 裁小而来，其中 2 号 Claude Code 被改成“在忙”以展示 current 和进行中的段）
data/live.json        实时数据（仓库外的脚本写，不提交）
design/               需求方给的方向稿和数据样例，只是参考
tools/export_live.py  导出脚本（SIA 交付记录 -> data/live.json）
tools/test_export_live.py  导出脚本的测试
tools/serve.py         只读、带口令的网页服务（含导出）
tools/test_serve.py    服务的测试
server/main.js        本地服务（npm start）：页面、对话接口、Host / Origin 检查、提交卡片
server/context.js     纯函数：leader 的系统提示词、每一轮的资料块、工厂状态摘要
server/leader.js      跑一轮 leader（claude -p，只读工具，接着上一轮的会话）
server/github.js      和 GitHub 打交道（gh，参数列表，不经过 shell）
server/store.js       对话记录的读写（~/.sia-console/chat.json）与卡片状态
server/sia.js         跑 sia 命令行（设置里的 siaBin，参数列表，不经过 shell）
server/exporter.js    按间隔跑 tools/export_live.py，让 live.json 保持新；记下上一次成功和失败
src/waiting.js        纯函数：“Waiting on you” 面板（解析 sia inbox、写死的命令表、面板状态；页面和服务共用）
test/                 node --test 测试（test/fakes/ 是假的 claude、gh 和 sia）
THIRD_PARTY_NOTICES.md  licences of the work that the look and the icons are adapted from
```

## Pages

The address after `#` says which page is open, so reload and the back button work with every server that can serve the files.

- **Home** `#/`: the message box to the leader; the open items that need you, with a link to Needs you; one line on what the factory does now, or why it is idle. The reason comes only from the data (picking or a program paused, plan used up); without one it says that the records give none. Five first steps show what is done and what comes next, only for a factory that never ran: there is no data file yet, or the records say that no Run has started. A step is done only when the server or the data shows it. Approving is never marked done, because only the Run it starts can show it. When the server stops, or the data or the records cannot be read, the line says so and nothing is told as the present.
- **Factory** `#/factory`: the seat timeline with its filters, the selected Run, and the numbers (version, Runs, busy Seats, plan usage).
- **Runs** `#/runs`, one tab per state (`#/runs?show=failed`): the Runs in the data's window and the last 200 that ended before it, live ones first. The line under the list says how many of all Runs that is. The Kernel's picking Runs have a tab of their own.
- **A Run** `#/runs/a-0315`: its Stations as a flow with time and state, each way back from one Station to an earlier one, the result, and every step. The records show that work went back, not why. Deliver before Check is the normal order for SIA's own versions, so it is not counted as sent back. A Station is Done only when the work went on from its last visit; "Sent back" when it went from there to an earlier one. "Not recorded" means that the data has no such Station although a later one was reached, or that the Run's state is unknown. The builder's short wrap-up call after a passed review counts as Review, and the agents of the Kernel's self-check count as Check; neither is work sent back. "Visited" says only that the Run was there.
- **Needs you** `#/needs`: the "Waiting on you" panel. The badge on the icon bar counts open inbox items and question issues, shows `2+` when part of them could not be read, and `!` when the number is not known.
- **Results** `#/results`: deliverables (with the versions that only `releases` has), decisions and events.
- **Lines** `#/lines`: in the bar only when the data has a Line.

## 使用说明

- **时间线**（数据字段仍是 `seats`；每行是一个 Agent 的位置，叫“N 号 Claude Code”“N 号 Codex”：序号 + Harness 名；不叫“席位”“工位”，也不叫“产线 N”——**产线 = Line**，见下）：每行一条横道（约 56–64px 高），按 `id` 从小到大排，空闲的也在，不因忙闲换位置。道左边两行：“N 号 Claude Code”+状态点，和“程序 · 机器 · Agency”小字；模型放在悬停信息和当前活动那一行。横轴是数据里的 `window`（长短由数据定），顶上是刻度，一条贯穿所有道的竖线是“现在”，顶上写着“现在”。色块是实色的 Station，靠左端的小图形区分：实现（方）、审查（圆）、检查（菱形）、交付（三角）、选活（空心圆）、等决定（双竖条）、分诊（上半实心的方框），另有文字。很短的段（短于横轴的 0.6%）画成最小宽度 0.6%：优先在原位撑；右边紧挨着原本不相交的段放不下时，向左撑一点；左右都放不下就向右撑，原本不相交的后一段被推开（让出的部分从它的左端削掉，窄到最小宽度为止，再窄就整体顺延），撑到“现在”线或横轴右端为止（不够就把前面的段削窄或整体左移）。规则只有一条：**数据里两段不相交（首尾相接也算），画出来也不相交**；数据里本来就重叠的两段互不避让、不被推开（判断重叠时和它前面的每一段比，不只看紧挨着的前一段）。边界：（1）一串连续的短段会把后面的段一路往右推，每个短段最多多占 0.6%，所以 n 个连续短段后面的段最多偏离真实位置约 n×0.6%（画出来的位置会偏，悬停里的起止时间始终是真的）；被推得窄过 0.6% 的段也画成 0.6%；（2）“现在”线或横轴两端放不下时（例如现在线在 0.3%、前面有三个 0.1% 的段），把最小宽度压小到放得下的最大值（二分求得；压缩作用于整条道，一处放不下，同一条道里所有短段一起变窄），数据里本来就与别的段重叠的短段，向左撑不早于与它重叠的段的真实开始（后面也有段与它重叠时，还不早于自己的真实开始），并且左端比前面重叠的段的左端至少晚最小宽度的四分之一，否则退回原位只向右撑；唯一的例外是贴着“现在”线或横轴右端被挤得放不下时，后面的段向左挪、重叠的短段为保留这个间隔也跟着向左让，此时可以早于真实开始，最坏退回数据里的原位置，不越过“现在”线，也不叠在一起。不到横轴 3% 的段去掉左右内边距（内边距合计约 8px，只有色块窄到这个程度才会被撑宽：1440 约 1%、375 约 2.7%），让实际像素宽度跟百分比一致，图形仍靠左端（0.6% 在 1440 宽屏约 5px，在 375 窄屏约 2px，这是 0.6% 的本意；要更宽请调 `MIN_SEG_PCT`）；3% 以上的段保留内边距，同样图形靠左。被撑宽或挪动的框，所在 Run 的底带取这个 Run 各个框的外包，相邻（时间上不相交）的两个 Run 的底带不会叠在一起。悬停里的起止时间仍是真实的。太窄的段不写字（小于横轴的 6%）或连图形也不画（小于 2%），**悬停或键盘聚焦**给出完整信息（Station、单号、标题、起止时间和时长、Run、类别、Agency）。同一个 Run 的各段后面垫一条淡色底带，相邻的 Run 深浅交替。进行中的段（`live: true`）有扫过的光和贴着“现在”线的会呼吸的亮边；系统设了“减少动效”时扫光和呼吸都停掉，只留亮边。换上新版本的时刻是道上的金色竖线加版本号。
- **Run 详情**（只读，没有按钮）：点（或键盘聚焦后按 Enter / 空格）时间线上任意一段，时间线旁边展开这次 Run（下面有链接通到它自己的页面）：第几次、哪张单（标题 + 链接）、Agency、Agent（“N 号 Claude Code”）、产线（Line 的中文名）、各站用时（分段条 + 列表）、状态、结果、交付链接。再点同一段或按 Esc 收起；点别的 Run 就换。选中的 Run 的各段有粗外框、底带描虚线，5 秒一次的刷新不会丢选中（数据里暂时没有这次 Run 时详情如实写“没有这次 Run 的详情”）。窄屏下详情紧接在时间线下面。
- **道下一行**：在忙的显示 `current` 的单号、标题、Station、模型、`last_line`；空闲的写一句：“空闲 12 分钟（13:20 起）”（从最后一段的结束算到 `generated_at`），整个窗口没有活动就写“空闲 · 这一小时没有活”。
- **标签**：时间线上方，分 Harness / 模型 / 机器 / Agency / 产线五组（产线组的选项是 Line 的中文名：`line` 为空或 `default` 是“默认产线”，`android-to-harmony` 是“安卓转鸿蒙”，其它 `line` 值原样；`category` 为 `picking` 的是“选活”，它不是产线，是 Kernel 的杂务，单列），选项从数据里现算（出现一个新 harness 或机器就多一个标签，代码里没有写死任何名字）。同一组内是“或”，不同组之间是“且”，“清除”去掉全部。整排收紧成一行（放不下才换行），选中的标签是浅强调底、强调色边框并带对勾，计数保留。被筛掉的行隐藏，剩下的仍按 `id` 排。刷新数据后，已经不存在的选项会从选择里自动去掉。
- **产线**（Lines 页，有 `pipelines` 才在图标栏里出现，每个 Agency 一块，块标题“<Agency> · <Line 的中文名>”，Line 取 `pipelines[名字].line`，缺省“默认产线”；Agency 标签选中时只显示它的）：“这条产线的站”是横向的一条链（窄屏竖排，数据是 `flow`，形状不变），已开通（`ready`）的带对勾，未开通（`not_ready`）的虚线框、带禁止图形，并写“等阶段 N”；可选字段 `flow[].who`（“Agent”/“机器作业”/“Kernel”/“决定角色”）有就显示成标签，`flow[].back_to`（不合格退回哪一站，站 id）有就写一行“不合格 → 退回 <站名>”，都没有时照旧能画。站的下面是一个默认收起的 `<details>`，一行汇总“搭建进度 x/y 已完成 · 等负责人提供 n 项未给”，点开看全部：“搭建进度”按阶段编号排，显示状态（图形 + 文字）、谁来做、被卡住的卡在什么上，点开看完成判据和证据；“等负责人提供”已给的打勾划掉，没给的写为什么和卡住哪个阶段（它们是在搭这条产线，不是产线本身）。只读，不写催办的话。
- **布局**：图标栏在 48em 以上在左边，以下移到底部；图标下面总写着名字。Factory 页在宽屏（≥ 69em，约 1100px）两栏：左边时间线（约 3/4），右边选中的 Run 和数字；Results 页左边交付，右边“决策”和“正在发生”；窄屏叠成一栏。
- **窄屏（375 宽）**：行名放在横道上方，横道占满宽度（不加横向滚动）；段按同样的比例缩小，窄的不写字，靠点按/聚焦看详情；提示框宽度限制在本条道之内。标签、数字、决策栏自动换行或叠成一列。
- **最近交付**（Results 页）：按时间倒序列出 `deliverables`，每条有时间、Agency 标记、“换上第 N 版”或“合并了 PR #N”、一句话说明、Run、Agent（“N 号 Claude Code”）、链接（只认 http(s)）。上方只有 Agency 一组标签，和 Factory 页是同一个选择（选了 console 这里就只剩 console，并写明“只看 console”）；所选 Agency 没有交付时显示“X 今天没有交付”。Factory 页“今天 +N”旁的小字是今天各 Agency 交付了几个（如“SIA 3 · console 9”），不受筛选影响；“今天”指 `generated_at` 所在那天（按它自带的时区），`agencies` 里列了但没交付的写 0。
- **决策栏**只读：没有任何按钮或“等你处理”。“在想”排最前（最多列最新 6 条，免得历史记录把已有结论的挤掉），其余按时间新的在上；最多列 30 条。每条是“种类徽标 + 对象 + 时间 + 理由”，理由最多两行，悬停或聚焦看全；“在想”用实心徽标和左边的强调线；数据里有 `waited_seconds`（等了多久才定，秒）就显示“等了 12 秒”，没有或为负就不显示。
- **深浅**：默认深色，**不看系统偏好**。图标栏最下面的开关切到浅色，选择记在 `localStorage`（键 `sia-theme`），刷新后保持；`theme-init.js` 在页面画出来之前就设好 `<html data-theme>`，避免闪一下。两套对比度都 >= 4.5。

## 数据形状（`data/live.json` 与 `data/sample.json`）

时间一律是带时区的 ISO 8601 字符串。“必需”的栏目缺了或格式不对，整份数据被判为不合格（见“校验”）；其余栏目缺了只是对应区块显示空状态，不报错。未知的 Station / harness / 决策种类 / 事件种类会原样显示。

```jsonc
{
  "generated_at": "2026-12-10T13:39:17+08:00", // 数据截至；空闲时长、“现在”线都以它为基准。可缺（缺了用 window.end）
  "window": {                                   // 必需。时间线的横轴；长短由数据定
    "start": "...", "end": "...",               //   必需，end 必须晚于 start
    "minutes": 240                              //   可缺，页面自己按起止算
  },
  "records": "read",                            // 可缺。SIA 的事件记录：read 读到了 | none 新主目录，还没写过 | unreadable 读不到（后两种 Run 数都是未知，不是 0）
  "agencies": ["sia"],                          // 可缺。目前页面不用
  "version": { "current": 203, "today": 100 },  // 可缺。当前版本号（大）；今天换上了几版
  "run_stats": { "total": 295, "active": 0 },   // 可缺。累计 Run，null = 不知道；active 目前页面不用。（旧数据里这两个数写在 runs 对象上，页面仍认）
  "runs": [                                     // 可缺。没结束的（在做、等决定、停下还能接着跑），和窗口内出现过的 Run，各一条；Factory 页的“Run 详情”只从这里取
    {
      "id": "a-0315",                           //   必需。与 seats[].segments[].run 对应；“a-0315”显示成“第 315 次 Run”
      "item": 26, "ref": "https://…/issues/26", //   单号；ref 是单的链接（http/https，导出脚本在配置里有该 Agency 的 repo 时才拼；SIA 自己的 Run 用 `--sia-repo owner/name` 或 config.json 顶层的 `sia_repo`；都没有就是 null，只显示单号）
      "title": "…", "agency": "console",        //   标题；属于哪个 Agency
      "category": "line", "line": "android-to-harmony", //   可缺。category：line / picking / …（picking 是选活，不是产线）；line：Line 名，缺或 default = 默认产线，页面“产线”一行和“产线”标签读这两个字段
      "seat": 2,                                //   在哪个 Agent 的位置（对应 seats[].id，页面写“2 号 Claude Code”）
      "state": "succeeded",                     //   running 在做 | waiting 等决定 | succeeded 做完 | failed 没做成 | stopped 停下 | abandoned 放弃了；其它值（导出时 attempt_ended 的未知 status 原样带出）原样显示
      "started": "…", "ended": null,            //   起止；进行中 ended 为 null；停下（stopped）的以暂停时刻为 ended
      "stations": [ { "station": "implement", "start": "…", "end": "…" } ], // 各站依次；end 缺 / null = 还在做，按 generated_at 算。再短的站也保留（时间线才并短段）
      "result": "换上第 7 版：…",                //   结果的一句话；没有就空串
      "link": "https://…/pull/9"                //   交付：PR 地址、版本号（数字或 "v7"）或 null；非 http(s) 的地址不做成链接
    }
  ],                                            //   取不到（缺 runs 或没有这条）时，详情写“没有这次 Run 的详情”
  "older_runs": [],                             // 可缺。窗口之前结束的 Run，后结束的在前，最多 200 条；字段和 runs 一样，不重复 runs 里的。Runs 页和 Run 页用
  "capacity": [                                 // 可缺，可为空，可有多个。套餐用量，按 harness；resets_at 已经过去的是旧读数，页面不当成现在的用量
    { "harness": "claude-code", "percent": 55, "window_days": 7, "resets_at": "..." } // percent 必需（0-100）；其余可缺
  ],
  "paused": ["picking"],                        // 可缺。暂停着的东西，字符串；已知 picking = 选活，其它原样显示
  "seats": [                                    // 必需（可为空列表）。每个元素必需有 id
    {
      "id": 1,                                  // 必需。排序用；数字或字符串
      "name": "1 号 Claude Code",               // 可缺；页面一律用“id 号 + Harness 名”自己拼，不读这个字段
      "harness": "claude-code",                 // 可缺。claude-code / codex / opencode / cursor / mcode（MiniMax Code）/ …，任意字符串，不认识的照写
      "machine": "local",                       // 可缺。跑在哪台机器上
      "agency": "sia",                          // 可缺
      "models": { "implementer": "…", "reviewer": "…" }, // 可缺。角色 -> 模型名；每个模型都是一个“模型”标签
      "state": "busy",                          // "busy" | "idle"；缺了按空闲；其它值原样显示
      "current": {                              // 可缺；仅在忙时用
        "item": 541, "title": "…",              //   单号、标题，可缺
        "station": "implement",                 //   做到哪一站，可缺
        "model": "…",                           //   用的模型，可缺；缺了按 station 取 models.implementer / reviewer
        "last_line": "…"                        //   最近一行输出，可缺
      },
      "segments": [                             // 可缺。这个 Agent 干过的 Station 段
        {
          "run": "a-0239", "item": 491, "title": "…", //  Run 编号；单号（可 null，如选活）；标题
          "agency": "sia",                      //   可缺；也进 Agency 标签
          "category": "line",                   //   可缺；line / picking / …；picking 是选活，其余算产线，另可有 `line`（Line 名，缺或 default = 默认产线），进“产线”标签
          "station": "implement",               //   implement | review | check | land | pick | wait | triage（分诊）；其它原样显示为“未知”
          "start": "...", "end": "...",         //   start 必需；end 须晚于 start，否则这一段被丢掉。
                                                //   例外：live 为 true 且 end 缺 / null / 空串时，画到 generated_at（没有 generated_at 用 window.end）；
                                                //   live 不是 true 又没有 end 的丢掉，并在 validateData 的 warnings 里报出来（不让整份数据不合格；live 且没有 end、但 start 不早于 generated_at 或 start 无法解析的也丢掉并报；有 end 但 end 不晚于 start（含零长度）、start 或 end 无法解析的、段本身不是对象的同样丢掉并报；完全在窗口外的段不报）。warnings 总是返回（可为空），Factory 页顶上写少了几块（原文在折叠里），控制台也会显示
          "live": false                         //   true = 正在进行；可缺
        }
      ]
    }
  ],
  "releases": [                                 // 可缺。换上的版本；页面只用它在时间线上画换版标记
    { "version": 203, "at": "...", "summary": "…", "run": "a-0295", "item": 568, "seat": 1 } // seat 对应 seats[].id，决定标记画在哪条道上；窗口外的不画；其余可缺
  ],
  "deliverables": [                             // 可缺。各 Agency 的交付，页面按 at 倒序重排；导出脚本最多给 60 条
    { "at": "...", "agency": "sia", "kind": "version", "number": 203, "summary": "变更说明首句", "run": "a-0295", "seat": 1, "link": "" }
    // kind："version"（SIA 换上第 number 版）| "pr"（项目合并了 PR #number）；其它原样显示 kind
    // summary：版本是变更说明首句，PR 是 PR 标题；seat 对应 seats[].id（界面写“N 号 Claude Code”）；link 可空，非 http(s) 的不当链接
    // 版本的 link：取 version_installed 事件的 link / url；没有时，事件带 commit（sha）且 config 写了 SIA 仓库（只认 projects.sia.repo；顶层 repo 可能写别的仓库，不使用）就拼提交链接；再没有就是空（不借用项目 PR）
    // PR 的 agency：事件 project > Run 已确定的项目 > config 里唯一的项目 > 空串（页面显示“未知”，不算 SIA）
    // 导出脚本从 project_pr_merged 事件取 pr/pr_number/number（缺了从 url 里的 /pull/N 解析）、title、pr_url/url
  ],
  "decisions": [                                // 可缺。决策记录
    { "at": "...", "kind": "approved", "subject": "…", "reason": "…", "by": "decision-maker", "waited_seconds": 12 }
    // waited_seconds 可缺：等了多久才定
    // kind：thinking（在想）| approved | rejected | answered；其它原样显示。reason、by 可缺
  ],
  "feed": [                                     // 可缺。事件流
    { "at": "...", "seat": 1, "kind": "end", "text": "#568 做完" }
    // seat 可为 null / 缺（系统事件）；kind 已知 end / release / review / deliver，其它原样显示
  ]
}
```

**校验**（`validateData`）：顶层是对象；`window.start/end` 是有效时间且 end 晚于 start；`seats` 是列表且每个元素是对象并带 `id`。任一不满足 → 退回样例并写明原因。

**当前形状里页面“推测”的部分**：`design/live-example.json` 里所有 Agent 都是空闲，所以没有 `current` 的真实样子。上面 `current` 的字段名（`item` / `title` / `station` / `model` / `last_line`）按任务单的描述定，页面也兼容 `order` 或 `id` 代替 `item`；导出脚本若用了别的字段名，改 `src/model.js` 的 `buildCurrent` 一处即可。

## 视觉

见 `AGENTS.md`。设计变量全部在 `src/styles/tokens.css`；默认深色，系统偏好浅色时换浅色。

## 没做

- 没有登录：服务只给这台电脑用，只听 127.0.0.1。
- 写操作只有两处：你点提议卡上的“提交到 GitHub”，以及 “Waiting on you” 面板里的按钮。时间线、决策栏、事件流、最近交付仍然只读，没有批准、回答之类的按钮。
- 控制台不能批准 Order，也不能改 Kernel 的配置、额度、凭据、仓库可见性。
- leader 不会主动找你：只在你发话时回一次。
- 对话里不排 Markdown 格式（leader 被要求写纯文本）。
- leader 的会话在 Claude Code 那边过期或被清掉后，接着说会失败；这时对话里会写明原因，但还没有“从头开始新会话”的按钮（要清掉 `~/.sia-console/chat.json` 里的 `sessionId`）。
