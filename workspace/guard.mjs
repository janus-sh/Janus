import { execFileSync } from "node:child_process";
import { mkdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build, runtime } from "./release.mjs";

const guard = (online) =>
  join(build, online ? "codex-guard-v1" : "offline-guard-v1");
const probe = (online) => (online ? "--probe-codex-v1" : "--probe-offline-v1");
export function guardReady(online = false) {
  try {
    execFileSync(guard(online), [probe(online)], {
      stdio: "ignore",
      timeout: 3000,
    });
    return true;
  } catch {
    return false;
  }
}
/** @returns {[string, string[]]} */
export function guarded(base, command, args, online = false) {
  return [
    guard(online),
    [
      base,
      runtime,
      join(import.meta.dirname, "node_modules/@openai"),
      process.execPath,
      join(import.meta.dirname, "package.json"),
      join(import.meta.dirname, "../package.json"),
      command,
      ...args,
    ],
  ];
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  mkdirSync(build, { recursive: true });
  const online = process.argv[2] === "--codex";
  const tmp = guard(online) + "." + process.pid;
  try {
    execFileSync(
      "cc",
      [
        "-std=c11",
        "-O2",
        "-Wall",
        "-Wextra",
        "-Werror",
        ...(online ? ["-DJANUS_CODEX"] : []),
        join(import.meta.dirname, "file-guard.c"),
        "-o",
        tmp,
      ],
      { stdio: "inherit" },
    );
    execFileSync(tmp, [probe(online)], { stdio: "inherit" });
    renameSync(tmp, guard(online));
  } finally {
    rmSync(tmp, { force: true });
  }
}
