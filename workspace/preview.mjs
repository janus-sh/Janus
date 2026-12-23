import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { build } from "./release.mjs";

const source = (name) => readFileSync(join(import.meta.dirname, name), "utf8");
const masked = (show) => ({
  protectedFiles: true,
  providerAccess: "blocked",
  system: [
    ["Operating system", "Linux 6.8 · x64"],
    ["Host", show ? "sample-linux" : "Hidden"],
    ["System user", show ? "demo" : "Hidden"],
    ["System time zone", "Europe/Paris"],
    ["Locale", "en-GB"],
    ["Processor", "Virtual CPU"],
    ["Logical CPUs", 4],
    ["Memory", "8.0 GiB"],
  ],
  network: [
    [
      "eth0 · IPv4",
      show ? "192.0.2.10/24" : "Hidden",
      show ? "🇫🇷 France · Paris" : null,
    ],
    [
      "eth0 · IPv6",
      show ? "2001:db8::1/64" : "Hidden",
      show ? "🇫🇷 France · Paris" : null,
    ],
    [
      "DNS resolver",
      show ? "127.0.0.53" : "Hidden",
      show ? "This machine" : null,
    ],
    ["Proxy variables", "None detected"],
    ["Outgoing IP / ISP", "Not checked"],
  ],
});
const demo = {
  hidden: masked(false),
  visible: masked(true),
  browser: [
    ["Platform", "iPhone"],
    ["Language", "en-GB"],
    ["Time zone", "Europe/London"],
    ["Screen", "390 × 844"],
    ["Memory estimate", "Unknown"],
    ["User agent", "Mobile Safari (sample)"],
  ],
};
const logo = readFileSync(
  join(import.meta.dirname, "brand/Small-Horizontal-Ivory.svg"),
).toString("base64");
const html = source("index.html")
  .replace(/<link rel="icon"[^>]+>/, "")
  .replace('src="/janus.svg"', 'src="data:image/svg+xml;base64,' + logo + '"')
  .replace(
    /<link rel="stylesheet"[^>]+>/,
    () => "<style>" + source("style.css") + "</style>",
  )
  .replace(/<script defer[^>]*><\/script>/, "")
  .replace(
    "</body>",
    () =>
      "<script>window.janusDemo=" +
      JSON.stringify(demo) +
      ";\n" +
      source("app.js") +
      "\n</script></body>",
  );
mkdirSync(build, { recursive: true });
writeFileSync(join(build, "janus-demo.html"), html);
