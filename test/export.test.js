import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { PYTHON, ROOT } from "./python.js";

const SCRIPT = new URL("../tools/export_live.py", import.meta.url).pathname;

/** 用手写事件造一个最小的 sia-home，跑导出脚本，读回 live.json。 */
function exportWith(events) {
  const home = mkdtempSync(join(tmpdir(), "sia-export-"));
  try {
    mkdirSync(join(home, "kernel/records"), { recursive: true });
    writeFileSync(join(home, "kernel/records/events.jsonl"), events.map((e) => JSON.stringify(e)).join("\n") + "\n");
    writeFileSync(join(home, "kernel/config.json"), JSON.stringify({ agent: { slots: [{}] }, projects: { console: {} } }));
    const out = join(home, "live.json");
    const r = spawnSync(PYTHON, ["-B", SCRIPT, home, out], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(readFileSync(out, "utf8"));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

const iso = (minAgo) => new Date(Date.now() - minAgo * 60000).toISOString();

test("导出：deliverables 含 SIA 换版和项目 PR，新的在前，releases 保留", () => {
  const data = exportWith([
    { time: iso(50), event: "attempt_started", attempt: "a-0001", request: "#5 做点事" },
    { time: iso(49), event: "programs_assigned", attempt: "a-0001", slot: 0, programs: {} },
    { time: iso(40), event: "version_installed", attempt: "a-0001", version: 7, change_note: "## 改了什么\n把 A 改成 B。其余细节略。\n更多" },
    { time: iso(30), event: "attempt_started", attempt: "a-0002", request: "#9 [console] 加页面", project: "console" },
    { time: iso(20), event: "project_pr_merged", attempt: "a-0002", project: "console", pr: 12, title: "加最近交付", url: "https://github.com/x/y/pull/12" },
    { time: iso(10), event: "project_pr_merged", attempt: "a-0002", project: "console", url: "https://github.com/x/y/pull/13" },
  ]);
  const d = data.deliverables;
  assert.equal(d.length, 3);
  assert.deepEqual(d.map((x) => [x.agency, x.kind, x.number]), [["console", "pr", 13], ["console", "pr", 12], ["sia", "version", 7]]);
  assert.deepEqual(Object.keys(d[1]).sort(), ["agency", "at", "kind", "link", "number", "run", "seat", "summary"]);
  assert.equal(d[1].summary, "加最近交付");
  assert.equal(d[1].link, "https://github.com/x/y/pull/12");
  assert.equal(d[1].run, "a-0002");
  assert.equal(d[1].seat, null);
  assert.equal(d[2].summary, "把 A 改成 B。");
  assert.equal(d[2].run, "a-0001");
  assert.equal(d[2].seat, 1);
  assert.equal(data.releases.length, 1);
  assert.equal(data.releases[0].version, 7);
});

test("导出：没有任何交付时 deliverables 是空数组", () => {
  assert.deepEqual(exportWith([{ time: iso(5), event: "attempt_started", attempt: "a-0001", request: "#1 x" }]).deliverables, []);
});

/** Runs these unittests with the Python that the tests use, and looks that none of its own files is left. */
const unittests = (folder, ...more) => {
  const r = spawnSync(PYTHON, ["-B", "-m", "unittest", "discover", "-s", folder, ...more], { cwd: ROOT, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /^Ran [1-9]\d* tests/m);
  assert.ok(!readdirSync(join(ROOT, folder)).includes("__pycache__"));
};
test("the tests of the tools, in Python", () => unittests("tools", "-p", "test_*.py"));
test("the tests of the page's server, in Python", () => unittests("server", "-t", "."));
