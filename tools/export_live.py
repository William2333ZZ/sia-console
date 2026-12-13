#!/usr/bin/env python3
"""决定方用：把 SIA 的交付记录（events.jsonl）导出成 console 页面读的 live.json。

只读记录，不碰 Kernel 的状态，不读任何凭据。console 项目读不到 Kernel 存储（ADR-0006），
所以数据由这个脚本从外面导出；以后换成 Kernel 自己的导出命令，格式保持这一份。

用法：export_live.py <sia-home> <输出文件> [--window 分钟] [--watch 秒] [--sia-repo owner/name]
  --pipeline 名字=文件路径（可重复）：把某个 Agency 的 pipeline.json 原样放进输出的 pipelines[名字]；读不到或字段不对时该名字下是 {"error": "……"}。
  --line <console.json>（值里没有 “=” 或本身是存在的文件）：Line 包原样放进输出的 line（stations：站名、颜色、state / why）；读不到或读坏时不写 line，并在 warnings 里写明。Run 的每一段优先用 call_started 里的 station，没有再按角色推。
  --line Agency名=Line名（可重复）：该 Agency 的 Run 和各段写 line 字段（如 harmony=android-to-harmony）；没给的 Agency 取它 pipeline.json 里的 line，再没有就是 default（默认产线）。
  --sia-repo：SIA 自己的 Run 的单链接来源（也可在 config.json 顶层写 "sia_repo"）；都没有时 SIA 的 Run 的 ref 为 null。
"""
import json
import os
import re
import sys
import time
from datetime import datetime, timedelta
from pathlib import Path

ROLE_STATION = {"implementer": "implement", "reviewer": "review", "triage": "triage"}
MACHINE = "local"
HARNESS_NAMES = {"claude-code": "Claude Code", "codex": "Codex", "opencode": "OpenCode"}
DELIVERABLE_LIMIT = 60  # “最近交付”最多导出多少条（新的在前）
MIN_SEG = 15 # 秒：比这短的一下（两次调用之间的空隙那种）并进前一段；不改任何一段是哪一站


def ts(s):
    return datetime.fromisoformat(s)


def short(s, n):
    s = re.sub(r"\s+", " ", str(s or "")).strip()
    return s if len(s) <= n else s[: n - 1] + "…"


def first_sentence(s, n=90):
    """说明的第一句：到第一个句末标点或换行为止；再按 n 截断。"""
    text = re.sub(r"^#+\s*改了什么\s*", "", str(s or "").strip())
    text = next((ln.strip() for ln in text.splitlines() if ln.strip()), "")
    m = re.search(r"[。！？!?]|\.(?:\s|$)", text)
    if m:
        text = text[: m.end()]
    return short(text, n)


def model_name(e):
    """一条 call_started 记录写的模型名（model 字段，字符串）；没写或不是字符串就是空串。"""
    m = e.get("model")
    return m.strip() if isinstance(m, str) else ""


def first_of(e, *keys):
    for k in keys:
        if e.get(k) not in (None, ""):
            return e[k]
    return None


def read_json(path: Path, warnings, what, default):
    """读一个 JSON 文件；读不到或读坏就在 warnings 里记一句，返回 default，不抛错。"""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except OSError:
        warnings.append(f"读不到 {what}")
        return default
    except ValueError:
        warnings.append(f"{what} 读坏了（不是合法的 JSON）")
        return default
    if not isinstance(data, type(default)):
        warnings.append(f"{what} 读坏了（顶层类型不对）")
        return default
    return data


def load(home: Path, warnings=None):
    """读 events.jsonl。读不到：返回空列表并记 warning；个别行读坏（不是 JSON、不是对象、没有 time/event）：跳过并记一条 warning。"""
    warnings = [] if warnings is None else warnings
    out, bad = [], 0
    try:
        with open(home / "kernel/records/events.jsonl", encoding="utf-8") as f:
            for line in f:
                if not line.strip():
                    continue
                try:
                    e = json.loads(line)
                    if not isinstance(e, dict):
                        raise ValueError
                    e["time"], e["event"]
                    ts(e["time"])
                except (ValueError, KeyError, TypeError):
                    bad += 1
                    continue
                out.append(e)
    except (OSError, UnicodeDecodeError):
        warnings.append("读不到 events.jsonl")
    if bad:
        warnings.append(f"events.jsonl 有 {bad} 行读不懂，已跳过")
    return out


RUN_STATES = ("running", "waiting", "succeeded", "stopped")


def ticket_url(cfg, agency, item):
    """单的链接：配置里该 Agency 写了 repo（owner/name）才拼；没有就是 None，页面只显示单号。
    SIA 自己（agency 为 sia）的仓库可以写在 projects.sia.repo（优先），也可以用 --sia-repo 参数（传进 cfg["_sia_repo"]）或配置顶层的 sia_repo。
    projects.sia 不算项目：项目列表（agencies、PR 归属兜底）都排除它。"""
    proj = (cfg.get("projects") or {}).get(agency)
    repo = proj.get("repo") if isinstance(proj, dict) else None
    if not repo and agency == "sia":
        repo = cfg.get("_sia_repo") or cfg.get("sia_repo")
    if not repo or item is None:
        return None
    return f"https://github.com/{repo}/issues/{item}"


def pr_agency(e, r, projects):
    """PR 属于哪个 Agency：事件自带 project > Run 已确定的项目 > 配置里只有一个项目就是它 > 空串（未知）。
    合并的是项目的 PR，所以不会兜底成 sia。"""
    if e.get("project"):
        return e["project"]
    if r.get("agency_known"):
        return r["agency"]
    return projects[0] if len(projects) == 1 else ""


def version_link(e, r, cfg):
    """SIA 换版条目的链接：事件自带 link/url > 事件带提交号且配置写了 SIA 仓库（只认 projects.sia.repo，顶层 repo 可能被用来写别的仓库，不用）时拼提交链接 > 空串。不借用同一 Run 合并的项目 PR（那不是 SIA 这一版的改动）。"""
    link = first_of(e, "link", "url")
    if link:
        return str(link)
    sha = first_of(e, "commit", "sha", "commit_sha")
    proj = (cfg.get("projects") or {}).get("sia")
    repo = proj.get("repo") if isinstance(proj, dict) else None
    if sha and repo:
        return f"https://github.com/{repo}/commit/{sha}"
    return ""


def run_stations(run_segs, nowi):
    """一次 Run 的各站：按开始时间排序，同一站接着做、或已经结束的很短一下并进前一站（和时间线同一规则）。
    还在做的站 end 为 None（页面按 generated_at 算）。"""
    out = []
    for s in sorted(run_segs, key=lambda x: x["start"]):
        dur = (ts(s["end"] or nowi) - ts(s["start"])).total_seconds()
        p = out[-1] if out else None
        if p and (p["station"] == s["station"] or (dur < MIN_SEG and s["end"])):
            p["end"] = s["end"]
            continue
        out.append({"station": s["station"], "start": s["start"], "end": s["end"]})
    return out


def run_list(runs, segs, releases, cfg, start, nowi, line_of=lambda r: "default"):
    """窗口内出现过的 Run（有段与窗口相交，或还在做 / 等决定，或窗口内结束）各一条。"""
    rel = {r["run"]: r for r in releases}
    out = []
    for a, r in runs.items():
        mine = [s for s in segs if s["run"] == a]
        live = r["state"] in ("running", "waiting")
        # 停下的 Run 没有 attempt_ended：用暂停时刻当结束时间，详情的总时长才不会一直涨
        ended = r["ended"] or (r.get("paused_at") if r["state"] == "stopped" else None)
        in_window = any(ts(s["end"] or nowi) >= start for s in mine) or (ended and ts(ended) >= start)
        if not (live or in_window):
            continue
        state = r["state"]  # 未知的 status 原样导出，页面原样显示
        v = rel.get(a)
        if v:
            result = f"换上第 {v['version']} 版：{v['summary']}"
        elif live:
            result = ""
        else:
            word = {"succeeded": "做完", "failed": "没做成", "stopped": "停下"}.get(state, "结束")
            result = word + (f"：{r['last']}" if r["last"] else "")
        out.append({"id": a, "category": r["category"], "line": line_of(r), "item": r["item"], "ref": ticket_url(cfg, r["agency"], r["item"]),
                    "title": short(r["title"], 60), "agency": r["agency"], "seat": r["seat"], "state": state,
                    "started": r["started"], "ended": ended, "stations": run_stations(mine, nowi),
                    "result": short(result, 140), "link": r.get("pr_url") or (v["version"] if v else None)})
    out.sort(key=lambda x: x["started"] or "")
    return out


def build(home: Path, window_min: int, sia_repo=None, now=None, lines=None):
    """now 只给测试用：带时区的 datetime；默认取当前时间。
    lines：{Agency 名: Line 名}；Run 和各段的 line 字段按所属 Agency 从这里取，没有就是 default（默认产线）。"""
    lines = lines or {}

    def line_of(r):
        return lines.get(r["agency"]) or "default"

    warnings = []
    ev = load(home, warnings)
    cfg = read_json(home / "kernel/config.json", warnings, "config.json", {})
    if sia_repo:
        cfg["_sia_repo"] = sia_repo
    agent = cfg.get("agent")
    slots = (agent.get("slots") if isinstance(agent, dict) else None) or []
    projects = sorted(k for k in (cfg.get("projects") or {}).keys() if k != "sia")  # sia 是 SIA 自己，不是项目
    now = now or datetime.now().astimezone()
    start = now - timedelta(minutes=window_min)
    day0 = now.replace(hour=0, minute=0, second=0, microsecond=0)

    runs = {}  # attempt -> info
    segs = []  # dict(seat, run, station, start, end)
    open_seg = {}  # attempt -> seg
    releases, decisions, feed, deliverables = [], [], [], []
    thinking = {}  # key -> decision (未定的)
    version = None
    versions_today = 0
    paused = []

    def run(a):
        return runs.setdefault(a, {"id": a, "seat": None, "item": None, "title": "", "agency": "sia", "category": "line",
                                   "programs": {}, "state": "running", "last": "", "started": None, "ended": None,
                                   "model": "", "models": {}})

    def close(a, t):
        s = open_seg.pop(a, None)
        if s:
            s["end"] = t
            if t <= s["start"]:  # 同一秒里开始又结束的站：时间线上画不出来，页面会当成坏数据报出来
                segs.remove(s)

    def begin(a, station, t, label=None):
        r = run(a)
        cur = open_seg.get(a)
        if cur and cur["station"] == station:
            return
        close(a, t)
        s = {"seat": r["seat"], "run": a, "station": station, "start": t, "end": None, "label": label}
        open_seg[a] = s
        segs.append(s)

    for e in ev:
        t, k, a = e["time"], e["event"], e.get("attempt")
        if k == "attempt_started":
            r = run(a)
            r["started"] = t
            req = str(e.get("request", ""))
            m = re.match(r"#(\d+)\s*(.*)", req)
            r["item"], r["title"] = (int(m.group(1)), m.group(2)) if m else (None, req)
            if "[console]" in req or e.get("project"):
                r["agency"] = e.get("project") or "console"
                r["agency_known"] = True
        elif k == "project_started":
            run(a)["agency"] = e.get("project", "console")
            run(a)["agency_known"] = True
        elif k == "picking_started":
            r = run(a)
            r["category"], r["title"] = "picking", "选活"
            begin(a, "pick", t)
        elif k == "programs_assigned":
            r = run(a)
            r["seat"] = int(e.get("slot", 0)) + 1
            r["programs"] = e.get("programs") or {}
            for s in segs:
                if s["run"] == a and s["seat"] is None:
                    s["seat"] = r["seat"]
        elif k == "call_started":
            r = run(a)
            if r["category"] != "picking":
                named = e.get("station")  # 事件自己写了站名就用它；没有照旧按角色推
                station = named.strip() if isinstance(named, str) and named.strip() else ROLE_STATION.get(e.get("role"), "implement")
                begin(a, station, t)
            r["role"] = e.get("role")
            r["harness"] = e.get("adapter")
            # 模型名只取记录里写的：这次调用的 model 字段；没写就是空，不猜
            r["model"] = model_name(e)
            if r["model"] and isinstance(e.get("role"), str) and e["role"]:
                r["models"][e["role"]] = r["model"]
        elif k == "call_finished":
            run(a)["last"] = short(e.get("output"), 120)
        elif k in ("candidate_checks_started", "self_check_started", "kernel_checks_started"):
            begin(a, "check", t)
            if k == "kernel_checks_started":
                run(a)["last"] = "候选 Kernel 已批准，正在跑换上前的完整检查"
        elif k in ("landing_queued", "landing_turn"):
            begin(a, "land", t)
        elif k == "attempt_paused":
            close(a, t)
            r = run(a)
            r["state"] = "waiting" if e.get("status") == "waiting" else "stopped"
            r["paused_at"] = t
            r["last"] = short(e.get("reason"), 120)
            if r["state"] == "waiting":
                begin(a, "wait", t)
        elif k == "attempt_resumed":
            close(a, t)
            run(a)["state"] = "running"
            runs[a]["paused_at"] = None
            runs[a]["last"] = ""
        elif k == "version_installed":
            version = int(e["version"])
            note = re.sub(r"^#+\s*改了什么\s*", "", str(e.get("change_note", "")).strip())
            r = run(a)
            releases.append({"version": version, "at": t, "summary": short(note, 90), "run": a,
                             "item": r["item"], "seat": r["seat"]})
            deliverables.append({"at": t, "agency": "sia", "kind": "version", "number": version,
                                 "summary": first_sentence(note), "run": a, "seat": r["seat"],
                                 "link": version_link(e, r, cfg)})
            if ts(t) >= day0:
                versions_today += 1
            feed.append({"at": t, "seat": r["seat"], "kind": "release", "text": f"换上第 {version} 版"})
        elif k == "project_pr_merged":
            r = run(a)
            r["pr_url"] = e.get("pr_url") or e.get("url") or e.get("html_url") or r.get("pr_url")
            link = str(first_of(e, "pr_url", "url", "link") or "")
            number = first_of(e, "pr", "pr_number", "number")
            if number is None:
                m = re.search(r"/pull/(\d+)", link)
                number = m.group(1) if m else None
            try:
                number = int(number) if number is not None else None
            except (TypeError, ValueError):
                number = None
            agency = pr_agency(e, r, projects)
            deliverables.append({"at": t, "agency": agency, "kind": "pr", "number": number,
                                 "summary": short(first_of(e, "title", "pr_title") or r["title"], 90),
                                 "run": a, "seat": r["seat"], "link": link})
            feed.append({"at": t, "seat": r["seat"], "kind": "deliver", "text": f"{agency or '项目'}：PR 已合并"})
        elif k == "attempt_ended":
            close(a, t)
            r = run(a)
            r["state"], r["ended"] = e.get("status", "ended"), t
            if r["category"] != "picking":
                feed.append({"at": t, "seat": r["seat"], "kind": "end",
                             "text": f"#{r['item']} " + {"succeeded": "做完", "failed": "没做成"}.get(e.get("status"), "结束")})
        elif k == "segment_ended":
            r = run(a)
            feed.append({"at": t, "seat": r["seat"], "kind": "review", "text": short(e.get("reason"), 60)})
        elif k == "item_approved":
            decisions.append({"at": t, "kind": "approved", "subject": f"#{e.get('issue')}", "reason": "", "by": "decision-maker"})
        elif k == "label_rejected":
            decisions.append({"at": t, "kind": "rejected", "subject": f"#{e.get('issue')}",
                              "reason": short(e.get("note"), 100), "by": "decision-maker"})
            thinking.pop(a, None)
        elif k == "question_answered":
            decisions.append({"at": t, "kind": "answered", "subject": f"第 {int(a[2:])} 次 Run 的提问",
                              "reason": short(e.get("answer"), 100), "by": "decision-maker"})
            thinking.pop(a, None)
        elif k == "order_answered":
            decisions.append({"at": t, "kind": "approved" if e.get("approved") else "rejected",
                              "subject": f"#{e.get('issue')}", "reason": "选活提的单", "by": "decision-maker"})
        elif k in ("kernel_op_waiting", "question_asked", "picking_ask"):
            thinking[a] = {"at": t, "kind": "thinking",
                           "subject": short(e.get("question") or e.get("text") or f"第 {int(a[2:])} 次 Run 在等决定", 60),
                           "reason": "", "by": "decision-maker"}
        elif k == "decision_traced":
            thinking.pop(a, None)
        elif k == "dispatch_paused":
            paused.append(e.get("program"))
        elif k in ("dispatch_unpaused", "dispatch_resumed"):
            paused = [p for p in paused if p != e.get("program")]

    titles = {r["item"]: r["title"] for r in runs.values() if r["item"]}
    for d in decisions:
        m = re.match(r"#(\d+)$", d["subject"])
        if m and titles.get(int(m.group(1))):
            d["subject"] += " " + short(titles[int(m.group(1))], 40)

    nowi = now.isoformat(timespec="seconds")
    seats = []
    for i, sl in enumerate(slots):
        sid = i + 1
        harness = sl.get("implementer", "claude-code")
        mine = [s for s in segs if s["seat"] == sid and ts(s["end"] or nowi) >= start]
        live = [r for r in runs.values() if r["seat"] == sid and r["state"] in ("running", "waiting")]
        cur = max(live, key=lambda r: r["started"] or "") if live else None
        models = {}  # 角色 -> 记录里这一行最近一次用的模型；记录没写模型时是空对象
        for r in sorted((r for r in runs.values() if r["seat"] == sid), key=lambda r: r["started"] or ""):
            models.update(r["models"])
        seat = {"id": sid, "name": f"{sid} 号 {HARNESS_NAMES.get(harness, harness)}", "harness": harness, "machine": MACHINE,
                "agency": sl.get("agency", "sia"),
                "models": models,
                "state": "idle" if not cur else ("waiting" if cur["state"] == "waiting" else "busy"),
                "current": None, "segments": []}
        if cur:
            seat["agency"] = cur["agency"]
            seat["current"] = {"run": cur["id"], "item": cur["item"], "title": short(cur["title"], 60),
                               "category": cur["category"], "line": line_of(cur), "station": (open_seg.get(cur["id"]) or {}).get("station"),
                               "model": cur["model"], "since": cur["started"],
                               "last_line": cur["last"]}
        merged = []
        for s in sorted(mine, key=lambda x: x["start"]):
            p = merged[-1] if merged else None
            dur = (ts(s["end"] or nowi) - ts(s["start"])).total_seconds()
            if p and p["run"] == s["run"] and p["end"] and (p["station"] == s["station"] or (dur < MIN_SEG and s["end"])):
                p["end"] = s["end"]  # 同一站接着做，或很短的一下：并进前一段
                continue
            merged.append(dict(s))
        for s in merged:
            r = runs[s["run"]]
            seat["segments"].append({"run": s["run"], "item": r["item"], "title": short(r["title"], 40),
                                     "agency": r["agency"], "category": r["category"], "line": line_of(r), "station": s["station"],
                                     "start": max(s["start"], start.isoformat(timespec="seconds")),
                                     # 还在进行的一段：结束时间写成“现在”，页面才会把它画到“现在”线
                                     "end": s["end"] or nowi, "live": s["end"] is None and r["state"] in ("running", "waiting")})
        seats.append(seat)

    cut = start.isoformat(timespec="seconds")
    # 决策以决定方的待办记录为准（记录里有每一项问了什么、怎么答的、什么时候答的）。
    decisions, pend = [], []
    inbox = read_json(home / "kernel/channel/inbox.json", warnings, "inbox.json", {}).get("items") or []
    bad_items = 0
    for it in inbox:
        try:
            issue = it.get("issue")
            subject = (f"#{issue} " + short(titles.get(int(issue), ""), 40)).strip() if issue else \
                short(it.get("question") or it.get("what") or it.get("content"), 60)
            if it.get("status") == "pending":
                pend.append({"at": it.get("asked_at"), "kind": "thinking", "subject": subject, "reason": "", "by": "decision-maker"})
            elif it.get("status") == "answered" and (it.get("answered_at") or "") >= day0.isoformat():
                kind = "answered" if it.get("kind") == "question" else ("approved" if it.get("approved") else "rejected")
                decisions.append({"at": it["answered_at"], "kind": kind, "subject": subject,
                                  "reason": short(it.get("answer") or it.get("note"), 110), "by": "decision-maker",
                                  "waited_seconds": int((ts(it["answered_at"]) - ts(it["asked_at"])).total_seconds())})
        except (AttributeError, KeyError, ValueError, TypeError):
            bad_items += 1
    if bad_items:
        warnings.append(f"inbox.json 有 {bad_items} 项读不懂，已跳过")
    decisions.sort(key=lambda d: d["at"])
    usage = []
    try:
        plan = read_json(home / "kernel/state/plan.json", warnings, "plan.json", {})
        for prog, rec in sorted(plan.items()):
            w = (rec.get("windows") or {}).get("seven_day") or {}
            used, cap = rec.get("tokens_today"), rec.get("tokens_limit")
            if all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in (used, cap)) and cap > 0:
                # 今天用了多少词元 / 上限：原样给数，不换算成百分比
                usage.append({"harness": prog, "tokens_today": used, "tokens_limit": cap})
            elif "used_percent" in w:
                usage.append({"harness": prog, "percent": round(w["used_percent"]), "window_days": 7,
                              "resets_at": datetime.fromtimestamp(w["resets_at"]).astimezone().isoformat(timespec="minutes")})
    except (OSError, ValueError, KeyError, TypeError):
        pass
    return {
        "generated_at": nowi,
        "window": {"start": cut, "end": nowi, "minutes": window_min},
        "agencies": ["sia"] + projects,
        "version": {"current": version, "today": versions_today},
        # 顶层 runs 是窗口内出现过的 Run 列表（详情用）；累计数、在忙数挪到 run_stats
        "runs": run_list(runs, segs, releases, cfg, start, nowi, line_of),
        "run_stats": {"total": len(runs), "active": sum(1 for s in seats if s["state"] != "idle")},
        "capacity": usage,
        "paused": sorted(set(p for p in paused if p)),
        "seats": seats,
        "releases": releases[-12:][::-1],
        "deliverables": sorted(deliverables, key=lambda d: ts(d["at"]), reverse=True)[:DELIVERABLE_LIMIT],
        "decisions": (decisions[-40:] + pend)[::-1],
        "feed": [f for f in feed if f["at"] >= cut][-40:][::-1],
        "warnings": warnings,
    }


def write_atomic(data, out: Path):
    """先写临时文件再改名：读的一方永远看不到写了一半的文件；失败时删掉临时文件、原文件不动。"""
    tmp = out.with_suffix(out.suffix + ".tmp")
    try:
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
        os.replace(tmp, out)
    except BaseException:
        tmp.unlink(missing_ok=True)
        raise


def load_pipeline(path: Path):
    """读一份流水线文件（形状见 README“流水线”）：原样返回；读不到、解析失败、字段不对时返回 {"error": "……"}，不抛错。"""
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except OSError:
        return {"error": f"读不到 {path}"}
    except ValueError:
        return {"error": f"{path} 读坏了（不是合法的 JSON）"}
    if not isinstance(data, dict):
        return {"error": "顶层不是对象"}
    if not isinstance(data.get("stages"), list):
        return {"error": "缺少 stages 列表"}
    if not all(isinstance(s, dict) for s in data["stages"]):
        return {"error": "stages 里有不是对象的项"}
    for key in ("flow", "owner_needs"):
        if key in data and (not isinstance(data[key], list) or not all(isinstance(x, dict) for x in data[key])):
            return {"error": f"{key} 不是对象列表"}
    return data


def raw_pipeline_line(path: Path):
    """校验没过的 pipeline 文件里，只要还能解析成对象，就取它顶层的 line；取不到返回 None。"""
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    ln = data.get("line") if isinstance(data, dict) else None
    return ln.strip() if isinstance(ln, str) and ln.strip() else None


def parse_pipeline_args(argv):
    """收集所有 --pipeline 名字=文件路径；格式不对（没有 = 或名字为空）抛 ValueError。"""
    specs = []
    for i, a in enumerate(argv):
        if a == "--pipeline":
            val = argv[i + 1] if i + 1 < len(argv) else ""
            name, sep, path = val.partition("=")
            if not sep or not name.strip() or not path:
                raise ValueError(f"--pipeline 要写成 名字=文件路径，收到：{val!r}")
            specs.append((name.strip(), path))
    return specs


def is_line_file_arg(val):
    """--line 的值是 Line 包文件（console.json）而不是 Agency名=Line名：没有 “=”，或者它本身就是一个存在的文件。"""
    return "=" not in val or Path(val).is_file()


def parse_line_file_args(argv):
    """--line 后面跟的是文件路径的那些值（最后一个生效）；没有返回 None。"""
    files = [argv[i + 1] for i, a in enumerate(argv) if a == "--line" and i + 1 < len(argv) and is_line_file_arg(argv[i + 1])]
    return files[-1] if files else None


def load_line_package(path, warnings):
    """读 Line 包（console.json）：合法返回原内容；读不到、读坏、形状不对返回 None 并在 warnings 里写明，不抛错。"""
    what = f"Line 包 {path}"
    data = read_json(Path(path), warnings, what, {})
    if not data:
        if not any(what in w for w in warnings):
            warnings.append(f"{what} 是空的")
        return None
    if "stations" in data:
        sts = data["stations"]
        if not isinstance(sts, list) or not all(isinstance(s, dict) for s in sts):
            warnings.append(f"{what} 的 stations 不是对象列表，已忽略整个 Line 包")
            return None
    return data


def parse_line_args(argv):
    """收集所有 --line Agency名=Line名，返回 {Agency: Line}（值是 Line 包文件的不算）；格式不对抛 ValueError。"""
    out = {}
    for i, a in enumerate(argv):
        if a == "--line":
            val = argv[i + 1] if i + 1 < len(argv) else ""
            if val and is_line_file_arg(val):
                continue
            name, sep, line = val.partition("=")
            if not sep or not name.strip() or not line.strip():
                raise ValueError(f"--line 要写成 Agency名=Line名，收到：{val!r}")
            out[name.strip()] = line.strip()
    return out


def main(argv):
    if len(argv) < 3:
        print(__doc__)
        return 2
    try:
        pipelines = parse_pipeline_args(argv)
        explicit_lines = parse_line_args(argv)
        line_file = parse_line_file_args(argv)
    except ValueError as e:
        print(e, file=sys.stderr)
        return 2
    home, out = Path(argv[1]), Path(argv[2])
    window = int(argv[argv.index("--window") + 1]) if "--window" in argv else 60
    every = float(argv[argv.index("--watch") + 1]) if "--watch" in argv else 0
    sia_repo = argv[argv.index("--sia-repo") + 1] if "--sia-repo" in argv else None
    while True:
        export_round(home, out, window, sia_repo, pipelines, explicit_lines, line_file)
        if not every:
            return 0
        time.sleep(every)


def export_round(home, out, window, sia_repo, pipelines, explicit_lines, line_file):
    """导出一轮：读输入、build、原子写 out。main 的 --watch 和 tools/serve.py 都调它。"""
    loaded = {name: load_pipeline(Path(p)) for name, p in pipelines}  # 每轮重读：流水线文件会随工作推进而变
    # Line 名：--line 优先；没给的 Agency 取它 pipeline.json 里的 line（校验没过的文件也尽量取到它写的 line）
    paths = dict(pipelines)
    lines, notes = {}, []
    for n, p in loaded.items():
        broken = set(p) == {"error"}
        own = raw_pipeline_line(Path(paths[n])) if broken else (p["line"].strip() if isinstance(p.get("line"), str) and p["line"].strip() else None)
        if own:
            lines[n] = own
        elif broken and n not in explicit_lines:
            notes.append(f"pipeline {n} 读坏了（{p['error']}），拿不到它的 line，该 Agency 的 Run 按默认产线显示")
        # 区块标题只读 pipelines[名字].line（读坏的也一样）：自己的 line，没有就用 --line 的值补上
        shown = own or explicit_lines.get(n)
        if shown and not (isinstance(p.get("line"), str) and p["line"].strip()):
            loaded[n] = {**p, "line": shown}
    lines.update(explicit_lines)
    data = build(home, window, sia_repo, lines=lines)
    data["warnings"].extend(notes)
    if line_file:  # 每轮重读；读不到时不写 line 键，页面和没给 --line 时一样
        pkg = load_line_package(line_file, data["warnings"])
        if pkg is not None:
            data["line"] = pkg
    if loaded:
        data["pipelines"] = loaded
    for n in sorted(set(paths) - set(data["agencies"])):
        data["warnings"].append(f"pipeline 名 {n} 与任何 Agency 名都对不上，它的 line 不会用于 Run（pipeline 名必须等于 Agency 名）")
    write_atomic(data, out)


if __name__ == "__main__":
    sys.exit(main(sys.argv))
