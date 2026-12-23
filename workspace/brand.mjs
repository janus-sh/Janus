// Adapt the pinned distribution without changing the server or existing cached modules.
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { runtime, sha256 } from "./release.mjs";
import { icon } from "./icons.mjs";

const client = join(runtime, "client");
const brand = join(import.meta.dirname, "brand");
const shellFiles = ["offline.js", "privacy.js", "privacy.css", "shield.svg"];
const hash = createHash("sha256").update(sha256);
for (const file of [
  import.meta.filename,
  ...shellFiles.map((file) => join(import.meta.dirname, file)),
  join(import.meta.dirname, "icons.mjs"),
  ...readdirSync(brand)
    .sort()
    .map((f) => join(brand, f)),
])
  hash.update(readFileSync(file));
const id = "janus-" + hash.digest("hex").slice(0, 12);
const dest = join(client, id);
const original = join(runtime, "upstream-index.html");
const index = join(client, "index.html");
if (!existsSync(original)) cpSync(index, original);
function once(s, pattern, replace) {
  let count = 0;
  const result = s.replace(pattern, (...args) => {
    count++;
    return typeof replace === "function" ? replace(...args) : replace;
  });
  if (count !== 1) throw Error("Review upstream branding marker: " + pattern);
  return result;
}
function product(text) {
  // Real third-party accounts, integration names and machine identifiers stay intact.
  return text.replace(/T3 Code(?! for GitHub| Connect|[a-zA-Z])/g, "Janus");
}
function chrome(s) {
  // Replace only the component that draws the upstream vector wordmark.
  s = once(
    s,
    /function (\w+)\(e\)\{[^{}]{0,130}\(0,(\w+)\.jsx\)\(`path`,\{d:`M33\.4509 93V47\.56[^\n]{1,2000}?viewBox:`15\.5309 37 94\.3941 56\.96`[^\n]{1,180}?\}function /g,
    (_, name, jsx) =>
      `function ${name}(props){return (0,${jsx}.jsx)("img",{...props,alt:"",src:"/${id}/brand/Small-Seal-Black.svg"})}function `,
  );
  const mark =
    'className:"janus-wordmark",alt:"Janus",src:"/' +
    id +
    '/brand/Small-Horizontal-Black.svg"';
  s = once(
    s,
    /"aria-label":`T3`,className:`h-\[1cap\] w-auto shrink-0`/g,
    mark,
  );
  s = once(
    s,
    /className:`h-3 w-auto shrink-0 text-foreground`,"aria-hidden":!0/g,
    mark,
  );
  s = once(s, /className:a,children:`Code`/g, "className:a,children:null");
  s = once(
    s,
    /className:`text-lg font-medium tracking-tight`,children:`Code`/g,
    "children:null",
  );
  // Keep the upstream utility row (including Settings and update alerts) intact.
  s = once(
    s,
    /(className:`-mb-1 flex flex-col gap-2 empty:hidden`[\s\S]{1,540}?className:`@container`,children:\[\w+,)(?=\(0,(\w+)\.jsx\)\(`div`)/g,
    (_, start, jsx) =>
      start +
      `(0,${jsx}.jsx)("button",{type:"button",className:"janus-privacy","aria-label":"Privacy","aria-haspopup":"dialog",children:"Privacy"}),`,
  );
  return s;
}
function build(root) {
  for (const name of shellFiles)
    cpSync(join(import.meta.dirname, name), join(root, name));
  cpSync(brand, join(root, "brand"), { recursive: true });
  const assets = join(root, "assets");
  mkdirSync(assets);
  let marks = 0,
    names = 0;
  for (const name of readdirSync(join(client, "assets"))) {
    const from = join(client, "assets", name),
      to = join(assets, name);
    if (!name.endsWith(".js")) {
      cpSync(from, to, { recursive: true });
      continue;
    }
    let s = readFileSync(from, "utf8");
    if (s.includes("15.5309 37 94.3941 56.96")) {
      s = chrome(s);
      marks++;
    }
    if (s.includes("?.baseName??`T3 Code`")) {
      s = once(
        s,
        /\?\.displayName\?\?\w+\(\{baseName:\w+,stageLabel:\w+\}\)/g,
        '?.displayName??"Janus"',
      );
      names++;
    }
    // Vite preloads have root-relative paths, imports use relative paths.
    s = s.replace(
      /(["'`])(\/?)assets\//g,
      (_, quote, slash) => quote + slash + id + "/assets/",
    );
    writeFileSync(to, product(s));
  }
  if (marks !== 1 || names !== 1) throw Error("Unrecognized web release");
  for (const name of readdirSync(assets).filter((s) =>
    s.startsWith("t3-black-web-apple-touch-"),
  ))
    writeFileSync(join(assets, name), icon(180));
  const manifest = JSON.parse(
    readFileSync(join(client, "manifest.webmanifest"), "utf8"),
  );
  manifest.name = manifest.short_name = "Janus";
  for (const entry of manifest.icons) {
    writeFileSync(join(root, entry.src), icon(parseInt(entry.sizes)));
    entry.src = "/" + id + entry.src;
  }
  writeFileSync(join(root, "manifest.webmanifest"), JSON.stringify(manifest));
  writeFileSync(
    join(root, "brand.css"),
    `
    img.janus-wordmark { height:26px; width:auto; flex:none; display:block; }
    html.dark img.janus-wordmark, .text-white img.janus-wordmark { content:url("./brand/Small-Horizontal-Ivory.svg") }
    html.dark img[src$="/Small-Seal-Black.svg"] { content:url("./brand/Small-Seal-Ivory.svg") }
  `,
  );
}
if (!existsSync(dest)) {
  const stage = mkdtempSync(join(runtime, "brand-stage-"));
  try {
    build(stage);
    renameSync(stage, dest);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
let html = once(
  readFileSync(original, "utf8"),
  /<title>T3 Code \(Beta\)<\/title>/g,
  "<title>Janus</title>",
);
html = product(html)
  .replaceAll("/assets/", "/" + id + "/assets/")
  .replaceAll("/apple-touch-icon.png", "/" + id + "/apple-touch-icon.png")
  .replaceAll("/manifest.webmanifest", "/" + id + "/manifest.webmanifest");
html = once(
  html,
  /<link rel="icon"[^>]+>/g,
  `<link rel="icon" href="/${id}/favicon-32x32.png" type="image/png"><link rel="stylesheet" href="/${id}/brand.css"><link rel="stylesheet" href="/${id}/privacy.css"><script defer src="/${id}/privacy.js"></script>`,
);
// Fail the build if a new entrypoint could run before the Janus policy check.
if ((html.match(/<script\b[^>]*\bsrc=/g) ?? []).length !== 2)
  throw Error("Review upstream scripts");
const hashes = Array.from(
  html.matchAll(/<script>([\s\S]*?)<\/script>/g),
  (m) => "'sha256-" + createHash("sha256").update(m[1]).digest("base64") + "'",
);
html = once(
  html,
  /<meta charset="UTF-8" \/>/g,
  `<meta charset="UTF-8" />
<meta name="janus-policy" content="${process.argv[2] === "--codex" ? "codex-v1" : "offline-v1"}">
<meta name="referrer" content="no-referrer">
<meta http-equiv="x-dns-prefetch-control" content="off">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'wasm-unsafe-eval' ${hashes.join(" ")}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; worker-src 'self' blob:; connect-src 'self' ws://127.0.0.1:13774 ws://127.0.0.1:14774 http://127.0.0.1:13773/policy http://127.0.0.1:14773/policy; frame-src http://127.0.0.1:13773/report http://127.0.0.1:14773/report; manifest-src 'self'; base-uri 'none'; form-action 'none'">`,
);
html = once(
  html,
  /<script type="module" crossorigin src="(\/janus-[a-f0-9]+\/assets\/index-[\w-]+\.js)"><\/script>/g,
  (_, entry) =>
    `<script type="module" src="/${id}/offline.js" data-janus-entry="${entry}"></script>`,
);
writeFileSync(index + ".new", html);
renameSync(index + ".new", index);
console.log("Janus UI", id);
