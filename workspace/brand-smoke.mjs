import { createServer } from "node:http";
import { chromium } from "playwright";
import { createLauncher } from "./launcher.mjs";

import { execFileSync } from "node:child_process";
import { tmpdir, networkInterfaces } from "node:os";
import { join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import assert from "node:assert/strict";
assert.ok(
  Object.values(networkInterfaces())
    .flat()
    .every((link) => link.internal),
  "Run in an isolated network namespace",
);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const home = mkdtempSync(join(tmpdir(), "janus-brand-"));
process.env.HOME = home;
const { server, stop } = createLauncher();
let hits = 0;
const receiver = createServer((_req, res) => {
  hits++;
  res.end("ok");
});
try {
  await new Promise((resolve) =>
    server.listen(13773, "127.0.0.1", () => resolve(undefined)),
  );
  await new Promise((resolve) =>
    receiver.listen(0, "127.0.0.1", () => resolve(undefined)),
  );
  const address = receiver.address();
  assert.ok(address && typeof address !== "string");
  const target = "http://127.0.0.1:" + address.port + "/oauth/authorize";
  await (await fetch(target)).text();
  assert.equal(hits, 1);
  const page = await browser.newPage({ colorScheme: "light" });
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.name));
  page.on("response", (response) => {
    if (response.status() >= 400 && response.url().includes("/assets/"))
      errors.push(String(response.status()));
  });
  await page.goto("http://127.0.0.1:13773/");
  await page
    .getByText("Provider connections blocked")
    .waitFor({ timeout: 5000 });
  await page.getByRole("button", { name: "Open Janus" }).click();
  await page.waitForURL("http://127.0.0.1:13774/**", { timeout: 55000 });
  await page.waitForSelector(".janus-wordmark", { timeout: 15000 });
  assert.equal(await page.title(), "Janus");
  const { credential } = JSON.parse(
    execFileSync(process.execPath, ["macos/pair.mjs"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }),
  );
  assert.ok(credential);
  await page.goto("about:blank");
  await page
    .goto("http://127.0.0.1:13774/pair#token=" + encodeURIComponent(credential))
    .catch(() => {
      throw Error("Test pairing failed");
    });
  await page
    .getByRole("button", { name: "Start without an agent", exact: true })
    .click({ timeout: 15000 });
  const header = page.getByRole("link", { name: "Janus home" });
  await header.waitFor({ timeout: 20000 });
  assert.equal(await header.innerText(), "");
  const mark = header.locator(".janus-wordmark");
  await mark.evaluate((el) => el instanceof HTMLImageElement && el.decode());
  assert.ok(
    await mark.evaluate(
      (el) => el instanceof HTMLImageElement && el.naturalWidth > 0,
    ),
  );
  assert.ok((await page.title()).includes("Janus"));
  assert.match(
    await page.locator("link[rel=icon]").getAttribute("href"),
    /^\/janus-.*favicon-32/,
  );
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  assert.match(
    await mark.evaluate((el) => getComputedStyle(el).content),
    /Ivory/,
  );
  const privacy = page.getByRole("button", { name: "Privacy", exact: true });
  const modal = page.getByRole("dialog", { name: "Privacy" });
  const panel = page.frameLocator('iframe[title="Janus privacy report"]');
  const current = page.url();
  await privacy.click({ timeout: 5000 });
  await panel
    .getByRole("heading", { name: "Launch settings", exact: true })
    .waitFor({ timeout: 12000 });
  assert.equal(await panel.locator("footer").count(), 0);
  assert.match(await panel.locator("#session").innerText(), /C.UTF-8/);
  await panel.locator("#agents summary").click();
  assert.match(await panel.locator("#agents").innerText(), /OpenAI/);
  const checkLogin = panel.locator("#codex-test");
  const account = panel.locator("#codex-account");
  assert.ok(await checkLogin.isDisabled());
  await account.check();
  await checkLogin.click();
  await panel
    .getByText(/Sign-in blocked.*OpenAI was not contacted/)
    .waitFor({ timeout: 5000 });
  assert.equal(await account.isChecked(), false);
  assert.ok(await checkLogin.isDisabled());
  assert.equal(hits, 1);
  assert.match(await panel.locator("#agents").innerText(), /Google/);
  assert.equal(
    await panel.locator("#google-country").innerText(),
    "Not checked",
  );
  assert.equal(
    await panel.locator("#codex-scope").innerText(),
    "Janus profile",
  );
  await panel.locator("#network summary").click();
  await panel.locator("#reveal").click();
  await panel.getByText("Hide private values").waitFor({ timeout: 4000 });
  await page.keyboard.press("Escape");
  await modal.waitFor({ state: "detached", timeout: 3000 });
  assert.equal(page.url(), current);
  await privacy.click();
  await panel.getByText("Show private values").waitFor({ timeout: 5000 });
  assert.equal(await panel.locator(".ip-location").count(), 0);
  await page.getByRole("button", { name: "Close privacy" }).click();
  await modal.waitFor({ state: "detached", timeout: 3000 });
  assert.equal(page.url(), current);
  await page.reload();
  await privacy.click({ timeout: 15000 });
  await panel.getByText("Show private values").waitFor({ timeout: 5000 });
  await page.keyboard.press("Escape");
  await modal.waitFor({ state: "detached", timeout: 3000 });
  assert.deepEqual(errors, []);
  const at = page.url();
  const stopped = await page.evaluate(async (url) => {
    const popup = window.open(url, "_blank");
    const link = document.createElement("a");
    link.target = "_blank";
    link.href = url;
    document.body.append(link);
    link.click();
    link.remove();
    const response = await fetch(url, { mode: "no-cors" }).catch(() => null);
    location.assign(url);
    return (
      popup === null &&
      response === null &&
      typeof RTCPeerConnection === "undefined"
    );
  }, target);
  assert.ok(stopped);
  await page.locator("#janus-blocked").waitFor({ timeout: 2000 });
  await page.waitForTimeout(300);
  assert.equal(page.url(), at);
  assert.equal(page.context().pages().length, 1);
  assert.equal(hits, 1, "Provider received a request");
  await page.route("**/policy", (route) =>
    route.fulfill({ status: 403, body: "unverified" }),
  );
  await page.reload();
  await page.getByText(/Janus stopped/).waitFor({ timeout: 5000 });
  assert.equal(await page.locator(".janus-wordmark").count(), 0);
  console.log(
    "Blocked OAuth link, popup, fetch and navigation. Unverified reload stopped.",
  );
  console.log(
    "Janus preflight, pairing, home, title, icons dark variant and Privacy dialog passed",
  );
} finally {
  receiver.close();
  stop();
  await browser.close();
  rmSync(home, { recursive: true, force: true });
}
