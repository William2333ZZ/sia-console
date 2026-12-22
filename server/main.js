// Local server for the console: serves the page and a chat with SIA's leader.
// Listens on 127.0.0.1 only and answers only this machine's own page (Host and Origin checked).
// Start: `npm start -- --home <SIA home>` (server/cli.js has the options).
import http from "node:http";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join, isAbsolute, resolve, extname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import { cardTarget, parseReply, replaceCard, PROPOSAL_KINDS } from "../src/chat.js";
import { buildTurnPrompt, summarizeStatus, systemPrompt } from "./context.js";
import { leaderArgs, runLeader } from "./leader.js";
import { fetchGoal, fetchOpenIssues, createIssue } from "./github.js";
import { loadChat, saveChat, step, localIso } from "./store.js";
import { addOrder, runSia, resultLine } from "./sia.js";
import { readHome, setupNeeded, shellWord, REPO } from "./home.js";
import { hasProgram } from "./programs.js";
import { startOptions } from "./cli.js";
import { ON_ITEM, siaCommand, orderRequest, resumableRuns, unapprovedOrders } from "../src/waiting.js";
import { clickProblem, readInbox } from "./inbox.js";
import { startExporter } from "./exporter.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
// The settings file is optional. goalRepo, orderRepos, siaHome and siaBin overrule what the SIA home and the command line say.
const DEFAULTS = {
  port: 8790,
  goalRepo: null,
  orderRepos: null,
  liveJson: null,
  model: null,
  proxy: null,
  readDirs: [],
  siaHome: null,
  siaBin: null,
  exportSeconds: 5,
  exportArgs: [],
};
const TURN_TIMEOUT_MS = 10 * 60 * 1000;
const TEXT_MAX = 8000;
const BODY_LIMIT = 64 * 1024;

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
    c.goalRepo !== null && !(typeof c.goalRepo === "string" && REPO.test(c.goalRepo)) && "goalRepo must be owner/name",
    c.orderRepos !== null && !(Array.isArray(c.orderRepos) && c.orderRepos.every((r) => typeof r === "string" && REPO.test(r))) && "orderRepos must be a list of owner/name",
    c.liveJson !== null && !(typeof c.liveJson === "string" && isAbsolute(c.liveJson)) && "liveJson must be an absolute path",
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
  // The sample is somebody else's factory: never shown in place of a home that is known
  if (path === "/data/sample.json") return config.siaHome ? null : join(ROOT, "data/sample.json");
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

/** `home` and `sia` are the command line's; they overrule the settings file. `beside`: where a clone of SIA may be (see readHome). */
export async function startServer({ stateDir, port, home = null, sia: siaBin = null, beside = null }) {
  const settings = readConfig(stateDir);
  const config = {
    ...settings,
    siaHome: home ?? settings.siaHome,
    siaBin: siaBin ?? settings.siaBin,
    liveJson: settings.liveJson ?? (home ? join(stateDir, "live.json") : join(ROOT, "data/live.json")),
  };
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

  /** What the console works with right now. The home is read again each time, so a project connected later is there. */
  function known() {
    const at = config.siaHome ? readHome(config.siaHome, { beside }) : null;
    const sia = config.siaBin ?? at?.sia ?? null;
    return {
      home: at,
      sia,
      typed: sia && at ? `${shellWord(sia)} --home ${shellWord(at.dir)}` : null, // what a person types where a text says `sia`
      goalRepo: config.goalRepo ?? at?.goalRepo ?? null,
      places: config.orderRepos?.map((repo) => ({ id: repo, name: repo, where: repo, labels: [] })) ?? at?.places ?? [],
      setup: setupNeeded(at, sia),
    };
  }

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
      const targets = known();
      const { goalRepo } = targets;
      const [goal, issues] = goalRepo ? await Promise.all([fetchGoal(goalRepo, env), fetchOpenIssues(goalRepo, env)]) : [];
      const prompt = buildTurnPrompt({ at: localIso(), goalRepo, goal, issues, status: readStatus(config.liveJson), ownerText: text });
      const args = leaderArgs({ prompt, system: systemPrompt(targets), sessionId: chat.sessionId, model: config.model, readDirs: config.readDirs });
      const r = await runLeader({ args, cwd: leaderDir, env, timeoutMs: TURN_TIMEOUT_MS, onDelta });
      const parsed = parseReply(r.text, targets);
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
    const { goalRepo, places } = known();
    // Filed only where the card said, and only while that is still a place to file to
    const place = kind?.target === "goal" ? { where: goalRepo, labels: [] } : places.find((p) => p.id === card.repo);
    if (!kind || !place || place.where !== cardTarget(card)) return send(res, 409, { error: `${cardTarget(card) ?? card.repo} is no longer on the allowed list, so this cannot be filed.`, proposal: card });
    setCard(filing);
    try {
      const filed = await fileAt(place, card, [...kind.labels, ...place.labels]);
      send(res, 200, { proposal: setCard(step(filing, "filed", { ...filed, filedAt: localIso() })) });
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

  /** Files one issue or Order. In a repository: { url, number }. In the home itself: { said }, the line `sia` answered with. */
  async function fileAt(place, { title, body }, labels) {
    if (place.where !== null) return createIssue({ repo: place.where, title, body, labels }, env);
    const { sia, setup } = known();
    if (setup) throw new Error(`${setup.text} ${setup.command}`);
    return { said: resultLine(await addOrder({ bin: sia, home: config.siaHome, dir: stateDir, place, title, body, env })) };
  }

  // ---- "Waiting on you": the owner's remaining terminal commands. Messages are in English, like the panel. ----
  let siaBusy = false;

  async function listWaiting(res) {
    const { home: at, sia, typed, goalRepo, places, setup } = known();
    const [inbox, issues] = await Promise.all([
      setup ? null : readInbox({ bin: sia, home: config.siaHome, env }).catch((e) => ({ error: e.message })),
      goalRepo ? fetchOpenIssues(goalRepo, env) : null,
    ]);
    const questions = !issues
      ? null
      : issues.error
        ? { repo: goalRepo, error: issues.error }
        : { repo: goalRepo, list: issues.list.filter((i) => Number.isSafeInteger(i.number) && i.labels.includes("question")).map((i) => ({ number: i.number, title: i.title, url: `https://github.com/${goalRepo}/issues/${i.number}` })) };
    let runs = [];
    let orders = [];
    let runsError = null;
    if (!setup) {
      try {
        const live = JSON.parse(readFileSync(config.liveJson, "utf8"));
        runs = resumableRuns(live, inbox.items ?? null);
        orders = unapprovedOrders(live);
      } catch (e) {
        runsError = e.code === "ENOENT" ? `${config.liveJson} does not exist` : e.message;
      }
    }
    send(res, 200, { setup, home: at && { dir: at.dir, local: at.local, serial: at.serial, sia: typed }, gh: hasProgram("gh", env), inbox, orders, questions, runs, runsError, places });
  }

  async function waitingApi(res, action, body) {
    if (action === "list") return listWaiting(res);
    const { home: at, sia, typed, places, setup } = known();
    if (action === "order") {
      const order = orderRequest(body, places);
      if (order.error) return send(res, order.moved ? 409 : 400, { error: order.error });
      const place = places.find((p) => p.id === order.repo);
      if (place.where === null && setup) return send(res, 409, { error: `${setup.text} ${setup.command}` });
      try {
        const { url, number, said } = await fileAt(place, order, place.labels);
        return send(res, 200, said ? { result: said } : { result: `Filed ${place.where}#${number}. It is not approved: it has to be approved before work starts.`, url });
      } catch (e) {
        return send(res, 502, { error: e.message });
      }
    }
    const command = siaCommand(action, body);
    if (command.error) return send(res, 400, { error: command.error });
    if (setup) return send(res, 409, { error: `${setup.text} ${setup.command}` });
    if (action === "resume" && at.serial) return send(res, 409, { error: `This SIA does one Run at a time, so resuming one lasts as long as the Run. Type it in a terminal: ${typed} ${command.args.join(" ")}` });
    if (siaBusy) return send(res, 409, { error: "Another command is still running. Wait for it to finish." });
    siaBusy = true;
    const run = { bin: sia, home: config.siaHome, env };
    try {
      const problem = ON_ITEM.includes(action) ? clickProblem(await readInbox(run), body) : null;
      if (problem) return send(res, 409, { error: problem });
      send(res, 200, { result: resultLine(await runSia({ ...run, args: command.args })) });
    } catch (e) {
      send(res, 502, { error: e.message });
    } finally {
      siaBusy = false;
    }
  }

  async function api(req, res, path) {
    if (path === "/api/chat" && req.method === "GET") return send(res, 200, { leader: hasProgram("claude", env), messages: chat.messages, busy: turn !== null, partial: turn?.partial ?? "" });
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
    server.once("error", (e) => fail(e.code === "EADDRINUSE" ? new Error(`Port ${port ?? config.port} is already in use. Name another one, such as --port ${(port ?? config.port) + 1}.`) : e));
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
  try {
    const options = startOptions(process.argv.slice(2), { env: process.env, cwd: process.cwd(), userHome: homedir() });
    mkdirSync(options.stateDir, { recursive: true, mode: 0o700 });
    const s = await startServer({ ...options, beside: join(ROOT, "../sia") });
    console.log(`SIA console: http://127.0.0.1:${s.port}/\n${options.home ? `SIA home: ${options.home}\n` : ""}Its chat is kept in ${options.stateDir}. Ctrl+C stops the console.`);
    for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => s.close().then(() => process.exit(0)));
  } catch (e) {
    console.error(`Not started: ${e.message}`);
    process.exit(1);
  }
}
