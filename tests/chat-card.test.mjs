import { describe, it, expect } from "vitest";
import { messageCardHtml } from "../src/ui/chat/roll-cards.mjs";
import { rollView } from "../src/core/dice/roll-view.mjs";

const L = (k) => k;
const d20 = (r, extra = []) => [{ class: "Die", faces: 20, modifiers: extra.length ? ["kh"] : [], results: [{ result: r, active: true }, ...extra] }, { class: "OperatorTerm", operator: "+" }, { class: "NumericTerm", number: 1 }];

describe("chat message card (board 56 C)", () => {
  it("the total tile is the GM's drag handle; players get no handle", () => {
    const v = rollView(d20(13), { total: 14 });
    expect(messageCardHtml({ name: "Aria", img: "a.webp", what: "Strength", rolls: [v] }, { localize: L, isGM: true })).toContain('data-bxf-total="14"');
    expect(messageCardHtml({ name: "Aria", img: "a.webp", what: "Strength", rolls: [v] }, { localize: L, isGM: false })).not.toContain("data-bxf-total");
  });
  it("names are escaped, a missing portrait uses the default, tags join what was rolled", () => {
    const v = rollView(d20(20, [{ result: 5, active: false }]), { total: 21 });
    const html = messageCardHtml({ name: "<b>x</b>aaaaaaaaaaaaaaaaaaaaaaaaaaaa", img: "", what: "Dexterity", rolls: [v] }, { localize: L });
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(html).toContain("icons/svg/mystery-man.svg");
    expect(html).toContain("Dexterity · BUXA.Roll.advantage · BUXA.Roll.nat20");
    expect(html).toContain("is-nat20");
  });
  it("several rolls: one row each; an item use with no roll still gets a card", () => {
    const a = rollView(d20(8), { total: 9 });
    const b = rollView([{ class: "Die", faces: 6, results: [{ result: 4, active: true }] }], { total: 4, damage: true });
    const html = messageCardHtml({ name: "Aria", img: "a", what: "Sword", rolls: [a, b] }, { localize: L, isGM: true });
    expect(html.match(/bxf-msg__tile/g)).toHaveLength(2);
    expect(html).toContain('data-bxf-roll="1"');
    expect(messageCardHtml({ name: "Aria", img: "a", what: "", rolls: [], use: true }, { localize: L })).toContain("bxf-msg__use");
  });
});
