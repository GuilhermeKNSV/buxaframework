import { describe, it, expect } from "vitest";
import { richText, runsOf, isRich } from "../src/core/items/rich-text.mjs";

describe("rich text", () => {
  it("keeps bullets, gaps and dividers as written", () => {
    const b = richText("* Para um Saiyajin.\n\n \n* Embora muitos.\n---\nFim **forte** e *leve*.");
    expect(b.map((x) => x.kind)).toEqual(["li", "gap", "li", "hr", "p"]);
    expect(b[0].runs[0].text).toBe("Para um Saiyajin.");
    expect(b[4].runs).toEqual([
      { text: "Fim ", bold: false, italic: false }, { text: "forte", bold: true, italic: false },
      { text: " e ", bold: false, italic: false }, { text: "leve", bold: false, italic: true }, { text: ".", bold: false, italic: false }]);
  });
  it("plain one line is not rich; no gap at the ends or next to a divider", () => {
    expect(isRich(richText("Just text"))).toBe(false);
    expect(richText("\n\nA\n\n---\n\nB\n\n").map((x) => x.kind)).toEqual(["p", "hr", "p"]);
  });
  it("leaves lone stars and snake_case alone", () => {
    expect(runsOf("2 * 3 = 6 and my_var_name")).toEqual([{ text: "2 * 3 = 6 and my_var_name", bold: false, italic: false }]);
  });
});

import { wrapLines, clearMarks } from "../src/core/items/rich-text.mjs";
describe("rich text: board 88", () => {
  it("reads colours, fonts, symbols, titles and divider kinds", () => {
    const b = richText("# Saiyajin\n◆ {c:#E05A5A}forças **adormecidas**{/} e {f:Modesto Condensed}fim{/}\n===\n✦ ✦ ✦");
    expect(b.map((x) => x.kind)).toEqual(["h", "li", "hr", "hr"]);
    expect(b[1].mark).toBe("◆");
    expect(b[1].runs).toEqual([
      { text: "forças ", bold: false, italic: false, color: "#e05a5a", css: "color:#e05a5a" },
      { text: "adormecidas", bold: true, italic: false, color: "#e05a5a", css: "color:#e05a5a" },
      { text: " e ", bold: false, italic: false },
      { text: "fim", bold: false, italic: false, font: "Modesto Condensed", css: "font-family:'Modesto Condensed'" }]);
    expect(b[2].variant).toBe("double");
    expect(b[3]).toMatchObject({ variant: "ornament", glyphs: "✦ ✦ ✦" });
  });
  it("ignores unsafe marks", () => {
    expect(runsOf("{c:red;x}a{f:a'b}")).toEqual([{ text: "{c:red;x}a{f:a'b}", bold: false, italic: false }]);
  });
  it("paints a selection line by line, keeping list marks outside", () => {
    const t = "• one\n• two";
    const r = wrapLines(t, 0, t.length, "{c:#ff0000}");
    expect(r.text).toBe("• {c:#ff0000}one{/}\n• {c:#ff0000}two{/}");
    expect(wrapLines("ab", 1, 1, "{f:X}")).toEqual({ text: "a{f:X}{/}b", start: 6, end: 6 });
    expect(clearMarks(r.text, 3, 4).text).toBe("• one\n• {c:#ff0000}two{/}");
  });
});

import { validateLineStyle, lineLook, POWER_FORMS } from "../src/core/items/writing.mjs";
import { normalizeItemDisplay } from "../src/core/items/display-defaults.mjs";
describe("power styles (board 88)", () => {
  const errs = (style) => { const out = []; validateLineStyle(style, "s", (f, m) => out.push(`${f}: ${m}`)); return out; };
  it("accepts the five styles, a symbol and a title", () => {
    for (const form of POWER_FORMS) expect(errs({ form })).toEqual([]);
    expect(errs({ form: "marker", glyph: "◆" })).toEqual([]);
    expect(errs({ form: "banner", title: "Trait" })).toEqual([]);
    expect(errs({ form: "sparkle" })).toHaveLength(1);
    expect(errs({ glyph: "abc" })).toHaveLength(1);
  });
  it("reads the look, and the world default is Line", () => {
    expect(lineLook({ form: "box", glyph: " ", title: "Gift" }, "revealed", false)).toMatchObject({ form: "box", glyph: null, title: "Gift" });
    expect(normalizeItemDisplay({}).value?.look?.powerForm ?? normalizeItemDisplay({}).look?.powerForm).toBe("line");
  });
});
