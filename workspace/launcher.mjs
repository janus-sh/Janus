import { guarded, guardReady } from "./guard.mjs";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync, accessSync, constants } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import { codex, runtime } from "./release.mjs";
import { profile, inspectHost } from "./profile.mjs";

const host = "127.0.0.1";
const station = process.env.JANUS_STATION === "1";
const checkPort = station ? 14773 : 13773;
const appPort = checkPort + 1;
const workspace = "http://" + host + ":" + appPort;
// This mode is selected by the operator, never by browser requests.
const codexMode = process.argv[2] === "--codex";
if (
  codexMode &&
  (station ||
    !readFileSync("/proc/self/cgroup", "utf8").includes(
      "::/system.slice/janus-codex.service\n",
    ))
)
  throw Error("Codex mode requires the dedicated Janus service");
// On the management host only the SSH operator can request the report.
const operator =
  station && process.env.JANUS_OPERATOR_UID
    ? Number(process.env.JANUS_OPERATOR_UID)
    : process.getuid();
const assets = new Map([
  ["/janus.svg", ["brand/Small-Horizontal-Ivory.svg", "image/svg+xml"]],
  ["/", ["index.html", "text/html"]],
  ["/style.css", ["style.css", "text/css"]],
  ["/app.js", ["app.js", "text/javascript"]],
  ["/janus.png", ["janus.png", "image/png"]],
]);

export function startWorkspace(shareLocale, signal) {
  const html = readFileSync(join(runtime, "client/index.html"), "utf8");
  const policy = codexMode ? "codex-v1" : "offline-v1";
  if (!html.includes(`<meta name="janus-policy" content="${policy}">`))
    throw Error("Client and launcher policies differ");
  const binary = join(runtime, "t3");
  for (const path of [binary, codex]) accessSync(path, constants.X_OK);
  const base = join(homedir(), ".local/share/janus");
  const options = profile(base, shareLocale, codexMode);
  const [exe, args] = guarded(
    base,
    binary,
    ["serve", "--host", host, "--port", String(appPort), "--no-browser"],
    codexMode,
  );
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, {
      ...options,
      stdio: ["ignore", "pipe", "ignore"],
      detached: true,
    });
    function stop() {
      if (!child.pid || child.exitCode !== null || child.signalCode !== null)
        return;
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch {}
    }
    const timer = setTimeout(() => {
      stop();
      reject(Error("Startup timed out"));
    }, 45000);
    signal.addEventListener("abort", stop, { once: true });
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      reject(Error("T3 exited"));
    };
    child.once("error", finish);
    child.once("exit", finish);
    const lines = createInterface({ input: child.stdout });
    lines.on("line", (line) => {
      // Leave native pairing entirely in the interactive terminal.
      if (line.startsWith("Token: ") && process.stdout.isTTY) console.log(line);
      if (line.includes("T3 Code server is ready.")) {
        clearTimeout(timer);
        resolve(undefined);
      }
    });
  });
}

// Loopback alone also accepts requests from other users of a shared Linux host.
// Check the client end, including IPv4-mapped sockets used by some browsers.
function ownedByOperator(socket) {
  const { remotePort, localPort } = socket;
  if (!remotePort || !localPort) return false;
  const hex = (port) => port.toString(16).padStart(4, "0").toUpperCase();
  for (const [table, address] of [
    ["tcp", "0100007F"],
    ["tcp6", "0000000000000000FFFF00000100007F"],
  ]) {
    try {
      const lines = readFileSync("/proc/net/" + table, "utf8").split("\n");
      for (const line of lines) {
        const fields = line.trim().split(/\s+/);
        if (
          fields[1] === address + ":" + hex(remotePort) &&
          fields[2] === address + ":" + hex(localPort) &&
          fields[3] === "01"
        )
          return Number(fields[7]) === operator;
      }
    } catch {
      /* IPv6 may be disabled. */
    }
  }
  return false;
}

export function createLauncher(
  start = startWorkspace,
  check = () => guardReady(codexMode),
  reviewOnly = false,
  online = codexMode,
) {
  const controller = new AbortController();
  let launching = false;
  let shareLocale = null;
  const server = createServer(async (req, res) => {
    const authority =
      host +
      ":" +
      /** @type {import("node:net").AddressInfo} */ (server.address()).port;
    const origin = "http://" + authority;
    const embedded =
      reviewOnly && req.method === "GET" && req.url === "/report";
    res.setHeader(
      "Content-Security-Policy",
      `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors ${embedded ? workspace : "'none'"}; base-uri 'none'; form-action 'none'`,
    );
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const reply = (status, data = {}, type = "application/json") => {
      res.writeHead(status, { "Content-Type": type });
      res.end(Buffer.isBuffer(data) ? data : JSON.stringify(data));
    };
    // A standalone --review cannot attest to a workspace started by another launcher.
    if (
      req.url === "/policy" &&
      req.method === "GET" &&
      req.headers.host === authority &&
      req.headers.origin === workspace
    ) {
      if (
        !reviewOnly ||
        shareLocale === null ||
        launching ||
        !ownedByOperator(req.socket)
      )
        return reply(403);
      res.setHeader("Access-Control-Allow-Origin", workspace);
      return reply(
        200,
        Buffer.from(online ? "codex-v1" : "offline-v1"),
        "text/plain",
      );
    }
    // On reconnect the Mac still enters via the Janus preflight, where the
    // user sees the live disclosure before opening the online workspace.
    if (!reviewOnly || online) res.setHeader("X-Janus-Policy", "preflight-v1");
    else if (shareLocale !== null && !launching)
      res.setHeader("X-Janus-Policy", "offline-v1");
    if (
      req.headers.host !== authority ||
      (req.headers.origin && req.headers.origin !== origin)
    )
      return reply(403);
    const route = embedded ? "/" : req.url;
    if (req.method === "GET" && assets.has(route)) {
      const [path, type] = assets.get(route);
      const asset = readFileSync(join(import.meta.dirname, path));
      // The Mac launcher searches for the preflight title. A read-only
      // report should never displace an existing workspace on reconnect.
      if (reviewOnly && route === "/" && (!online || embedded))
        return reply(
          200,
          Buffer.from(
            asset
              .toString()
              .replace(
                "<title>Janus · Privacy check</title>",
                "<title>Janus · Privacy report</title>",
              ),
          ),
          type,
        );
      return reply(200, asset, type);
    }
    if (
      req.method !== "POST" ||
      req.headers.origin !== origin ||
      req.headers["x-janus"] !== "1" ||
      !ownedByOperator(req.socket)
    )
      return reply(403);
    if (launching) return reply(409);
    try {
      if (req.url === "/inspect" || req.url === "/reveal") {
        const ready = check();
        return reply(200, {
          ...inspectHost(req.url === "/reveal"),
          protectedFiles: ready,
          providerAccess:
            !ready || (reviewOnly && shareLocale === null)
              ? "unverified"
              : online
                ? "codex"
                : "blocked",
          reviewOnly,
          shareLocale,
        });
      }
      if (req.url !== "/start" && req.url !== "/start/locale")
        return reply(404);
      if (reviewOnly) return reply(403);
      if (!check()) return reply(503);
      launching = true;
      shareLocale = req.url === "/start/locale";
      await start(shareLocale, controller.signal);
      reviewOnly = true;
      launching = false;
      // The workspace child owns the lifetime of the read-only report.
      server.unref();
      reply(200, { workspace });
    } catch {
      reply(503);
      if (launching) {
        controller.abort();
        server.close();
      }
    }
  });
  return {
    server,
    stop() {
      controller.abort();
      server.close();
      server.closeAllConnections();
    },
  };
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  process.umask(0o077);
  const reviewOnly = process.argv[2] === "--review";
  const { server, stop } = createLauncher(
    startWorkspace,
    () => guardReady(codexMode),
    reviewOnly,
  );
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  process.once("SIGHUP", stop);
  server.listen(checkPort, host, () =>
    console.log(
      reviewOnly
        ? `Open http://127.0.0.1:${checkPort} for a read-only privacy report.`
        : `Open http://127.0.0.1:${checkPort} to review privacy. Keep this terminal open for pairing.`,
    ),
  );
}
