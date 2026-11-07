// Architecture check (ADR 0004). Exit 1 on any violation.
// Rules: layer import direction, no Foundry/DOM globals in core/data, file size, i18n in templates,
// no `!important` outside the reduced-motion reset, no deprecated `-=` deletion keys, no dnd5e `bonuses.` keys.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const LAYERS = ["core", "data", "services", "ui", "integrations"];
const ALLOWED = {
  core: ["core"],
  data: ["core", "data"],
  services: ["core", "data", "services"],
  ui: ["core", "data", "services", "ui"],
  integrations: ["core", "data", "services", "integrations"]
};
const PURE_FORBIDDEN = /\b(game|foundry|CONFIG|Hooks|canvas|ui|document|window|globalThis)\s*[.[]/;
const SOFT_LINES = 400;
const HARD_LINES = 600;

function walk(dir, out = []) {
  let entries;
  try { entries = readdirSync(dir); } catch { return out; }
  for (const name of entries) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
const layerOf = (file) => relative(join(root, "src"), file).split(sep)[0];

export function checkArchitecture() {
  const errors = [];
  const warnings = [];

  for (const file of walk(join(root, "src")).filter((f) => f.endsWith(".mjs"))) {
    const rel = relative(root, file).replaceAll(sep, "/");
    const src = readFileSync(file, "utf8");
    const code = stripComments(src);
    const lines = src.split("\n").length;
    if (lines > HARD_LINES) errors.push(`${rel}: ${lines} lines (hard limit ${HARD_LINES})`);
    else if (lines > SOFT_LINES) warnings.push(`${rel}: ${lines} lines (soft limit ${SOFT_LINES})`);

    const layer = layerOf(file);
    if (LAYERS.includes(layer)) {
      for (const m of code.matchAll(/(?:import|export)[^'"]*?from\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g)) {
        const spec = m[1] ?? m[2];
        if (!spec.startsWith(".")) {
          if (layer === "core" || layer === "data") errors.push(`${rel}: ${layer}/ may not import package "${spec}"`);
          continue;
        }
        const target = layerOf(resolve(dirname(file), spec));
        if (LAYERS.includes(target) && !ALLOWED[layer].includes(target)) {
          errors.push(`${rel}: ${layer}/ may not import from ${target}/ (${spec})`);
        }
      }
      if ((layer === "core" || layer === "data") && PURE_FORBIDDEN.test(code)) {
        errors.push(`${rel}: ${layer}/ must not use Foundry or DOM globals`);
      }
    } else if (rel !== "src/main.mjs") {
      errors.push(`${rel}: file outside the five layers`);
    }

    if (/["']-=\w|["']==\w/.test(code)) errors.push(`${rel}: deprecated "-=" / "==" update keys; use _del / _replace`);
    if (/\.bonuses\.(check|save|skill|abilities)/.test(code)) errors.push(`${rel}: old dnd5e bonuses.* key (removed in 6.2)`);
  }

  for (const file of walk(join(root, "templates")).filter((f) => f.endsWith(".hbs"))) {
    const rel = relative(root, file).replaceAll(sep, "/");
    const text = readFileSync(file, "utf8")
      .replace(/\{\{!--[\s\S]*?--\}\}/g, "")
      .replace(/\{\{[\s\S]*?\}\}/g, "")
      .replace(/<[^>]*>/g, " ");
    const bare = text.match(/[A-Za-z]{3,}[A-Za-z ,.'!?-]*/g);
    if (bare) errors.push(`${rel}: hardcoded text "${bare[0].trim()}" — use {{localize}}`);
  }

  for (const file of walk(join(root, "styles")).filter((f) => f.endsWith(".css"))) {
    const rel = relative(root, file).replaceAll(sep, "/");
    const css = readFileSync(file, "utf8");
    if (/!important/.test(css)) errors.push(`${rel}: !important is not allowed`);
    if (rel.startsWith("styles/features/")) {
      for (const [, selector, block] of stripComments(css).matchAll(/([^{}]*bxf-[\w-]*panel(?![\w-])[^{}]*)\{([^}]*)\}/g)) {
        if (/display\s*:/.test(block) && !selector.includes(".is-active")) {
          errors.push(`${rel}: feature CSS sets display on a tab panel without .is-active (overrides tab hiding)`);
        }
      }
    }
    if (rel !== "styles/tokens.css" && /#[0-9a-fA-F]{3,8}\b/.test(stripComments(css))) {
      errors.push(`${rel}: hardcoded color — use a --bxf-* token`);
    }
  }

  return { errors, warnings };
}

const isMain = process.argv[1] && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]);
if (isMain) {
  const { errors, warnings } = checkArchitecture();
  for (const w of warnings) console.warn(`warn  ${w}`);
  for (const e of errors) console.error(`error ${e}`);
  console.log(`Architecture check: ${errors.length} error(s), ${warnings.length} warning(s)`);
  process.exit(errors.length ? 1 : 0);
}
