// Generates styles/tokens.css from the design system's tokens.json (the single source).
// Usage: node tools/build-tokens.mjs [--check]   (--check fails if tokens.css is stale)
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const SOURCE = `${root}design/system/project/tokens.json`;
const TARGET = `${root}styles/tokens.css`;

export function tokensToCss(tokens) {
  const lines = [];
  const add = (name, value) => lines.push(`    --bxf-${name}: ${value};`);
  for (const t of tokens.color.tokens) add(t.name, typeof t.value === "string" ? t.value : t.value.dark);
  for (const [name, stack] of Object.entries(tokens.type.families)) add(`font-${name}`, stack);
  for (const family of ["spacing", "radius", "shadow"]) {
    for (const t of tokens[family]?.tokens ?? []) add(t.name, t.value);
  }
  return [
    "/* Buxa Framework — generated from design/system/project/tokens.json. Do not edit. */",
    "@layer bxf.tokens {",
    "  .bxf {",
    ...lines,
    "  }",
    "}",
    ""
  ].join("\n");
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const css = tokensToCss(JSON.parse(readFileSync(SOURCE, "utf8")));
  if (process.argv.includes("--check")) {
    let current = "";
    try { current = readFileSync(TARGET, "utf8"); } catch { /* missing counts as stale */ }
    if (current.replace(/\r\n/g, "\n") !== css) {
      console.error("styles/tokens.css is stale. Run: npm run tokens");
      process.exit(1);
    }
  } else {
    writeFileSync(TARGET, css);
    console.log("Wrote styles/tokens.css");
  }
}
