import { readFileSync } from "node:fs";
import { join } from "node:path";
import ipaddr from "ipaddr.js";
import { Reader } from "mmdb-lib";
import { build } from "./release.mjs";

export const edition = "dbip-city-lite-2026-12.mmdb";
export const databasePath = join(build, edition);
const regions = new Intl.DisplayNames("en", {
  type: "region",
  fallback: "none",
});
let database;
function lookup(address) {
  // Load the local database once, and only on explicit reveal of a public IP.
  if (database === undefined) {
    try {
      database = new Reader(readFileSync(databasePath));
    } catch {
      database = null;
    }
  }
  return database?.get(address);
}

export function ipLocation(address, find = lookup) {
  const unknown = "Location unknown";
  try {
    const ip = ipaddr.process(address);
    switch (ip.range()) {
      case "loopback":
        return "This machine";
      case "linkLocal":
        return "Local link";
      case "private":
      case "uniqueLocal":
        return "Private network";
      case "carrierGradeNat":
        return "Shared network";
      case "unicast":
        break;
      default:
        return "Non-public address";
    }
    const row = find(ip.toString());
    const label = regionName(row?.country?.iso_code);
    if (!label) return unknown;
    const city = row?.city?.names?.en;
    return label + (city ? " · " + city : "");
  } catch {
    return unknown;
  }
}

export function lookupCountry(address) {
  return lookup(address)?.country?.iso_code;
}
export function regionName(code) {
  if (typeof code !== "string") return;
  if (!/^[A-Z]{2}$/.test(code ?? "") || code === "ZZ") return;
  const country = regions.of(code);
  if (!country) return;
  const flag = String.fromCodePoint(
    ...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65),
  );
  return flag + " " + country;
}
