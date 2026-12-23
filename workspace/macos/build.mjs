import { packager } from "@electron/packager";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { icon } from "../icons.mjs";
import { build } from "../release.mjs";
const out = join(build, "mac");
mkdirSync(out, { recursive: true });
function block(tag, data) {
  const header = Buffer.alloc(8);
  header.write(tag);
  header.writeUInt32BE(data.length + 8, 4);
  return Buffer.concat([header, data]);
}
const icns = join(out, "Janus.icns");
writeFileSync(
  icns,
  block(
    "icns",
    Buffer.concat(
      Object.entries({
        icp4: 16,
        icp5: 32,
        icp6: 64,
        ic07: 128,
        ic08: 256,
        ic09: 512,
        ic10: 1024,
      }).map(([tag, size]) => block(tag, icon(size, true))),
    ),
  ),
);
for (const arch of ["arm64", "x64"]) {
  const [folder] = await packager({
    dir: join(import.meta.dirname, "app"),
    name: "Janus",
    out,
    overwrite: true,
    platform: "darwin",
    arch,
    electronVersion: "44.12.2",
    appBundleId: "sh.janus.workspace.preview",
    asar: true,
    asarIntegrityDigest: false,
    icon: icns,
    prune: false,
    osxSign: false,
  });
  execFileSync("tar", [
    "-czf",
    join(out, "Janus-" + arch + ".tar.gz"),
    "-C",
    folder,
    "Janus.app",
  ]);
  console.log("Packaged Janus for", arch);
}
