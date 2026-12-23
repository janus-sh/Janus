import { createLauncher } from "./launcher.mjs";
import { existsSync, readFileSync, mkdtempSync, rmSync } from "node:fs";
import { networkInterfaces, tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import { createInterface } from "node:readline";
import { once } from "node:events";
import { guarded } from "./guard.mjs";
import { profile } from "./profile.mjs";
import { spawn, execFileSync } from "node:child_process";
import { codex } from "./release.mjs";

assert.ok(
  Object.values(networkInterfaces())
    .flat()
    .every((link) => link.internal),
  "Use an isolated network namespace with loopback only",
);
const home = mkdtempSync(join(tmpdir(), "janus-smoke-"));
process.env.HOME = home;
const data = join(home, ".local/share/janus/t3/userdata");
const base = join(home, ".local/share/janus");
async function checkCodex() {
  const options = profile(base, false);
  const [file, args] = guarded(base, codex, ["--version"]);
  assert.match(
    execFileSync(file, args, { ...options, encoding: "utf8" }),
    /^codex-cli 0\.177\.3/,
  );
  const [, rpc] = guarded(base, codex, ["app-server"]);
  const child = spawn(file, rpc, {
    ...options,
    stdio: ["pipe", "pipe", "ignore"],
  });
  const stopped = once(child, "exit");
  const timer = setTimeout(() => child.kill("SIGKILL"), 15000);
  const send = (message) => child.stdin.write(JSON.stringify(message) + "\n");
  try {
    send({
      id: 1,
      method: "initialize",
      params: {
        clientInfo: {
          name: "janus_check",
          title: "Janus test",
          version: "0.1.0",
        },
      },
    });
    for await (const line of createInterface({ input: child.stdout })) {
      const message = JSON.parse(line);
      if (message.id === 1) {
        assert.ok(message.result, "Codex initialization failed");
        send({ method: "initialized", params: {} });
        send({
          id: 2,
          method: "thread/start",
          params: {
            ephemeral: true,
            cwd: options.cwd,
            approvalPolicy: "on-request",
            sandbox: "read-only",
          },
        });
      }
      if (message.id === 2) {
        assert.ok(
          message.result?.thread?.id,
          "Could not create an empty Codex thread",
        );
        return;
      }
    }
    throw Error("Codex exited before creating a thread");
  } finally {
    child.kill();
    await stopped;
    clearTimeout(timer);
  }
}
const origin = "http://127.0.0.1:13773";
const post = (path) =>
  fetch(origin + path, { method: "POST", headers: { origin, "X-Janus": "1" } });
try {
  for (let i = 0; i < 2; ++i) {
    const { server, stop } = createLauncher();
    await new Promise((resolve) =>
      server.listen(13773, "127.0.0.1", () => resolve(undefined)),
    );
    try {
      assert.equal((await post("/inspect")).status, 200);
      assert.equal(existsSync(join(data, "statev2.sqlite")), i > 0);
      await assert.rejects(fetch("http://127.0.0.1:13774"));
      const result = await post("/start");
      assert.equal(result.status, 200);
      const page = await fetch((await result.json()).workspace);
      assert.equal(page.status, 200);
      assert.match(await page.text(), /<html/);
      await delay(2000);
      const config = JSON.parse(
        readFileSync(join(data, "settings.json"), "utf8"),
      );
      const providers = config.providerInstances;
      assert.deepEqual(
        Object.keys(providers).filter((id) => providers[id].enabled),
        [],
      );
      assert.equal(providers.codex.config.binaryPath, codex);
    } finally {
      stop();
    }
    await delay(2000);
    await assert.rejects(fetch("http://127.0.0.1:13774"));
  }
  await checkCodex();
  console.log(
    "Fresh and repeat launches passed. Guarded Codex started an empty thread.",
  );
} finally {
  rmSync(home, { recursive: true, force: true });
}
