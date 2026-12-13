// Local server for the console: serves the page and a chat with SIA's leader.
// Listens on 127.0.0.1 only and answers only this machine's own page (Host and Origin checked).
// Start: `npm start` (state in ~/.sia-console) or `node server/main.js --port N --state DIR`.
import http from "node:http";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join, isAbsolute, resolve, extname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import { parseReply, replaceCard, PROPOSAL_KINDS } from "../src/chat.js";
import { buildTurnPrompt, summarizeStatus, systemPrompt } from "./context.js";
import { leaderArgs, runLeader } from "./leader.js";
import { fetchGoal, fetchOpenIssues, createIssue } from "./github.js";
import { loadChat, saveChat, step, localIso } from "./store.js";
import { runSia, resultLine } from "./sia.js";
import { parseInbox, siaCommand, orderRequest, resumableRuns } from "../src/waiting.js";
import { startExporter } from "./exporter.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DEFAULTS = {
  port: 8790,
  goalRepo: "William2333ZZ/sia-goal",
  orderRepos: ["William2333ZZ/sia"],
  liveJson: join(ROOT, "data/live.json"),
  model: null,
  proxy: null,
  readDirs: [],
  siaHome: null,
  siaBin: null,
  exportSeconds: 5,
  exportArgs: [],
};
const RAW_MAX = 20000;
const TURN_TIMEOUT_MS = 10 * 60 * 1000;
const TEXT_MAX = 8000;
const BODY_LIMIT = 64 * 1024;
const REPO = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;

/** Reads <stateDir>/config.json over the defaults; refuses to start on anything it does not understand. */
function readConfig(stateDir) {
  const file = join(stateDir, "config.json");
  let raw = {};
  if (existsSync(file)) {
    try {
      raw = JSON.parse(readFileSync(file, "utf8"));
    } catch (e) {
      throw new Error(`${file} is not valid JSON: ${e.message}`);
    }
  }
  const c = { ...DEFAULTS, ...raw };
  const unknown = Object.keys(raw).filter((k) => !Object.hasOwn(DEFAULTS, k));
  const problems = [
    unknown.length > 0 && `unknown settings: ${unknown.join(", ")}`,
    !(Number.isInteger(c.port) && c.port >= 0 && c.port <= 65535) && "port must be an integer from 0 to 65535",
    !(typeof c.goalRepo === "string" && REPO.test(c.goalRepo)) && "goalRepo must be owner/name",
    !(Array.isArray(c.orderRepos) && c.orderRepos.every((r) => typeof r === "string" && REPO.test(r))) && "orderRepos must be a list of owner/name",
    !(typeof c.liveJson === "string" && isAbsolute(c.liveJson)) && "liveJson must be an absolute path",
    c.model !== null && !(typeof c.model === "string" && /^[\w.[\]-]+$/.test(c.model)) && "model is malformed",
    c.proxy !== null && !(typeof c.proxy === "string" && /^https?:\/\/[\w.-]+:\d+\/?$/.test(c.proxy)) && "proxy must be http://host:port",
    !(Array.isArray(c.readDirs) && c.readDirs.every((d) => typeof d === "string" && isAbsolute(d))) && "readDirs must be a list of absolute paths",
    c.siaHome !== null && !(typeof c.siaHome === "string" && isAbsolute(c.siaHome)) && "siaHome must be an absolute path",
    c.siaBin !== null && !(typeof c.siaBin === "string" && isAbsolute(c.siaBin)) && "siaBin must be an absolute path",
    !(typeof c.exportSeconds === "number" && Number.isFinite(c.exportSeconds) && c.exportSeconds >= 0) && "exportSeconds must be a number, 0 or more (0 = no export)",
    !(Array.isArray(c.exportArgs) && c.exportArgs.every((a) => typeof a === "string" && !a.includes("\0"))) && "exportArgs must be a list of strings",
    Array.isArray(c.exportArgs) && c.exportArgs.includes("--watch") && "exportArgs must not have --watch (the interval is exportSeconds)",
  ].filter(Boolean);
  if (problems.length) throw new Error(`${file} has problems: ${problems.join("; ")}`);
  return c;
}

// The leader and gh get a clean environment: login, locale and proxy only.
// Nothing from a parent Claude Code session (bare mode, base URL, session ids) leaks in.
const PASS_ENV = /^(HOME|USER|LOGNAME|SHELL|PATH|TMPDIR|LANG|LC_\w+|TERM|TZ|CLAUDE_CONFIG_DIR|CLAUDE_CODE_OAUTH_TOKEN|GH_TOKEN|GITHUB_TOKEN|GH_HOST|GH_CONFIG_DIR|https?_proxy|HTTPS?_PROXY|all_proxy|ALL_PROXY|no_proxy|NO_PROXY)$/;
function childEnv(env, proxy) {
  const out = Object.fromEntries(Object.entries(env).filter(([k]) => PASS_ENV.test(k)));
  const local = "127.0.0.1,localhost,::1";
  return proxy ? { ...out, HTTPS_PROXY: proxy, HTTP_PROXY: proxy, https_proxy: proxy, http_proxy: proxy, NO_PROXY: local, no_proxy: local } : out;
}

/** null when the request comes from this machine's own page; otherwise why it is refused. */
export function allowedRequest({ method, host, origin }, port) {
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  if (!hosts.includes(host)) return "host";
  if (origin === undefined) return method === "GET" || method === "HEAD" ? null : "origin";
  return hosts.some((h) => origin === `http://${h}`) ? null : "origin";
}

const HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
};
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8" };

function staticFile(path, config) {
  if (path === "/" || path === "/index.html") return join(ROOT, "index.html");
  if (/^\/src\/(?:styles\/)?[a-z0-9-]+\.(?:js|css)$/.test(path)) return join(ROOT, path);
  if (path === "/data/sample.json") return join(ROOT, "data/sample.json");
  if (path === "/data/live.json") return config.liveJson;
  return null;
}

function send(res, status, body) {
  res.writeHead(status, { ...HEADERS, "Content-Type": TYPES[".json"] });
  res.end(JSON.stringify(body));
}

function readJson(req) {
  return new Promise((done) => {
    let size = 0;
    const parts = [];
    req.on("data", (d) => {
      size += d.length;
      if (size <= BODY_LIMIT) parts.push(d);
    });
    req.on("end", () => {
      if (size > BODY_LIMIT) return done(undefined);
      try {
        done(JSON.parse(Buffer.concat(parts).toString("utf8")));
      } catch {
        done(undefined);
      }
    });
  });
}

function readStatus(file) {
  try {
    return { text: summarizeStatus(JSON.parse(readFileSync(file, "utf8")), Date.now()) };
  } catch (e) {
    return { error: e.code === "ENOENT" ? `no ${file}` : e.message };
  }
}

const REFUSED = { invalid: "This card is malformed and cannot be filed.", discarded: "This card was discarded.", filing: "Filing now, wait a moment." };

export async function startServer({ stateDir, port }) {
  const config = readConfig(stateDir);
  if (port !== undefined && !(Number.isInteger(port) && port >= 0 && port <= 65535)) throw new Error(`bad port: ${port}`);
  const leaderDir = join(stateDir, "leader");
  mkdirSync(leaderDir, { recursive: true, mode: 0o700 });
  const chatFile = join(stateDir, "chat.json");
  const env = childEnv(process.env, config.proxy);
  let chat = loadChat(chatFile);
  saveChat(chatFile, chat);
  let turn = null;
  let listenPort = 0;
  let exporter = null;

  const update = (fn) => {
    chat = fn(chat);
    saveChat(chatFile, chat);
  };
  const findCard = (id) => chat.messages.flatMap((m) => m.proposals ?? []).find((p) => p.id === id);
  const setCard = (next) => {
    update((c) => ({ ...c, messages: replaceCard(c.messages, next) }));
    return next;
  };

  async function runTurn(text, onDelta) {
    let message;
    try {
      const [goal, issues] = await Promise.all([fetchGoal(config.goalRepo, env), fetchOpenIssues(config.goalRepo, env)]);
      const prompt = buildTurnPrompt({ at: localIso(), goalRepo: config.goalRepo, goal, issues, status: readStatus(config.liveJson), ownerText: text });
      const args = leaderArgs({ prompt, system: systemPrompt(config), sessionId: chat.sessionId, model: config.model, readDirs: config.readDirs });
      const r = await runLeader({ args, cwd: leaderDir, env, timeoutMs: TURN_TIMEOUT_MS, onDelta });
      const parsed = parseReply(r.text, config);
      const proposals = parsed.proposals.map((p) => ({ id: `p-${randomUUID()}`, ...p }));
      message = { id: `m-${randomUUID()}`, role: "leader", at: localIso(), text: parsed.text, proposals, ...(r.error ? { error: r.error } : {}) };
      update((c) => ({ ...c, sessionId: r.sessionId ?? c.sessionId, messages: [...c.messages, message] }));
    } catch (e) {
      message = { id: `m-${randomUUID()}`, role: "leader", at: localIso(), text: "", proposals: [], error: `Server error: ${e.message}` };
      update((c) => ({ ...c, messages: [...c.messages, message] }));
    }
    return message;
  }

  function startTurn(res, body) {
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (!text || text.length > TEXT_MAX) return send(res, 400, { error: `Say something (${TEXT_MAX} characters at most).` });
    if (turn) return send(res, 409, { error: "leader is still replying. Send when it has finished." });
    const owner = { id: `m-${randomUUID()}`, role: "owner", at: localIso(), text };
    update((c) => ({ ...c, messages: [...c.messages, owner] }));
    const current = { partial: "", listeners: new Set([res]) };
    turn = current;
    const emit = (event) => current.listeners.forEach((r) => r.write(`${JSON.stringify(event)}\n`));
    res.on("close", () => current.listeners.delete(res));
    res.writeHead(200, { ...HEADERS, "Content-Type": "application/x-ndjson; charset=utf-8" });
    emit({ type: "owner", message: owner });
    runTurn(text, (d) => {
      current.partial += d;
      emit({ type: "delta", text: d });
    }).then((message) => {
      turn = null;
      emit({ type: "done", message });
      current.listeners.forEach((r) => r.end());
    });
  }

  async function fileCard(res, id) {
    const card = findCard(id);
    if (!card) return send(res, 404, { error: "No such card." });
    if (card.status === "filed") return send(res, 200, { proposal: card });
    const filing = step(card, "file");
    if (!filing) return send(res, 409, { error: REFUSED[card.status] ?? "This card cannot be filed now.", proposal: card });
    const kind = Object.hasOwn(PROPOSAL_KINDS, card.kind) ? PROPOSAL_KINDS[card.kind] : null;
    const allowed = kind && (kind.target === "goal" ? card.repo === config.goalRepo : config.orderRepos.includes(card.repo));
    if (!allowed) return send(res, 409, { error: `Repo ${card.repo} is no longer on the allowed list, so this cannot be filed.`, proposal: card });
    setCard(filing);
    try {
      const { url, number } = await createIssue({ repo: card.repo, title: card.title, body: card.body, labels: kind.labels }, env);
      send(res, 200, { proposal: setCard(step(filing, "filed", { url, number, filedAt: localIso() })) });
    } catch (e) {
      send(res, 502, { proposal: setCard(step(filing, "failed", { error: e.message })) });
    }
  }

  function discardCard(res, id) {
    const card = findCard(id);
    if (!card) return send(res, 404, { error: "No such card." });
    const next = step(card, "discard");
    if (!next) return send(res, 409, { error: REFUSED[card.status] ?? "This card is already filed.", proposal: card });
    send(res, 200, { proposal: setCard(next) });
  }

  // ---- "Waiting on you": the owner's remaining terminal commands. Messages are in English, like the panel. ----
  const configFile = join(stateDir, "config.json");
  const sia = (args) => runSia({ bin: config.siaBin, home: config.siaHome, args, env });
  let siaBusy = false;

  async function listWaiting(res) {
    const missing = ["siaHome", "siaBin"].filter((k) => !config[k]);
    const [inbox, issues] = await Promise.all([
      missing.length ? null : sia(["inbox"]).then((out) => ({ ...parseInbox(out), raw: out.slice(0, RAW_MAX) }), (e) => ({ error: e.message })),
      fetchOpenIssues(config.goalRepo, env),
    ]);
    const questions = issues.error
      ? { repo: config.goalRepo, error: issues.error }
      : { repo: config.goalRepo, list: issues.list.filter((i) => Number.isSafeInteger(i.number) && i.labels.includes("question")).map((i) => ({ number: i.number, title: i.title, url: `https://github.com/${config.goalRepo}/issues/${i.number}` })) };
    let runs = [];
    let runsError = null;
    if (!missing.length) {
      try {
        runs = resumableRuns(JSON.parse(readFileSync(config.liveJson, "utf8")), inbox.items && !inbox.unread ? inbox.items : null);
      } catch (e) {
        runsError = e.code === "ENOENT" ? `${config.liveJson} does not exist` : e.message;
      }
    }
    send(res, 200, { configFile, missing, inbox, questions, runs, runsError, repos: config.orderRepos });
  }

  async function waitingApi(res, action, body) {
    if (action === "list") return listWaiting(res);
    if (action === "order") {
      const order = orderRequest(body, config.orderRepos);
      if (order.error) return send(res, 400, { error: order.error });
      try {
        const { url, number } = await createIssue({ ...order, labels: [] }, env);
        return send(res, 200, { result: `Filed ${order.repo}#${number}. It is not approved: it has to be approved before work starts.`, url });
      } catch (e) {
        return send(res, 502, { error: e.message });
      }
    }
    const command = siaCommand(action, body);
    if (command.error) return send(res, 400, { error: command.error });
    const missing = ["siaHome", "siaBin"].filter((k) => !config[k]);
    if (missing.length) return send(res, 409, { error: `Set ${missing.join(" and ")} in ${configFile} first.` });
    if (siaBusy) return send(res, 409, { error: "Another command is still running. Wait for it to finish." });
    siaBusy = true;
    try {
      send(res, 200, { result: resultLine(await sia(command.args)) });
    } catch (e) {
      send(res, 502, { error: e.message });
    } finally {
      siaBusy = false;
    }
  }

  async function api(req, res, path) {
    if (path === "/api/chat" && req.method === "GET") return send(res, 200, { messages: chat.messages, busy: turn !== null, partial: turn?.partial ?? "" });
    if (path === "/api/export" && req.method === "GET") return send(res, 200, exporter ? { enabled: true, ...exporter.status() } : { enabled: false });
    const card = /^\/api\/proposals\/(p-[0-9a-f-]{36})\/(file|discard)$/.exec(path);
    const waiting = /^\/api\/waiting\/(list|answer|accept|reject|stop|resume|abandon|order)$/.exec(path);
    if (path !== "/api/chat" && !card && !waiting) return send(res, 404, { error: "No such endpoint." });
    if (req.method !== "POST") return send(res, 405, { error: "Method not allowed." });
    if (!/^application\/json\b/.test(req.headers["content-type"] ?? "")) return send(res, 415, { error: "The request must be JSON." });
    const body = await readJson(req);
    if (body === undefined) return send(res, 400, { error: "The request is not valid JSON." });
    if (waiting) return waitingApi(res, waiting[1], body);
    if (!card) return startTurn(res, body);
    return card[2] === "file" ? fileCard(res, card[1]) : discardCard(res, card[1]);
  }

  async function handle(req, res) {
    if (allowedRequest({ method: req.method, host: req.headers.host, origin: req.headers.origin }, listenPort)) return send(res, 403, { error: "Only requests from this page on this computer are accepted." });
    const path = req.url.split("?")[0];
    if (path.startsWith("/api/")) return api(req, res, path);
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { error: "Method not allowed." });
    const file = staticFile(path, config);
    const data = file && (await readFile(file).catch(() => null));
    if (!data) return send(res, 404, { error: "No such file." });
    res.writeHead(200, { ...HEADERS, "Content-Type": TYPES[extname(path === "/" ? "/index.html" : path)] });
    res.end(req.method === "HEAD" ? undefined : data);
  }

  const onRequest = (req, res) =>
    handle(req, res).catch((e) => {
      console.error(e);
      if (!res.headersSent) send(res, 500, { error: "Server error." });
      else res.end();
    });
  const server = http.createServer(onRequest);
  await new Promise((ok, fail) => {
    server.once("error", (e) => fail(e.code === "EADDRINUSE" ? new Error(`Port ${port ?? config.port} is already in use.`) : e));
    server.listen(port ?? config.port, "127.0.0.1", ok);
  });
  listenPort = server.address().port;
  // With siaHome set the server keeps liveJson fresh itself; without it nothing is exported, as before.
  if (config.siaHome && config.exportSeconds > 0) exporter = startExporter({ home: config.siaHome, out: config.liveJson, everyMs: config.exportSeconds * 1000, extraArgs: config.exportArgs, env });
  let closing = null;
  return {
    port: listenPort,
    // The handler every request goes through (all checks included). Tests use it where connecting is not allowed.
    handle: onRequest,
    close: () =>
      (closing ??= Promise.all([
        exporter?.stop(),
        new Promise((ok) => {
          server.close(() => ok());
          server.closeAllConnections();
        }),
      ])),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const stateDir = resolve(opt("--state") ?? join(homedir(), ".sia-console"));
  try {
    mkdirSync(stateDir, { recursive: true, mode: 0o700 });
    const s = await startServer({ stateDir, port: opt("--port") === undefined ? undefined : Number(opt("--port")) });
    console.log(`SIA console: http://127.0.0.1:${s.port}/ (chat and settings in ${stateDir}; Ctrl+C stops it)`);
    for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => s.close().then(() => process.exit(0)));
  } catch (e) {
    console.error(`Not started: ${e.message}`);
    process.exit(1);
  }
}
