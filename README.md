# SIA console

SIA（Super Intelligent Agency）的交互前端。当前只有一个页面：**控制台**——深色为默认，**席位时间线**是主角，旁边是只读的决策栏和事件流，下面是最近换上的版本。零依赖：没有 `dependencies`，不需要 `npm install`。

## 运行

需要 **Node 22 或更新**（`npm test` 用 `node --test` 的文件通配）；看页面需要任意静态服务（下面用 Python 举例）。

- **可用：静态服务**。在仓库根目录运行 `python3 -m http.server 8000`，打开 <http://127.0.0.1:8000/>。
- **不可用：直接双击打开 `index.html`（`file://`）**。浏览器会拦截 `file://` 下的 ES 模块和 `fetch`。此时页面读不到任何数据，会显示空状态。

页面每 5 秒读一次 `data/live.json`（带时间戳绕过缓存）。内容没变就什么都不做；变了只重画有变化的区块（不整页重画、不闪）。`data/live.json` 由仓库外的导出脚本写，**不提交**（已在 `.gitignore`）。读不到（文件不存在、网络错误）或格式不对（见下面“校验”）时，退回 `data/sample.json`，并在页面顶部用“样例数据”提示条写明原因；`live.json` 恢复后下一次轮询自动切回。

想看效果：`cp design/live-example.json data/live.json`。

## 测试

```
npm test
```

只用 Node 自带的 `node --test`，覆盖：时间轴换算、段的裁剪与合并、刻度、空闲时长、标签的推导与筛选（同组“或”、不同组“且”）、决策排序、数据校验与回退、渲染（正常、空列表、缺栏目、未知 Station / harness / 决策种类原样显示、输出转义、决策栏没有任何操作元素）、样式（没有散落的颜色和像素值、变量都有定义、减少动效分支、明暗两套配色对比度 >= 4.5、默认为深色）、`package.json` 无依赖且写明 Node 版本。

## 目录

```
index.html            页面骨架
src/main.js           轮询、选标签、把内容放进页面（唯一碰 DOM 的地方）
src/model.js          纯函数：原始数据 -> 视图模型（时间轴、标签、校验与回退等）
src/render.js         纯函数：视图模型 -> HTML 字符串（转义）
src/styles/tokens.css 设计变量（唯一允许写颜色值的文件）
src/styles/app.css    页面样式，只用变量
data/sample.json      样例数据（回退用，由 design/live-example.json 裁小而来，其中席位 2 被改成“在忙”以展示 current 和进行中的段）
data/live.json        实时数据（仓库外的脚本写，不提交）
design/               需求方给的方向稿和数据样例，只是参考
test/                 node --test 测试
```

## 使用说明

- **席位时间线**：每个席位一条横道，按 `id` 从小到大排，空闲的也在，不因忙闲换位置。横轴是数据里的 `window`（长短由数据定），底部是刻度，竖线是“现在”。色块是 Station：实现（实心）、审查（斜纹）、检查（点）、交付（右侧粗边）、选活（虚线框）、等决定（竖纹）；颜色之外有文字和纹理区分。太窄（小于横轴的 6%）的段不写字，**悬停或键盘聚焦**给出完整信息（Station、单号、标题、起止时间和时长、Run、类别、Agency）。同一个 Run 的各段下面有一条连续的细线串起来，相邻的 Run 深浅交替。进行中的段（`live: true`）有扫过的光和亮的右端；系统设了“减少动效”时停掉动画，只留亮的右端。换上新版本的时刻是道上的金色竖线加版本号。
- **道下一行**：在忙的显示 `current` 的单号、标题、Station、模型、`last_line`；空闲的显示“空闲了多久（自几点）”，从最后一段的结束算到 `generated_at`。
- **标签**：时间线上方，分 Harness / 模型 / 机器 / Agency / 类别五组，选项从数据里现算（出现一个新 harness 或机器就多一个标签，代码里没有写死任何名字）。同一组内是“或”，不同组之间是“且”，“清除”去掉全部。被筛掉的席位隐藏，剩下的仍按 `id` 排。刷新数据后，已经不存在的选项会从选择里自动去掉。
- **窄屏（375 宽）**：席位名放在横道上方，横道占满宽度（不加横向滚动）；段按同样的比例缩小，窄的不写字，靠点按/聚焦看详情；提示框宽度限制在本条道之内。顶栏、标签、决策栏、版本条自动换行或叠成一列。
- **决策栏**只读：没有任何按钮或“等你处理”。“在想”排最前（最多列最新 6 条，免得历史记录把已有结论的挤掉），其余按时间新的在上；最多列 30 条。
- **深浅**：默认深色；系统偏好浅色时（`prefers-color-scheme: light`）换浅色一套，对比度同样 >= 4.5。

## 数据形状（`data/live.json` 与 `data/sample.json`）

时间一律是带时区的 ISO 8601 字符串。“必需”的栏目缺了或格式不对，整份数据被判为不合格（见“校验”）；其余栏目缺了只是对应区块显示空状态，不报错。未知的 Station / harness / 决策种类 / 事件种类会原样显示。

```jsonc
{
  "generated_at": "2026-12-10T13:39:17+08:00", // 数据截至；空闲时长、“现在”线都以它为基准。可缺（缺了用 window.end）
  "window": {                                   // 必需。时间线的横轴；长短由数据定
    "start": "...", "end": "...",               //   必需，end 必须晚于 start
    "minutes": 240                              //   可缺，页面自己按起止算
  },
  "agencies": ["sia"],                          // 可缺。目前页面不用
  "version": { "current": 203, "today": 100 },  // 可缺。当前版本号（大）；今天换上了几版
  "runs": { "total": 295, "active": 0 },        // 可缺。累计 Run；active 目前页面不用
  "capacity": [                                 // 可缺，可为空，可有多个。套餐用量，按 harness
    { "harness": "claude-code", "percent": 55, "window_days": 7, "resets_at": "..." } // percent 必需（0-100）；其余可缺
  ],
  "paused": ["picking"],                        // 可缺。暂停着的东西，字符串；已知 picking = 选活，其它原样显示
  "seats": [                                    // 必需（可为空列表）。每个元素必需有 id
    {
      "id": 1,                                  // 必需。排序用；数字或字符串
      "name": "席位 1",                         // 可缺，缺了用“席位 id”
      "harness": "claude-code",                 // 可缺。claude-code / codex / opencode / …，任意字符串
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
      "segments": [                             // 可缺。这个席位干过的 Station 段
        {
          "run": "a-0239", "item": 491, "title": "…", //  Run 编号；单号（可 null，如选活）；标题
          "agency": "sia",                      //   可缺；也进 Agency 标签
          "category": "line",                   //   可缺；line / picking / …，进“类别”标签
          "station": "implement",               //   implement | review | check | land | pick | wait；其它原样显示
          "start": "...", "end": "...",         //   必需，end 须晚于 start，否则这一段被丢掉
          "live": false                         //   true = 正在进行；可缺
        }
      ]
    }
  ],
  "releases": [                                 // 可缺。换上的版本
    { "version": 203, "at": "...", "summary": "…", "run": "a-0295", "item": 568, "seat": 1 } // seat 对应 seats[].id，决定标记画在哪条道上；窗口外的不画；其余可缺
  ],
  "decisions": [                                // 可缺。决策记录
    { "at": "...", "kind": "approved", "subject": "…", "reason": "…", "by": "decision-maker" }
    // kind：thinking（在想）| approved | rejected | answered；其它原样显示。reason、by 可缺
  ],
  "feed": [                                     // 可缺。事件流
    { "at": "...", "seat": 1, "kind": "end", "text": "#568 做完" }
    // seat 可为 null / 缺（系统事件）；kind 已知 end / release / review / deliver，其它原样显示
  ]
}
```

**校验**（`validateData`）：顶层是对象；`window.start/end` 是有效时间且 end 晚于 start；`seats` 是列表且每个元素是对象并带 `id`。任一不满足 → 退回样例并写明原因。

**当前形状里页面“推测”的部分**：`design/live-example.json` 里所有席位都是空闲，所以没有 `current` 的真实样子。上面 `current` 的字段名（`item` / `title` / `station` / `model` / `last_line`）按任务单的描述定，页面也兼容 `order` 或 `id` 代替 `item`；导出脚本若用了别的字段名，改 `src/model.js` 的 `buildCurrent` 一处即可。

## 视觉

见 `AGENTS.md`。设计变量全部在 `src/styles/tokens.css`；默认深色，系统偏好浅色时换浅色。

## 没做

无后端/登录、只有一页、没有任何写操作（批准、回答）；导出脚本不在本仓库。
