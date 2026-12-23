"use strict";
const byId = (id) => document.getElementById(id);
const demo =
  /** @type {Window & {janusDemo?: {browser: string[][], visible: object, hidden: object}}} */ (
    window
  ).janusDemo;
const launch = /** @type {HTMLButtonElement} */ (byId("launch")),
  reveal = /** @type {HTMLButtonElement} */ (byId("reveal")),
  locale = /** @type {HTMLInputElement} */ (byId("locale")),
  message = byId("status");
let visible = false,
  closed = false;
function render(id, rows) {
  const target = byId(id).querySelector("dl");
  target.replaceChildren();
  for (const [name, value, location] of rows) {
    const key = document.createElement("dt");
    const item = document.createElement("dd");
    key.textContent = name;
    item.textContent = value ?? "Unknown";
    if (location) {
      const detail = document.createElement("small");
      detail.className = "ip-location";
      detail.textContent = location;
      item.append(detail);
    }
    target.append(key, item);
  }
}
function browser() {
  const memory = "deviceMemory" in navigator ? navigator.deviceMemory : null;
  return [
    ["Platform", navigator.platform],
    ["Language", navigator.languages.join(", ")],
    ["Time zone", Intl.DateTimeFormat().resolvedOptions().timeZone],
    ["Screen", screen.width + " × " + screen.height],
    ["Pixel ratio", devicePixelRatio],
    ["Logical CPUs", navigator.hardwareConcurrency],
    ["Memory estimate", memory ? memory + " GiB" : null],
    ["Touch points", navigator.maxTouchPoints],
    ["Cookies", navigator.cookieEnabled ? "Enabled" : "Disabled"],
    ["User agent", navigator.userAgent],
  ];
}
async function request(path) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "X-Janus": "1" },
    credentials: "omit",
    cache: "no-store",
  });
  if (!response.ok) throw Error("Unavailable");
  return response.json();
}
const inPanel = window.parent !== window && location.pathname === "/report";
const shellOrigin =
  location.port === "14773"
    ? "http://127.0.0.1:14774"
    : "http://127.0.0.1:13774";
if (inPanel) {
  document.body.classList.add("embedded");
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape")
      window.parent.postMessage("janus:close", shellOrigin);
  });
}
// This check cannot grant network access. The pilot has no trusted evidence
// for the external browser or outbound route. Never accept that from the page.
const account = /** @type {HTMLInputElement} */ (byId("codex-account"));
const checkLogin = /** @type {HTMLButtonElement} */ (byId("codex-test"));
const result = byId("codex-result");
function resetLogin() {
  account.checked = false;
  checkLogin.disabled = true;
  result.textContent = "Local check only. No account data leaves Janus.";
}
account.onchange = () => {
  if (!account.checked) resetLogin();
  else {
    checkLogin.disabled = false;
    result.textContent =
      "Only the account is allowed. All other personal data stays protected.";
  }
};
checkLogin.onclick = async () => {
  if (!account.checked || demo || closed) return;
  checkLogin.disabled = true;
  account.disabled = true;
  account.checked = false;
  result.textContent = "Checking the Janus policy…";
  try {
    const state = await request("/inspect");
    if (state.providerAccess !== "blocked" || state.protectedFiles !== true)
      throw Error("Unverified");
    result.textContent =
      "Sign-in blocked. The account is allowed for this check, but Janus cannot verify that the browser and Codex hide your IP, location and device details. OpenAI was not contacted.";
  } catch {
    result.textContent =
      "Sign-in blocked. Janus could not verify the current policy.";
  } finally {
    account.disabled = false;
  }
};
resetLogin();
window.addEventListener("pageshow", resetLogin);
let hidden;
async function inspect(show) {
  reveal.disabled = true;
  try {
    const data =
      (!show && hidden) ||
      (demo
        ? demo[show ? "visible" : "hidden"]
        : await request(show ? "/reveal" : "/inspect"));
    if (!show) hidden = data;
    if (closed) return;
    if (show && document.hidden) return;
    render("system", data.system);
    render("network", data.network);
    const region = data.google;
    byId("network-label").textContent = region?.mismatch
      ? "Antigravity and DB-IP disagree"
      : "Interfaces, DNS and location";
    byId("network").classList.toggle("mismatch", !!region?.mismatch);
    byId("network-warning").hidden = !region?.mismatch;
    byId("agents").classList.toggle("mismatch", !!region?.mismatch);
    byId("agent-label").textContent = region?.mismatch
      ? "IPv6 country mismatch · Antigravity"
      : "Codex and Antigravity · Provider regions";
    byId("codex-scope").textContent = data.protectedFiles
      ? "Janus profile"
      : "Unknown";
    byId("google-country").textContent = region?.value ?? "Not checked";
    byId("google-detail").textContent = region?.note ?? "";
    render(
      "browser",
      show
        ? demo
          ? demo.browser
          : browser()
        : [["Browser details", "Hidden"]],
    );
    visible = show;
    reveal.textContent = visible
      ? "Hide private values"
      : "Show private values";
    const online = data.providerAccess === "codex";
    const ready =
      data.protectedFiles === true &&
      (online || data.providerAccess === "blocked");
    byId("codex-check").hidden = online || !ready || !!demo;
    byId("provider-state").textContent = online
      ? "Codex online · Outside Strict"
      : ready
        ? "Provider connections blocked"
        : "Provider protection unverified";
    byId("provider-note").textContent = online
      ? "OpenAI receives your account, the Linux server’s IP and the content Codex sends. The sign-in stays on this server. Other providers are disabled at launch."
      : ready
        ? "Janus can’t verify that your IP, location and device details stay private. Sign-in, AI requests and network commands are blocked. You can work with local files."
        : data.reviewOnly
          ? "Restart this workspace with the current Janus launcher before using it."
          : "Janus will not start until both file and network checks pass.";
    byId("guard-state").textContent = data.protectedFiles
      ? "Janus profile only for personal files"
      : "File protection unavailable";
    if (online) launch.textContent = "Open Janus with Codex →";
    if (data.reviewOnly) {
      byId("mode").textContent = "Read only";
      const settings = byId("session");
      settings.hidden = false;
      render("session", [
        ["Workspace telemetry", "Off"],
        [
          "Personal files",
          data.shareLocale === null ? "Unverified" : "Janus profile only",
        ],
        [
          "Server locale and time zone",
          data.shareLocale === null
            ? "Not recorded"
            : data.shareLocale
              ? "Shared"
              : "Off · C.UTF-8 / UTC",
        ],
      ]);
      if (inPanel) {
        const section = document.querySelector("section");
        section.before(document.querySelector(".tools"));
      }
      byId("intro").textContent =
        "Review launch settings and what the agent can access. Changes to launch settings require a new session.";
      if (online && !inPanel) {
        document.querySelector(".policy")?.remove();
        byId("mode").textContent = "Workspace running";
        byId("cancel").hidden = true;
        launch.disabled = !ready;
        launch.onclick = () => window.location.replace(shellOrigin);
      } else {
        document
          .querySelectorAll(".policy,footer")
          .forEach((el) => el.remove());
      }
      byId("guard-state").textContent = data.protectedFiles
        ? "File protection available on this server"
        : "File protection unavailable";
      return;
    }
    launch.disabled = !ready;
    message.textContent = ready
      ? ""
      : "Start blocked. Check Linux Landlock and seccomp support.";
  } catch {
    launch.disabled = true;
    message.textContent = inPanel
      ? "Report unavailable. Check your Janus connection and reopen Privacy."
      : "Check unavailable. Nothing started. Restart Janus to try again.";
  } finally {
    if (inPanel) window.parent.postMessage("janus:ready", shellOrigin);
    if (!closed) reveal.disabled = false;
  }
}
function clear() {
  byId("google-country").textContent = "Hidden";
  byId("google-detail").textContent = "";
  byId("agents").removeAttribute("open");
  for (const id of ["system", "network", "browser"]) {
    byId(id).removeAttribute("open");
    render(id, []);
  }
}
reveal.onclick = () => inspect(!visible);
document.addEventListener("visibilitychange", () => {
  if (document.hidden && visible && !closed) inspect(false);
});
byId("cancel").onclick = () => {
  closed = true;
  clear();
  document
    .querySelectorAll("section,.policy,.tools,footer")
    .forEach((el) => el.remove());
  byId("intro").textContent =
    "Launch cancelled. Nothing started. Close this tab or reload to review again.";
};
launch.onclick = async () => {
  if (demo) {
    message.textContent = "Demo only. Janus and Codex remain stopped.";
    return;
  }
  closed = true;
  clear();
  for (const control of document.querySelectorAll("button,input"))
    control.setAttribute("disabled", "");
  message.textContent = "Opening Janus…";
  try {
    const result = await request(locale.checked ? "/start/locale" : "/start");
    window.location.replace(result.workspace);
  } catch {
    message.textContent =
      "Could not confirm startup. Check the terminal, profile and ports before retrying.";
  }
};
if (demo) {
  byId("mode").textContent = "Demo data";
  byId("intro").textContent =
    "Explore a sample Linux machine and phone. No real device data is collected.";
}
if (inPanel)
  document.querySelectorAll(".policy,footer").forEach((el) => el.remove());
inspect(false);
