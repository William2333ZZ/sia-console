// Local server for the console: serves the page and a chat with SIA's leader.
// Listens on 127.0.0.1 only and answers only this machine's own page (Host and Origin checked), opened with the link it prints.
// Start: `npm start -- --home <SIA home>` (server/cli.js has the options).
import http from "node:http";
import net from "node:net";
import { readFileSync, mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join, resolve, extname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { cardTarget, parseReply, replaceCard, PROPOSAL_KINDS } from "../src/chat.js";
import { KEY_HEADER } from "../src/key.js";
import { buildTurnPrompt, summarizeStatus, systemPrompt } from "./context.js";
import { leaderArgs, runLeader } from "./leader.js";
import { fetchGoal, fetchOpenIssues, createIssue } from "./github.js";
import { loadChat, saveChat, step, localIso } from "./store.js";
import { addOrder, runSia, saidOf } from "./sia.js";
import { readHome, setupNeeded, shellWord } from "./home.js";
import { hasProgram } from "./programs.js";
import { startOptions } from "./cli.js";
import { ON_ITEM, ON_ORDER, siaCommand, orderRequest, kernelChanges, resumableRuns, unapprovedOrders } from "../src/waiting.js";
import { clickProblem, digestOf, readInbox } from "./inbox.js";
import { MAY_APPROVE, orderMoves } from "./orders.js";
import { startExporter } from "./exporter.js";
import { worktreeLooks } from "./worktrees.js";
import { issueLists } from "./issues.js";
import { deskReader } from "./desk.js";
import { SIA_ITSELF } from "../src/projects.js";
import { orderName } from "../src/issues.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const TURN_TIMEOUT_MS = 10 * 60 * 1000;
const TEXT_MAX = 8000;
const BODY_LIMIT = 64 * 1024;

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
  if (host !== `127.0.0.1:${port}`) return "host";
  if (origin === undefined) return method === "GET" || method === "HEAD" ? null : "origin";
  return origin === `http://${host}` ? null : "origin";
}

const NEEDS_LINK = "This page opens only with its link. The link is in the terminal where the page was started. You can also run the same command again: it shows a link that works.";

function sameKey(given, key) {
  const [a, b] = [Buffer.from(String(given ?? ""), "latin1"), Buffer.from(key)];
  return a.length === b.length && timingSafeEqual(a, b);
}

const PORTS = [49152, 65536]; // nobody registers a service here
const TRIES = 20;

/** Whether something answers on this port already. A program that listens on every address of this computer does not keep the server from listening beside it. */
const answers = (port) =>
  new Promise((ok) => {
    const s = net.connect(port, "127.0.0.1");
    for (const [event, answered] of [["connect", true], ["error", false]]) s.once(event, () => ok(answered) ?? s.destroy());
  });

/**
 * Listens on `port`, or without one on a random free one, so that each start has an address of its own. A page that an agent put on
 * an earlier address stays there in the browser, and would get the next link. The system's own choice of a free port can be steered
 * by taking many; for the same reason this one gives up after a few tries.
 */
async function listen(server, port) {
  for (let left = port ? 1 : TRIES; left > 0; left--) {
    const at = port || randomInt(...PORTS);
    if (await answers(at)) continue;
    const taken = await new Promise((ok, fail) => {
      server.once("error", (e) => (e.code === "EADDRINUSE" ? ok(true) : fail(e)));
      server.listen(at, "127.0.0.1", () => ok(false));
    });
    server.removeAllListeners("error");
    if (!taken) return at;
  }
  throw new Error(port ? `Port ${port} is already in use. Leave out --port, and the page gets a free one.` : `No free port was found in ${TRIES} tries. See what listens on so many: lsof -iTCP -sTCP:LISTEN`);
}

const HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
};
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8" };

/** The page itself, which knows nothing of the home. Only this is served without the key. */
function pageFile(path) {
  if (path === "/" || path === "/index.html") return join(ROOT, "index.html");
  return /^\/src\/(?:styles\/)?[a-z0-9-]+\.(?:js|css)$/.test(path) ? join(ROOT, path) : null;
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

/** `config` is what startOptions gives (server/cli.js), plus `beside`: where a clone of SIA may be (see readHome). `mayApprove` is for tests. */
export async function startServer({ beside = null, mayApprove = MAY_APPROVE, ...config }) {
  const { home, stateDir } = config;
  const leaderDir = join(stateDir, "leader");
  mkdirSync(leaderDir, { recursive: true, mode: 0o700 });
  const chatFile = join(stateDir, "chat.json");
  const env = childEnv(process.env, config.proxy);
  let chat = loadChat(chatFile);
  saveChat(chatFile, chat);
  let turn = null;
  const key = randomBytes(32).toString("base64url"); // the server has it in memory only; AGENTS.md says who else keeps it
  let listenPort = 0;
  let exporter = null;

  /** What the console works with right now. The home is read again each time, so a project connected later is there. */
  function known() {
    const at = readHome(home, { beside });
    const sia = config.sia ?? at.sia;
    return {
      home: at,
      sia,
      typed: sia ? `${shellWord(sia)} --home ${shellWord(at.dir)}` : null, // what a person types where a text says `sia`
      program: sia ? shellWord(sia) : null, // the same for a command about no home, or about another one
      goalRepo: config.goalRepo ?? at.goalRepo,
      places: config.orderRepos?.map((repo) => ({ id: repo, name: repo, where: repo, labels: [] })) ?? at.places,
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

  /** Files one issue or Order. In a repository: { url, number }. In the home itself: { said }, what `sia` answered. */
  async function fileAt(place, { title, body }, labels) {
    if (place.where !== null) return createIssue({ repo: place.where, title, body, labels }, env).finally(() => lists.sooner(place.where));
    const { sia, setup } = known();
    if (setup) throw new Error(`${setup.text} ${setup.command}`);
    return { said: saidOf(await addOrder({ bin: sia, home, dir: stateDir, place, title, body, env })) };
  }

  // ---- The owner's commands. Messages are in English, like the page. ----
  let last = Promise.resolve();
  /** One command at a time, in the order they came: a page that closes sends all its moves at once. */
  const inTurn = (f) => (last = last.then(f, f));

  async function listWaiting(res) {
    const { home: at, sia, typed, program, goalRepo, places, setup } = known();
    const [inbox, issues] = await Promise.all([
      setup ? null : readInbox({ bin: sia, home, env }).catch((e) => ({ error: e.message })),
      goalRepo ? fetchOpenIssues(goalRepo, env) : null,
    ]);
    const questions = !issues
      ? null
      : issues.error
        ? { repo: goalRepo, error: issues.error }
        : { repo: goalRepo, list: issues.list.filter((i) => Number.isSafeInteger(i.number) && i.labels.includes("question")).map((i) => ({ number: i.number, title: i.title, url: `https://github.com/${goalRepo}/issues/${i.number}` })) };
    let runs = [];
    let orders = [];
    let kernel = [];
    let runsError = null;
    if (!setup) {
      try {
        const live = JSON.parse(readFileSync(config.liveJson, "utf8"));
        runs = resumableRuns(live, inbox.items ?? null);
        orders = unapprovedOrders(live);
        kernel = kernelChanges(live);
      } catch (e) {
        runsError = e.code === "ENOENT" ? `${config.liveJson} does not exist` : e.message;
      }
    }
    send(res, 200, { setup, home: { dir: at.dir, local: at.local, serial: at.serial, sia: typed, program }, gh: hasProgram("gh", env), inbox, orders, kernel, questions, runs, runsError, places });
  }

  /** Files an Order, and approves it when the person said that work starts. Answers with SIA's name for it, or null when that is not known. */
  async function fileOrder(res, body) {
    const { home: at, places, setup } = known();
    const asked = orderRequest(body, places);
    if (asked.error) return send(res, asked.moved ? 409 : 400, { error: asked.error });
    const place = places.find((p) => p.id === asked.repo);
    const starts = body.approve === true;
    if (starts && !mayApprove) return send(res, 409, { error: "This page does not approve Orders. Nothing was filed." });
    if ((place.where === null || starts) && setup) return send(res, 409, { error: `${setup.text} ${setup.command}` });
    const digest = digestOf([asked.title, asked.body]);
    let filed;
    let order = null;
    try {
      filed = await fileAt(place, asked, place.labels);
      const queue = at.queues.find((q) => q.projects.includes(place.id));
      if (queue) order = filed.number ? orderName(queue, filed.number) : lists.nameOf(queue, digest);
    } catch (e) {
      if (!filed) return send(res, 502, { error: e.message });
    }
    const { url, number, said } = filed;
    const result = said ?? `Filed ${place.where}#${number}. It is not approved: it has to be approved before work starts.`;
    if (!starts) return send(res, 200, { result, order, url });
    const approved = order ? await runCommand("approve", { order, digest }) : { error: "The page could not tell its number." };
    if (approved.error) return send(res, 502, { error: `It is filed${order ? ` as ${order}` : ""}, and it waits for a yes: SIA did not start it. ${approved.error}`, order, url });
    send(res, 200, { result: approved.result, order, url });
  }

  /** Runs one of SIA's commands for a click that still counts: { status, result } or { status, error }. */
  async function runCommand(action, body) {
    const command = siaCommand(action, body);
    if (command.error) return { status: 400, error: command.error };
    const { home: at, sia, typed, setup } = known();
    if (setup) return { status: 409, error: `${setup.text} ${setup.command}` };
    if (action === "resume" && at.serial) return { status: 409, error: `This SIA does one Run at a time, so resuming one lasts as long as the Run. Type it in a terminal: ${typed} ${command.args.join(" ")}` };
    const run = { bin: sia, home, env };
    try {
      const problem = ON_ITEM.includes(action) ? clickProblem(await readInbox(run), body) : ON_ORDER.includes(action) ? await orders.problem(action, body, { bin: sia, queues: at.queues }) : null;
      if (problem) return { status: 409, error: problem };
      return { status: 200, result: saidOf(await runSia({ ...run, args: command.args })) };
    } catch (e) {
      return { status: 502, error: e.message };
    } finally {
      lists.sooner();
    }
  }

  function commandApi(res, action, body) {
    if (action === "list") return listWaiting(res);
    if (action === "order") return inTurn(() => fileOrder(res, body));
    const run = async () => {
      const { status, ...said } = await runCommand(action, body);
      send(res, status, said);
    };
    return action === "stop" ? run() : inTurn(run); // to stop everything waits for nothing
  }

  const looks = worktreeLooks({ home, env });
  const lists = issueLists({ liveJson: config.liveJson, env });
  const orders = orderMoves({ home, env, lists, mayApprove });
  /** What the page may offer of what the console can have SIA do. */
  async function able({ sia, setup }) {
    return setup ? { ask: true } : { ask: true, answer: true, order: await orders.able(sia), approve: mayApprove };
  }
  const state = deskReader({ lists, looks, able });

  async function listWorktrees(res, { project }) {
    const { home } = known();
    if (project !== SIA_ITSELF && !home.projects.includes(project)) return send(res, 404, { error: home.error ?? "this SIA home has no such project" });
    let live = null;
    try {
      live = JSON.parse(readFileSync(config.liveJson, "utf8"));
    } catch {} // the page says itself that the data cannot be read; the person's own folder is still there
    try {
      send(res, 200, await looks.look(project, live));
    } catch (e) {
      send(res, 502, { error: e.message });
    }
  }

  async function api(req, res, path) {
    if (path === "/api/chat" && req.method === "GET") return send(res, 200, { leader: hasProgram("claude", env), messages: chat.messages, busy: turn !== null, partial: turn?.partial ?? "" });
    if (path === "/api/export" && req.method === "GET") return send(res, 200, exporter ? { enabled: true, ...exporter.status() } : { enabled: false });
    const card = /^\/api\/proposals\/(p-[0-9a-f-]{36})\/(file|discard)$/.exec(path);
    const command = /^\/api\/(?:waiting\/(list|answer|accept|reject|stop|resume|abandon|order)|order\/(approve|drop|hold|back|first)|(pause))$/.exec(path);
    const worktrees = path === "/api/worktrees";
    const issues = path === "/api/issues";
    const whole = path === "/api/desk";
    if (path !== "/api/chat" && !card && !command && !worktrees && !issues && !whole) return send(res, 404, { error: "No such endpoint." });
    if (req.method !== "POST") return send(res, 405, { error: "Method not allowed." });
    if (!/^application\/json\b/.test(req.headers["content-type"] ?? "")) return send(res, 415, { error: "The request must be JSON." });
    const body = await readJson(req);
    if (body === undefined) return send(res, 400, { error: "The request is not valid JSON." });
    if (command) return commandApi(res, command[1] ?? command[2] ?? command[3], body);
    if (worktrees) return listWorktrees(res, Object(body));
    if (issues) return send(res, 200, await lists.list(known()));
    if (whole) return send(res, 200, await state.read(known(), Number.isFinite(body?.visit) ? body.visit : null));
    if (!card) return startTurn(res, body);
    return card[2] === "file" ? fileCard(res, card[1]) : discardCard(res, card[1]);
  }

  async function handle(req, res) {
    const path = req.url.split("?")[0];
    if (req.headers.host === `localhost:${listenPort}` && path === "/") return res.writeHead(307, { ...HEADERS, Location: `http://127.0.0.1:${listenPort}/` }).end();
    if (allowedRequest({ method: req.method, host: req.headers.host, origin: req.headers.origin }, listenPort)) return send(res, 403, { error: "Only requests from this page on this computer are accepted." });
    const page = pageFile(path);
    if (!page && !sameKey(req.headers[KEY_HEADER.toLowerCase()], key)) return send(res, 401, { error: NEEDS_LINK });
    if (path.startsWith("/api/")) return api(req, res, path);
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { error: "Method not allowed." });
    const file = page ?? (path === "/data/live.json" ? config.liveJson : null);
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
  listenPort = await listen(server, config.port);
  if (config.exportSeconds > 0) exporter = startExporter({ home, out: config.liveJson, everyMs: config.exportSeconds * 1000, extraArgs: config.exportArgs, env });
  let closing = null;
  return {
    port: listenPort,
    link: `http://127.0.0.1:${listenPort}/#key=${key}`,
    // The handler every request goes through (all checks included). Tests use it where connecting is not allowed.
    handle: onRequest,
    close: () =>
      (closing ??= Promise.all([
        exporter?.stop(),
        looks.stop(),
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
    const s = await startServer({ ...options, beside: join(ROOT, "../sia") });
    console.log(`SIA console: ${s.link}\nThe link is the key to the page: whoever has it can do there what you can, until the console stops.\nSIA home: ${options.home}\nIts chat is kept in ${options.stateDir}. Ctrl+C stops the console.`);
    if (options.unused) console.log(options.unused);
    if (options.port) console.log(`Port ${options.port} is the same at every start. If an agent ever had a page of its own there in your browser, that page would get this link. Without --port each start has a new address.`);
    for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => s.close().then(() => process.exit(0)));
  } catch (e) {
    console.error(`Not started: ${e.message}`);
    process.exit(1);
  }
}
