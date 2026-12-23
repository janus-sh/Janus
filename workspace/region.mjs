// A manually imported, dated observation. Never read a provider profile or contact Google.
import { readFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import { build } from "./release.mjs";
import { lookupCountry, regionName } from "./ip-location.mjs";

export function regionCheck(
  record,
  interfaces,
  reveal,
  country = lookupCountry,
  now = Date.now(),
) {
  const unknown = { value: "Not checked", mismatch: false };
  if (
    !record ||
    typeof record.address !== "string" ||
    !Object.values(interfaces)
      .flat()
      .some(
        (i) =>
          i &&
          !i.internal &&
          i.family === "IPv6" &&
          i.address === record.address,
      )
  )
    return unknown;
  const time = Date.parse(record.checkedAt);
  const detected = regionName(record.country);
  if (
    !detected ||
    !Number.isFinite(time) ||
    time > now ||
    now - time > 86400000
  )
    return unknown;
  const local = country(record.address);
  const mismatch = !!regionName(local) && local !== record.country;
  if (!reveal) return { value: "Hidden", mismatch };
  return {
    value: detected,
    mismatch,
    note:
      "IPv6 test · " +
      new Date(time).toISOString().slice(0, 16).replace("T", " ") +
      " UTC" +
      (mismatch ? " · DB-IP: " + regionName(local) : ""),
  };
}

export function googleRegion(reveal) {
  try {
    const record = JSON.parse(
      readFileSync(join(build, "antigravity-region.json"), "utf8"),
    );
    return regionCheck(record, networkInterfaces(), reveal);
  } catch {
    return { value: "Not checked", mismatch: false };
  }
}
