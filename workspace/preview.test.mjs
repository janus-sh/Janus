import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createLauncher } from "./launcher.mjs";
import "./preview.mjs";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { build } from "./release.mjs";

test(
  "mobile and desktop preflight, cancel, explicit start and offline demo",
  { timeout: 30000 },
  async (t) => {
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH,
    });
    t.after(() => browser.close());
    const calls = [];
    const { server, stop } = createLauncher(async (locale) =>
      calls.push(locale),
    );
    t.after(stop);
    await new Promise((resolve) =>
      server.listen(0, "127.0.0.1", () => resolve(undefined)),
    );
    const origin =
      "http://127.0.0.1:" +
      /** @type {import("node:net").AddressInfo} */ (server.address()).port;
    const page = await browser.newPage();
    const errors = [],
      external = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin === "http://127.0.0.1:13774")
        return route.fulfill({
          contentType: "text/html",
          body: "Workspace ready",
        });
      if (url.origin === origin || url.protocol === "file:")
        return route.continue();
      external.push(url.origin);
      return route.abort();
    });
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(origin);
      await page.locator("#agents summary").click();
      const check = page.locator("#codex-test");
      assert.ok(await check.isDisabled());
      await page.locator("#codex-account").check();
      await check.click();
      await page
        .getByText(/Sign-in blocked.*OpenAI was not contacted/)
        .waitFor();
      assert.ok(await check.isDisabled());
      assert.equal(calls.length, 0);
      for (const name of ["files", "system", "network", "browser"])
        await page.locator("#" + name + " summary").click();
      assert.equal(await page.locator(".ip-location").count(), 0);
      await page.locator("#reveal").click();
      await page.getByText("Hide private values").waitFor();
      assert.ok((await page.locator("#network .ip-location").count()) > 0);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await page.locator("#reveal").click();
      assert.equal(await page.locator("#browser dd").innerText(), "Hidden");
      assert.equal(await page.locator(".ip-location").count(), 0);
      await page.locator("#cancel").click();
      assert.equal(await page.locator("dd").count(), 0);
    }
    await page.goto(pathToFileURL(join(build, "janus-demo.html")).href);
    await page.locator("#network summary").click();
    await page.locator("#reveal").click();
    await page.getByText("Hide private values").waitFor();
    assert.equal(await page.getByText("🇫🇷 France · Paris").count(), 2);
    await page.locator("#reveal").click();
    assert.equal(await page.locator(".ip-location").count(), 0);
    await page.locator("#launch").click();
    assert.match(await page.locator("#status").innerText(), /Demo only/);
    assert.deepEqual(calls, []);
    await page.goto(origin);
    await page.locator("#locale").check();
    await page.locator("#launch").click();
    await page.getByText("Workspace ready").waitFor();
    assert.deepEqual(calls, [true]);
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
  },
);
