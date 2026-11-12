import { describe, it, expect } from "vitest";
import { defaultBar, readBar, canSeeBar, layoutBars, barText } from "../src/core/hud/bars.mjs";

describe("token bars (M8, hotbar-hud R28–R35, R50, R51, I11)", () => {
  it("defaults: SAO top, value and max; NPC bars for owner and GM (R50)", () => {
    expect(defaultBar()).toMatchObject({ style: "sao", side: "top", value: true, max: true, label: false, visibility: "everyone" });
    expect(defaultBar("npc").visibility).toBe("owner");
  });

  it("clamps ranges and moves vertical bars to a side (R34, R35)", () => {
    const b = readBar({ style: "vertical", side: "top", scale: 9, thickness: 1, opacity: 0, x: 999 });
    expect(b).toMatchObject({ side: "right", scale: 2.5, thickness: 4, opacity: 0.2, x: 250 });
  });

  it("visibility: GM always, owner, chosen users", () => {
    const users = { ...defaultBar(), visibility: "users", users: ["u2"] };
    expect(canSeeBar(users, { isGM: false, isOwner: false, userId: "u2" })).toBe(true);
    expect(canSeeBar(users, { isGM: false, isOwner: false, userId: "u3" })).toBe(false);
    expect(canSeeBar({ ...defaultBar(), visibility: "owner" }, { isGM: true, isOwner: false })).toBe(true);
  });

  it("bars on one side stack outward; vertical fills sit beside the token; pure (I11)", () => {
    const bar = defaultBar();
    const out = layoutBars(100, 100, [{ id: "hp", pct: 0.5, bar }, { id: "mp", pct: 2, bar }]);
    expect(out[0].y).toBeGreaterThan(out[1].y);
    expect(out[1].fill).toBe(1);
    const v = layoutBars(100, 100, [{ id: "hp", pct: 0.3, bar: readBar({ style: "vertical", side: "left" }) }])[0];
    expect(v).toMatchObject({ vertical: true, h: 100 });
    expect(v.x).toBeLessThan(0);
    expect(layoutBars(100, 100, [{ id: "hp", pct: 0.5, bar }])).toEqual(layoutBars(100, 100, [{ id: "hp", pct: 0.5, bar }]));
  });

  it("number text follows the switches", () => {
    const r = { label: "Health", value: 41, max: 64 };
    expect(barText(r, defaultBar())).toBe("41 / 64");
    expect(barText(r, { ...defaultBar(), max: false, label: true })).toBe("Health 41");
  });
});
