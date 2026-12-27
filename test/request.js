// How the server tests reach a started server: over a real connection to 127.0.0.1 when the machine allows one.
// Some sandboxes let a process listen but refuse every connect (EPERM), even to itself. There the same request
// is handed to the server's own function for it (test/launch.py), so the checks still run.
import http from "node:http";
import { stateFrom } from "../src/state.js";

const servers = new Map();
let connectRefused = false;

/** Call once per started server, { port, link, tell }: a request to its port has its key, and can be told to it when connecting is not allowed. */
export function register(server) {
  servers.set(server.port, { key: server.link.split("#key=")[1], tell: server.tell });
  return server;
}

const answer = ({ status, headers, text }) => ({ status, headers, text, json: () => JSON.parse(text) });
const payload = (body) => (body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body));

function overSocket(port, { method, path, headers, body }) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, method, path, headers }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (d) => (text += d));
      res.on("end", () => resolve(answer({ status: res.statusCode, headers: res.headers, text })));
    });
    req.on("error", reject);
    req.end(payload(body));
  });
}

/** One request, as the page sends it: with the key that came with the link. A header that is null is left out. */
export async function request(port, { method = "GET", path = "/", headers = {}, body } = {}) {
  const all = { Host: `127.0.0.1:${port}`, "X-SIA-Key": servers.get(port)?.key, ...headers };
  const r = { method, path, headers: Object.fromEntries(Object.entries(all).filter(([, v]) => v != null)), body };
  if (!connectRefused) {
    try {
      return await overSocket(port, r);
    } catch (e) {
      // Refused before anything was sent, so the server never saw this request: handing it over is not a repeat.
      if (!(e.code === "EPERM" && e.syscall === "connect")) throw e;
      connectRefused = true;
    }
  }
  return answer(await servers.get(port).tell({ ask: { ...r, body: payload(body) } }));
}

/** The state of a page that was opened just now: what it makes of the server's answer. With `moves` it has `became`, as the page's store gets it. */
export async function stateOn(port, { visit = null, ...more } = {}) {
  const ask = async (path, { body }) => {
    const { status, json } = await request(port, { method: "POST", path, body, headers: { Origin: `http://127.0.0.1:${port}`, "Content-Type": "application/json" } });
    return { ok: status < 400, status, json: async () => json() };
  };
  return (await stateFrom(ask)("/api/desk", { body: { visit, ...more } })).json();
}
