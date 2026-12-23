import test from "node:test";
import assert from "node:assert/strict";
import { regionCheck } from "./region.mjs";

const address = "2001:db8::1";
const machine = { eth0: [{ address, family: "IPv6", internal: false }] };
const now = Date.now();
const observation = {
  address,
  country: "DE",
  checkedAt: new Date(now - 30000).toISOString(),
};
const check = (
  value = observation,
  server = machine,
  reveal = true,
  country = "FR",
) => regionCheck(value, server, reveal, () => country, now);
test("Antigravity can disagree with the offline city database without revealing an address", () => {
  assert.deepEqual(check(observation, machine, false), {
    value: "Hidden",
    mismatch: true,
  });
  assert.equal(check().mismatch, true);
  assert.match(check().value, /Germany/);
  assert.match(check().note, /UTC.*France/);
  assert.equal(check(observation, machine, true, "DE").mismatch, false);
  assert.equal(check(observation, machine, true, null).mismatch, false);
});
test("Never attribute a different server's region or an expired test to this IPv6 address", () => {
  for (const result of [
    check(null),
    check(observation, {}),
    check({ ...observation, country: "ZZ" }),
    check({
      ...observation,
      checkedAt: new Date(now - 86400001).toISOString(),
    }),
    check({ ...observation, checkedAt: new Date(now + 10).toISOString() }),
  ])
    assert.deepEqual(result, { value: "Not checked", mismatch: false });
});
