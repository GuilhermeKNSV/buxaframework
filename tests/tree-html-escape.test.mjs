import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { previewChipHtml, importAskHtml, lostAskHtml, esc } from "../src/ui/trees/tree-html.mjs";
import { escHtml } from "../src/ui/roleplay/stage-view.mjs";

// Names typed by people (actors, trees, scenes, currencies, items) go into innerHTML / dialog HTML: they are escaped.
const L = (k) => k;
const F = (k, d) => `${k}:${Object.values(d).join("|")}`;
const BAD = `<img src=x onerror="alert(1)">`;

describe("tree editor HTML escapes names", () => {
  it("esc escapes the five HTML characters", () => {
    expect(esc(`<a href="x" title='y'>&</a>`)).toBe("&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;");
    expect(escHtml(`<b>"'&`)).not.toMatch(/[<>"'&](?!#|amp;|lt;|gt;|quot;)/);
  });
  it("preview chip escapes the actor name", () => {
    const html = previewChipHtml({ name: BAD }, { L, F });
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
    expect(html).toContain('data-te="unpreview"');
  });
  it("import question escapes the tree name", () => {
    expect(importAskHtml(BAD, F)).not.toContain("<img");
  });
  it("lost-ranks question escapes actor names", () => {
    const html = lostAskHtml([{ name: BAD, nodes: 2 }, { name: "Aria", nodes: 1 }], F);
    expect(html).not.toContain("<img");
    expect(html).toContain("Aria (1)");
  });
});

describe("other tree / roleplay dialogs escape names", () => {
  const src = (p) => readFileSync(new URL(`../src/ui/${p}`, import.meta.url), "utf8");
  it("tree settings: currency, actor and tree names", () => {
    const s = src("trees/tree-config.mjs");
    expect(s).toMatch(/\{ name: esc\(name\), n: used \}/);
    expect(s).toMatch(/who: esc\(b\.dataset\.actor \? actor\.name/);
  });
  it("tree items: item and tree names in the ask dialogs", () => {
    const s = src("trees/trees-setup.mjs");
    expect(s).not.toMatch(/\{ item: item\.name/);
  });
  it("stage editor: scene name in the delete question", () => {
    expect(src("roleplay/stage-editor.mjs")).toMatch(/\{ name: (esc|escHtml)\(this\.scene\?\.name/);
  });
});
