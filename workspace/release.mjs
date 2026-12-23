import { join } from "node:path";

export const upstream = "https://github.com/pingdotgg/t3code";
export const tag = "v0.1.17";
export const revision = "7d83e0cad934e53da313b1e4e410695d9706669d";
export const sha256 =
  "bf4f5fb427ccc44d980f67884252febc8f34f5902ac07734c1cac2b2b33f332e";
export const archive = "t3-" + tag.slice(1) + "-linux-x64.tar.gz";
export const build = join(import.meta.dirname, ".build");
export const runtime = join(build, tag + "-" + sha256.slice(0, 12));
export const codex = join(import.meta.dirname, "node_modules/.bin/codex");
