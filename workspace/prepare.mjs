import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import {
  archive,
  build,
  runtime,
  sha256,
  tag,
  upstream,
  revision,
} from "./release.mjs";

process.umask(0o077);
mkdirSync(build, { recursive: true });
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
if (process.argv[2] === "--source") {
  const root = join(build, "source-" + tag);
  if (!existsSync(root)) {
    git(
      "clone",
      "--depth=1",
      "--single-branch",
      "--branch",
      tag,
      upstream + ".git",
      root,
    );
    git("-C", root, "remote", "set-url", "--push", "origin", "DISABLED");
  }
  if (
    git("-C", root, "rev-parse", "HEAD") !== revision ||
    git("-C", root, "status", "--porcelain")
  )
    throw Error("Unexpected T3 source revision or local changes");
  console.log("Clean T3 source", revision);
} else if (process.argv[2] === "--updates") {
  const tags = git(
    "ls-remote",
    "--sort=-v:refname",
    "--tags",
    "--refs",
    upstream + ".git",
    "v*",
  ).split("\n");
  const latest = tags.find((line) => /refs\/tags\/v\d+\.\d+\.\d+$/.test(line));
  if (!latest) throw Error("No stable release found");
  console.log("Pinned", tag, "Latest stable", latest.split("/").pop());
} else if (process.argv[2]) {
  throw Error("Expected --source, --updates or no arguments");
} else {
  if (process.platform !== "linux" || process.arch !== "x64")
    throw Error("Requires Linux x64");
  if (!existsSync(runtime)) {
    const stage = mkdtempSync(join(build, "install-"));
    try {
      const cached = join(build, archive);
      const file = existsSync(cached) ? cached : join(stage, archive);
      if (file !== cached) {
        const res = await fetch(
          upstream + "/releases/download/" + tag + "/" + archive,
        );
        if (!res.ok) throw Error("T3 download failed: " + res.status);
        await pipeline(res.body, createWriteStream(file, { flags: "wx" }));
      }
      const hash = createHash("sha256");
      for await (const chunk of createReadStream(file)) hash.update(chunk);
      if (hash.digest("hex") !== sha256)
        throw Error("T3 archive checksum mismatch");
      const dest = join(stage, "release");
      mkdirSync(dest);
      execFileSync("tar", [
        "-xzf",
        file,
        "-C",
        dest,
        "--strip-components=1",
        "--no-same-owner",
      ]);
      if (!existsSync(join(dest, "t3"))) throw Error("Missing T3 executable");
      renameSync(dest, runtime);
    } finally {
      rmSync(stage, { recursive: true, force: true });
    }
  }
  console.log("T3 Code", tag, "ready");
}
