import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLauncher } from "./launcher.mjs";
import { profile, inspectHost } from "./profile.mjs";
import { codex } from "./release.mjs";

test(
  "the launcher rejects cross-origin requests, duplicate starts and unknown assets",
  { timeout: 10000 },
  async (t) => {
    let launches = 0,
      ready;
    const { server, stop } = createLauncher((locale) => {
      assert.equal(locale, true);
      launches++;
      return new Promise((resolve) => {
        ready = resolve;
      });
    });
    t.after(stop);
    await new Promise((resolve) =>
      server.listen(0, "127.0.0.1", () => resolve(undefined)),
    );
    const origin =
      "http://127.0.0.1:" +
      /** @type {import("node:net").AddressInfo} */ (server.address()).port;
    const call = (path, headers = {}) =>
      fetch(origin + path, {
        method: "POST",
        headers: { origin, "X-Janus": "1", ...headers },
      });
    assert.equal((await fetch(origin + "/start")).status, 403);
    assert.equal((await fetch(origin + "/../package.json")).status, 403);
    assert.equal(
      (await call("/start", { origin: "https://example.org" })).status,
      403,
    );
    assert.equal((await call("/reveal", { "X-Janus": "" })).status, 403);
    assert.equal((await call("/start/foo")).status, 404);
    const policy = () =>
      fetch(origin + "/policy", {
        headers: { origin: "http://127.0.0.1:13774" },
      });
    assert.equal((await policy()).status, 403);
    const result = await call("/inspect");
    assert.equal(result.headers.get("cache-control"), "no-store");
    assert.ok(
      (await result.json()).system.some(
        ([name, value]) => name === "Host" && value === "Hidden",
      ),
    );
    assert.equal(launches, 0);
    assert.equal((await fetch(origin + "/report")).status, 403);
    const start = call("/start/locale");
    while (!ready) await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal((await call("/start")).status, 409);
    ready();
    assert.equal((await start).status, 200);
    const state = await (await call("/inspect")).json();
    assert.equal(state.reviewOnly, true);
    assert.equal(state.providerAccess, "blocked");
    assert.equal(await (await policy()).text(), "offline-v1");
    assert.equal((await fetch(origin + "/policy")).status, 403);
    assert.equal(state.shareLocale, true);
    assert.equal((await call("/start")).status, 403);
    assert.equal((await call("/start/locale")).status, 403);
    const report = await fetch(origin + "/report");
    assert.equal(report.status, 200);
    assert.match(
      report.headers.get("content-security-policy"),
      /frame-ancestors http:\/\/127\.0\.0\.1:13774;/,
    );
    assert.match(
      (await fetch(origin)).headers.get("content-security-policy"),
      /frame-ancestors 'none'/,
    );
    assert.equal(
      (await call("/reveal", { origin: "http://127.0.0.1:13774" })).status,
      403,
    );
    assert.equal(launches, 1);
  },
);

test("environment and configuration are private, persistent and offline", (t) => {
  const base = mkdtempSync(join(tmpdir(), "janus-test-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const { env } = profile(base, false);
  assert.equal(env.TZ, "UTC");
  assert.equal(env.LANG, "C.UTF-8");
  assert.equal(env.T3CODE_TELEMETRY_ENABLED, "false");
  assert.ok(env.HOME.startsWith(base));
  assert.ok(env.CODEX_HOME.startsWith(base));
  assert.deepEqual(Object.keys(env).sort(), [
    "CODEX_HOME",
    "HOME",
    "LANG",
    "PATH",
    "T3CODE_HOME",
    "T3CODE_TELEMETRY_ENABLED",
    "TMPDIR",
    "TZ",
  ]);
  const file = join(env.T3CODE_HOME, "userdata/settings.json");
  const saved = JSON.parse(readFileSync(file, "utf8"));
  assert.deepEqual(
    Object.keys(saved.providerInstances).filter(
      (key) => saved.providerInstances[key].enabled,
    ),
    [],
  );
  assert.equal(saved.providerInstances.codex.config.binaryPath, codex);
  saved.providerInstances.codex.enabled = true;
  saved.testPreference = "kept";
  writeFileSync(file, JSON.stringify(saved));
  profile(base, true);
  assert.equal(JSON.parse(readFileSync(file, "utf8")).testPreference, "kept");
  assert.equal(
    JSON.parse(readFileSync(file, "utf8")).providerInstances.codex.enabled,
    false,
  );
  assert.equal(Object.keys(saved.providerInstances).length, 11);
  saved.providerInstances.cursor.enabled = true;
  writeFileSync(file, JSON.stringify(saved));
  assert.throws(() => profile(base, false), /Profile has changed/);
});

test("inspection never includes proxy credentials and only reveals private values on request", () => {
  const old = process.env.HTTPS_PROXY;
  try {
    process.env.HTTPS_PROXY = "https://do-not-reveal.invalid";
    for (const reveal of [false, true]) {
      const info = inspectHost(reveal);
      assert.ok(!JSON.stringify(info).includes("do-not-reveal"));
      assert.equal(
        info.system.find(([name]) => name === "System user")[1] === "Hidden",
        !reveal,
      );
      assert.equal(
        info.network.some((row) => row.length === 3),
        reveal,
      );
    }
  } finally {
    if (old === undefined) delete process.env.HTTPS_PROXY;
    else process.env.HTTPS_PROXY = old;
  }
});

test("read-only report lets the browser inspect addresses and forbids both starts", async (t) => {
  let launches = 0;
  const { server, stop } = createLauncher(
    async () => {
      launches++;
    },
    () => true,
    true,
  );
  t.after(stop);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + server.address().port;
  const post = (path) =>
    fetch(origin + path, {
      method: "POST",
      headers: { origin, "X-Janus": "1" },
    });
  assert.match(
    await (await fetch(origin)).text(),
    /<title>Janus · Privacy report<\/title>/,
  );
  const state = await (await post("/inspect")).json();
  assert.equal(state.reviewOnly, true);
  assert.equal(state.providerAccess, "unverified");
  assert.equal(
    (
      await fetch(origin + "/policy", {
        headers: { origin: "http://127.0.0.1:13774" },
      })
    ).status,
    403,
  );
  assert.equal((await post("/reveal")).status, 200);
  for (const path of ["/start", "/start/locale"])
    assert.equal((await post(path)).status, 403);
  assert.equal(launches, 0);
});

test("Codex keeps the same Linux home and only enables the requested provider", (t) => {
  const base = mkdtempSync(join(tmpdir(), "janus-persistent-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const { env } = profile(base, false);
  const marker = join(env.CODEX_HOME, "test-marker");
  writeFileSync(marker, "kept");
  const file = join(env.T3CODE_HOME, "userdata/settings.json");
  const enabled = () =>
    Object.entries(JSON.parse(readFileSync(file, "utf8")).providerInstances)
      .filter(([, p]) => p.enabled)
      .map(([name]) => name);
  for (let i = 0; i < 2; ++i) {
    const next = profile(base, false, true);
    assert.equal(next.env.CODEX_HOME, env.CODEX_HOME);
    assert.equal(next.env.HTTPS_PROXY, "http://127.0.0.1:18081");
    assert.deepEqual(enabled(), ["codex"]);
    assert.equal(readFileSync(marker, "utf8"), "kept");
  }
  profile(base, false);
  assert.deepEqual(enabled(), []);
});

test("Codex reconnect shows the disclosure and never attests to offline mode", async (t) => {
  const { server, stop } = createLauncher(
    async () => {},
    () => true,
    false,
    true,
  );
  t.after(stop);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + server.address().port;
  const post = (path) =>
    fetch(origin + path, {
      method: "POST",
      headers: { origin, "X-Janus": "1" },
    });
  const policy = () =>
    fetch(origin + "/policy", {
      headers: { origin: "http://127.0.0.1:13774" },
    });
  assert.equal((await policy()).status, 403);
  assert.equal((await post("/start")).status, 200);
  assert.equal(await (await policy()).text(), "codex-v1");
  const report = await (await post("/inspect")).json();
  assert.equal(report.providerAccess, "codex");
  assert.equal(report.reviewOnly, true);
  const page = await fetch(origin);
  assert.equal(page.headers.get("x-janus-policy"), "preflight-v1");
  assert.match(await page.text(), /Janus · Privacy check/);
  assert.equal((await post("/start")).status, 403);
});
