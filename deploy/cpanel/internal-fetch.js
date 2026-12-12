// Lets Next.js reach itself under Passenger / LiteSpeed.
//
// After a server action calls redirect(), Next fetches the target page from its own "private origin"
// (http://localhost:PORT) so the answer carries the new page. Passenger hands the app its own socket,
// so nothing listens on that port: the fetch fails ("failed to get redirect response … ECONNREFUSED")
// and the browser has to reload the whole page. Here those requests go to the same Next request handler
// over a private Unix socket in ./tmp — no TCP port is opened and nothing outside this account can reach it.
//
// Must be required BEFORE server.js. If anything fails, fetch behaves as it did without this file.
"use strict";
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const { Readable } = require("node:stream");

const TIMEOUT_MS = 30_000;
let mainServer = null;
let socketPath = null;

// remember the server Next creates (the first one)
const createServer = http.createServer;
http.createServer = function (...args) {
  const server = createServer.apply(this, args);
  if (!mainServer) {
    mainServer = server;
    openInternalSocket();
  }
  return server;
};

function openInternalSocket() {
  let target;
  if (process.platform === "win32") {
    target = `\\\\.\\pipe\\bijoy-internal-${process.pid}`;
  } else {
    const dir = path.join(__dirname, "tmp");
    fs.mkdirSync(dir, { recursive: true });
    removeStaleSockets(dir);
    target = path.join(dir, `internal-${process.pid}.sock`);
    process.on("exit", () => fs.rmSync(target, { force: true }));
  }
  const inner = createServer((req, res) => mainServer.emit("request", req, res));
  inner.on("error", (e) => console.error("[startup] internal socket unavailable:", e.message));
  // net's listen, not http's: Passenger / LiteSpeed take over http.Server#listen for the public socket
  net.Server.prototype.listen.call(inner, target, () => {
    socketPath = target;
  });
  inner.unref();
}

/** Sockets left behind by processes that no longer run. */
function removeStaleSockets(dir) {
  for (const f of fs.readdirSync(dir)) {
    const m = /^internal-(\d+)\.sock$/.exec(f);
    if (!m) continue;
    try {
      process.kill(Number(m[1]), 0); // still running
    } catch {
      fs.rmSync(path.join(dir, f), { force: true });
    }
  }
}

function isOwnOrigin(url) {
  const origin = process.env.__NEXT_PRIVATE_ORIGIN;
  try {
    return Boolean(origin) && url.origin === new URL(origin).origin;
  } catch {
    return false;
  }
}

function viaSocket(url, headers) {
  return new Promise((resolve, reject) => {
    const out = Object.fromEntries(new Headers(headers));
    out.host = url.host;
    delete out.connection;
    delete out["content-length"];
    delete out["accept-encoding"]; // unlike fetch, http.request does not decompress
    const req = http.request({ socketPath, path: url.pathname + url.search, method: "GET", headers: out, timeout: TIMEOUT_MS }, (res) => {
      const h = new Headers();
      for (let i = 0; i < res.rawHeaders.length; i += 2) h.append(res.rawHeaders[i], res.rawHeaders[i + 1]);
      const empty = res.statusCode === 204 || res.statusCode === 304;
      if (empty) res.resume();
      resolve(new Response(empty ? null : Readable.toWeb(res), { status: res.statusCode, headers: h }));
    });
    req.on("timeout", () => req.destroy(new Error("internal request timed out")));
    req.on("error", reject);
    req.end();
  });
}

const realFetch = globalThis.fetch;
globalThis.fetch = function (input, init) {
  if (socketPath && (typeof input === "string" || input instanceof URL) && (init?.method ?? "GET") === "GET") {
    let url;
    try {
      url = new URL(input);
    } catch {
      return realFetch(input, init);
    }
    if (isOwnOrigin(url)) return viaSocket(url, init?.headers);
  }
  return realFetch(input, init);
};
