import { Resvg } from "@resvg/resvg-js";
import { readFileSync } from "node:fs";

export function icon(size, dock = false) {
  const seal = readFileSync(
    new URL("./brand/Small-Seal-Ivory.svg", import.meta.url),
    "utf8",
  );
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 320 320">
    <g transform="${dock ? "translate(22 22) scale(.8625)" : "scale(1)"}">
      <rect width="320" height="320" rx="72" fill="#10100F"/>
      <g transform="translate(18 18) scale(.8875)">${seal}</g>
    </g></svg>`;
  return new Resvg(svg).render().asPng();
}
