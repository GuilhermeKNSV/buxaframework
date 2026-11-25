// Owner 2026-11-25 ("lots of broken text"): every literal BUXA.* key in the code and templates exists in en.json.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const en = JSON.parse(readFileSync(join(root, "lang/en.json"), "utf8"));
const has = (k) => k.split(".").reduce((o, x) => (o && typeof o === "object" ? o[x] : undefined), en) !== undefined;
const files = [];
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(mjs|hbs)$/.test(f)) files.push(p); } };
walk(join(root, "src"));
walk(join(root, "templates"));

describe("language keys", () => {
  it("every literal BUXA.* key used has an English text", () => {
    const missing = [];
    for (const f of files) for (const m of readFileSync(f, "utf8").matchAll(/["'`](BUXA\.[A-Za-z0-9_.]+)["'`]/g)) if (!m[1].endsWith(".") && !has(m[1])) missing.push(`${m[1]} (${f.slice(root.length)})`);
    expect(missing).toEqual([]);
  });
});
