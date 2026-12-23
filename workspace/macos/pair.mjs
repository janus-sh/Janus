import { guarded } from "../guard.mjs";
import { runtime } from "../release.mjs";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
try {
  const base = join(homedir(), ".local/share/janus");
  const [file, args] = guarded(base, join(runtime, "t3"), [
    "auth",
    "pairing",
    "create",
    "--json",
    "--ttl",
    "1m",
    "--label",
    "Janus Mac",
    "--base-dir",
    join(homedir(), ".local/share/janus/t3"),
  ]);
  const result = execFileSync(file, args, {
    cwd: join(base, "projects"),
    env: {
      HOME: join(base, "home"),
      PATH: "/usr/local/bin:/usr/bin:/bin",
      TMPDIR: join(base, "tmp"),
      T3CODE_TELEMETRY_ENABLED: "false",
    },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  const { credential } = JSON.parse(result);
  if (!credential) process.exit(1);
  console.log(JSON.stringify({ credential }));
} catch {
  process.exit(1);
}
