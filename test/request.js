// How the server tests reach a started server: over a real connection to 127.0.0.1 when the machine allows one.
// Some sandboxes let a process listen but refuse every connect (EPERM), even to itself. There the same request
// is handed to the server's own request handler (`handle` from startServer), so the checks still run.
import http from "node:http";
import { Readable } from "node:stream";

const handlers = new Map();
const keys = new Map();
let connectRefused = false;

/** Call once per started server, so a request to its port can be handed over when connecting is not allowed. */
export function register(server) {
  handlers.set(server.port, server.handle);
  keys.set(server.port, server.link.split("#key=")[1]);
  return server;
}

const lower = (headers) => Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
const answer = (status, headers, text) => ({ status, headers, text, json: () => JSON.parse(text) });
const payload = (body) => (body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body));

function overSocket(port, { method, path, headers, body }) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, method, path, headers }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (d) => (text += d));
      res.on("end", () => resolve(answer(res.statusCode, res.headers, text)));
    });
    req.on("error", reject);
    req.end(payload(body));
  });
}

function handedOver(port, { method, path, headers, body }) {
  return new Promise((resolve, reject) => {
    const handle = handlers.get(port);
    if (!handle) return reject(new Error(`no registered server on port ${port}`));
    const text = payload(body);
    const req = Object.assign(Readable.from(text === undefined ? [] : [Buffer.from(text)]), { method, url: path, headers: lower(headers) });
    const parts = [];
    const onClose = [];
    let status = 0;
    let sent = {};
    const res = {
      headersSent: false,
      writeHead(code, h = {}) {
        status = code;
        sent = lower(h);
        res.headersSent = true;
        return res;
      },
      write(d) {
        parts.push(Buffer.from(d));
        return true;
      },
      end(d) {
        if (d !== undefined) parts.push(Buffer.from(d));
        res.writableFinished = true;
        onClose.forEach((f) => f());
        resolve(answer(status, sent, Buffer.concat(parts).toString("utf8")));
      },
      on(event, f) {
        if (event === "close") onClose.push(f);
        return res;
      },
    };
    Promise.resolve(handle(req, res)).catch(reject);
  });
}

/** One request, as the page sends it: with the key that came with the link. A header that is null is left out. */
export async function request(port, { method = "GET", path = "/", headers = {}, body } = {}) {
  const all = { Host: `127.0.0.1:${port}`, "X-SIA-Key": keys.get(port), ...headers };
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
  return handedOver(port, r);
}
