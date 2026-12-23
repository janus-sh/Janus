import { googleRegion } from "./region.mjs";
import { ipLocation } from "./ip-location.mjs";
import { getServers } from "node:dns";
import * as os from "node:os";
import {
  readdirSync,
  realpathSync,
  renameSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { codex, runtime } from "./release.mjs";

export function inspectHost(reveal = false) {
  const cpus = os.cpus();
  const networks = [];
  for (const [name, addresses] of Object.entries(os.networkInterfaces())) {
    const macs = new Set();
    for (const { family, cidr, address, mac, internal } of addresses) {
      const label = internal ? "Loopback" : reveal ? name : "Interface";
      networks.push(
        reveal
          ? [label + " · " + family, cidr || address, ipLocation(address)]
          : [label + " · " + family, "Hidden"],
      );
      if (reveal && !internal) macs.add(mac);
    }
    for (const mac of macs) networks.push([name + " · MAC", mac]);
  }
  const nameservers = getServers();
  return {
    google: googleRegion(reveal),
    system: [
      ["Operating system", os.type() + " " + os.release() + " · " + os.arch()],
      ["Host", reveal ? os.hostname() : "Hidden"],
      ["System user", reveal ? os.userInfo().username : "Hidden"],
      ["System time zone", Intl.DateTimeFormat().resolvedOptions().timeZone],
      ["Locale", Intl.DateTimeFormat().resolvedOptions().locale],
      ["Processor", cpus[0]?.model],
      ["Logical CPUs", cpus.length],
      ["Memory", (os.totalmem() / 2 ** 30).toFixed(1) + " GiB"],
    ],
    network: [
      ...networks,
      ...(reveal && nameservers.length
        ? nameservers.map((address) => [
            "DNS resolver",
            address,
            ipLocation(address),
          ])
        : [["DNS resolvers", reveal ? "None detected" : "Hidden"]]),
      [
        "Proxy variables",
        Object.keys(process.env).some((k) => /^(https?|all)_proxy$/i.test(k))
          ? "Present"
          : "None detected",
      ],
      ["Outgoing IP / ISP", "Not checked"],
    ],
  };
}

export function profile(base, shareLocale, online = false) {
  const home = join(base, "home");
  const t3 = join(base, "t3");
  const cwd = join(base, "projects");
  const data = join(t3, "userdata");
  const codexHome = join(home, ".codex");
  const tmp = join(base, "tmp");
  for (const dir of [base, home, codexHome, cwd, t3, data, tmp]) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (realpathSync(dir) !== dir)
      throw Error("Janus profile must not use symbolic links");
  }
  const settings = join(data, "settings.json");
  // Read the built-in driver IDs from the pinned T3 registry without executing it.
  // Stop on a layout change instead of leaving a new integration enabled.
  const assets = join(runtime, "client/assets");
  const registry = readdirSync(assets).filter((name) =>
    /^ownerWindow-.*\.js$/.test(name),
  );
  if (registry.length !== 1) throw Error("Review the T3 provider registry");
  const source = readFileSync(join(assets, registry[0]), "utf8");
  const rows = [
    ...source.matchAll(
      /\.make\(`codex`\)(?:,[$\w]+=[$\w]+\.make\(`[a-zA-Z0-9]+`\)){2,}/g,
    ),
  ];
  if (rows.length !== 1) throw Error("Review the T3 provider registry");
  const disabled = [...rows[0][0].matchAll(/`([a-zA-Z0-9]+)`/g)]
    .slice(1)
    .map((m) => m[1]);
  // This integration is declared separately in the default model table.
  disabled.push("antigravity");
  if (
    new Set(disabled).size !== 10 ||
    disabled.length !== 10 ||
    disabled.includes("codex")
  )
    throw Error("Review the T3 provider list");
  const providerInstances = Object.fromEntries(
    disabled.map((driver) => [driver, { driver, enabled: false, config: {} }]),
  );
  providerInstances.codex = {
    driver: "codex",
    enabled: online,
    config: { binaryPath: codex, setupMode: "existing" },
  };
  try {
    writeFileSync(settings, JSON.stringify({ providerInstances }), {
      flag: "wx",
      mode: 0o600,
    });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    if (!lstatSync(settings).isFile()) throw Error("Invalid settings file");
    const preferences = JSON.parse(readFileSync(settings, "utf8"));
    const saved = preferences.providerInstances;
    if (
      saved?.codex?.driver !== "codex" ||
      saved.codex.config?.setupMode !== "existing" ||
      saved?.codex?.config?.binaryPath !== codex ||
      Object.entries(saved).some(
        ([id, item]) => id !== "codex" && item.enabled !== false,
      ) ||
      disabled.some((id) => saved[id]?.enabled !== false)
    )
      throw Error(
        "Profile has changed. Check provider settings before starting.",
      );
    // Migrate existing Codex profiles without discarding preferences.
    if (saved.codex.enabled !== online) {
      saved.codex.enabled = online;
      const tmpFile = settings + "." + process.pid;
      writeFileSync(tmpFile, JSON.stringify(preferences), {
        flag: "wx",
        mode: 0o600,
      });
      renameSync(tmpFile, settings);
    }
  }
  return {
    cwd,
    env: {
      HOME: home,
      TMPDIR: tmp,
      CODEX_HOME: codexHome,
      ...(online
        ? {
            HTTPS_PROXY: "http://127.0.0.1:18081",
            NO_PROXY: "127.0.0.1,localhost",
          }
        : {}),
      T3CODE_HOME: t3,
      PATH: [
        dirname(codex),
        dirname(process.execPath),
        "/usr/bin",
        "/bin",
      ].join(":"),
      T3CODE_TELEMETRY_ENABLED: "false",
      LANG: shareLocale ? process.env.LANG || "C.UTF-8" : "C.UTF-8",
      TZ: shareLocale
        ? Intl.DateTimeFormat().resolvedOptions().timeZone
        : "UTC",
    },
  };
}
