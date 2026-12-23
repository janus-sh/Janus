import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { guarded, guardReady } from "./guard.mjs";
import { profile } from "./profile.mjs";
import { createLauncher } from "./launcher.mjs";

test("the kernel blocks a sibling file, a symlink and a descendant, while project writes work", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "janus-guard-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const outside = join(dir, "personal.txt");
  const base = join(dir, "profile");
  const options = profile(base, false);
  writeFileSync(outside, "test marker");
  symlinkSync(outside, join(options.cwd, "link"));
  assert.equal(
    execFileSync("/usr/bin/cat", [outside], options).toString(),
    "test marker",
  );
  assert.equal(guardReady(), true);
  const [file, args] = guarded(base, "/bin/sh", [
    "-ec",
    `
   printf allowed > new.txt
   mv new.txt saved.txt
   test "$(cat saved.txt)" = allowed
   if cat "$1"; then exit 31; fi
   if cat link; then exit 32; fi
   if echo changed > "$1"; then exit 33; fi
   if rm "$1"; then exit 34; fi
   if sh -c 'cat "$1"' child "$1"; then exit 35; fi
 `,
    "probe",
    outside,
  ]);
  const result = spawnSync(file, args, { ...options, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(outside, "utf8"), "test marker");
  assert.equal(readFileSync(join(options.cwd, "saved.txt"), "utf8"), "allowed");
});

test("redirection of the profile cannot grant access to the parent folder", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "janus-link-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const base = join(dir, "profile");
  symlinkSync(dir, base);
  assert.throws(() => profile(base, false), /symbolic links/);
});

test("an unavailable file guard blocks both launch requests on the server", async (t) => {
  let starts = 0;
  const { server, stop } = createLauncher(
    async () => {
      starts++;
    },
    () => false,
  );
  t.after(stop);
  await new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve(undefined)),
  );
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const origin = "http://127.0.0.1:" + address.port;
  const post = (path) =>
    fetch(origin + path, {
      method: "POST",
      headers: { origin, "X-Janus": "1" },
    });
  assert.equal((await (await post("/inspect")).json()).protectedFiles, false);
  for (const path of ["/start", "/start/locale"])
    assert.equal((await post(path)).status, 503);
  assert.equal(starts, 0);
});

test("the guarded runtime can allocate an interactive terminal", (t) => {
  const base = mkdtempSync(join(tmpdir(), "janus-terminal-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const [file, args] = guarded(base, "/usr/bin/script", [
    "-qec",
    "test -t 0 && printf connected",
    "/dev/null",
  ]);
  const result = spawnSync(file, args, {
    ...profile(base, false),
    encoding: "utf8",
    timeout: 4000,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /connected/);
});

test("guard blocks provider connections before HTTP, including descendants, UDP and IPv6", async (t) => {
  const { createServer, connect } = await import("node:net");
  const { once } = await import("node:events");
  const base = mkdtempSync(join(tmpdir(), "janus-network-"));
  const options = profile(base, false);
  t.after(() => rmSync(base, { recursive: true, force: true }));
  let accepted = 0;
  const receiver = createServer((s) => {
    accepted++;
    s.end();
  });
  t.after(() => receiver.close());
  receiver.listen(0, "127.0.0.1");
  await once(receiver, "listening");
  const { port } = receiver.address();
  await once(connect(port, "127.0.0.1"), "close");
  assert.equal(accepted, 1);
  const probe = `
import socket, errno, sys
for af,kind,host in [(socket.AF_INET,socket.SOCK_STREAM,"127.0.0.1"),(socket.AF_INET6,socket.SOCK_STREAM,"::1"),(socket.AF_INET,socket.SOCK_DGRAM,"127.0.0.1"),(socket.AF_UNIX,socket.SOCK_STREAM,None)]:
    try:
        with socket.socket(af,kind) as s:
            s.connect((host,${port}) if host else "/nonexistent")
    except OSError as e:
        assert e.errno==errno.EPERM, e
    else:
        sys.exit(1)
`;
  const [exe, args] = guarded(base, "/bin/sh", [
    "-ec",
    'python3 -IS -c "$1"; exec python3 -IS -c "$1"',
    "probe",
    probe,
  ]);
  const result = spawnSync(exe, args, {
    ...options,
    encoding: "utf8",
    timeout: 5000,
  });
  assert.equal(result.status, 0, result.stderr);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(accepted, 1);
});
