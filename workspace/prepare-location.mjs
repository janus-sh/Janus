import { createHash } from "node:crypto";
import {
  createReadStream,
  createWriteStream,
  mkdirSync,
  existsSync,
  renameSync,
  rmSync,
} from "node:fs";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";
import { databasePath, edition } from "./ip-location.mjs";
import { build } from "./release.mjs";

async function verified(file) {
  if (!existsSync(file)) return false;
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return (
    hash.digest("hex") ===
    "dc396b232a99182db699de768ac8348556b8c6a4c7c5b2bd50620c521560a9dd"
  );
}
if (!(await verified(databasePath))) {
  mkdirSync(build, { recursive: true });
  const temp = databasePath + "." + process.pid;
  try {
    const response = await fetch(
      "https://download.db-ip.com/free/" + edition + ".gz",
      { signal: AbortSignal.timeout(90000) },
    );
    if (!response.ok || !response.body)
      throw Error("City database download failed");
    await pipeline(
      response.body,
      createGunzip(),
      createWriteStream(temp, { flags: "wx", mode: 0o600 }),
    );
    if (!(await verified(temp)))
      throw Error("Unexpected city database checksum");
    renameSync(temp, databasePath);
  } finally {
    rmSync(temp, { force: true });
  }
}
console.log("Offline IP locations ready");
