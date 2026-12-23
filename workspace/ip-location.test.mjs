import { test } from "node:test";
import assert from "node:assert/strict";
import { ipLocation } from "./ip-location.mjs";

test("public IPv4 and IPv6 show a flag, country and city", () => {
  const find = () => ({
    country: { iso_code: "FR" },
    city: { names: { en: "Paris" } },
  });
  for (const ip of ["8.8.8.8", "2606:4700:4700::1111"]) {
    assert.equal(ipLocation(ip, find), "🇫🇷 France · Paris");
  }
});
test("local and special addresses do not get a geographic location", () => {
  let count = 0;
  const find = () => {
    count++;
  };
  for (const [ip, label] of [
    ["127.0.0.53", "This machine"],
    ["::1", "This machine"],
    ["fe80::1%eth0", "Local link"],
    ["10.0.0.1", "Private network"],
    ["fd00::2", "Private network"],
    ["::ffff:192.168.10.1", "Private network"],
    ["100.64.0.4", "Shared network"],
    ["192.0.2.1", "Non-public address"],
    ["2001:db8::1", "Non-public address"],
  ])
    assert.equal(ipLocation(ip, find), label);
  assert.equal(count, 0);
});
test("partial and missing data do not invent a city or abort inspection", () => {
  assert.equal(
    ipLocation("1.1.1.1", () => ({ country: { iso_code: "AU" } })),
    "🇦🇺 Australia",
  );
  for (const find of [
    () => null,
    () => ({ country: { iso_code: "ZZ" } }),
    () => {
      throw Error("broken file");
    },
  ])
    assert.equal(ipLocation("1.1.1.1", find), "Location unknown");
});
