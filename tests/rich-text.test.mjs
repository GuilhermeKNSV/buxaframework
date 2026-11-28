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
