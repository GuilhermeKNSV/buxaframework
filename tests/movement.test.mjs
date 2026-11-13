import { describe, it, expect, vi } from "vitest";
import { walkedBefore, moveSummary, speedFor } from "../src/core/combat/movement.mjs";
import { installMovementRuler, LINE } from "../src/integrations/movement-ruler.mjs";
import { installTurnMarker, markerShapes, MARKER_STYLES } from "../src/integrations/turn-marker.mjs";

// A path: two walked waypoints (history, 10 ft) then the new move to 25 ft.
const chain = () => {
  const a = { stage: "passed", measurement: { distance: 0, cost: 0 } };
  const b = { stage: "passed", measurement: { distance: 10, cost: 10 }, previous: a, actionConfig: { visualize: true } };
  const c = { stage: "planned", measurement: { distance: 20, cost: 20 }, previous: b };
  const d = { stage: "planned", measurement: { distance: 25, cost: 25 }, previous: c, action: "walk", center: { x: 100, y: 100 }, actionConfig: { visualize: true } };
  a.next = b; b.next = c; c.next = d;
  return { a, b, c, d };
};

describe("movement ruler numbers (board 42)", () => {
  it("separates this move from what was walked before, against the speed", () => {
    const { d } = chain();
    expect(walkedBefore(d)).toBe(10);
    expect(moveSummary(d, 30)).toEqual({ move: 15, walked: 10, total: 25, speed: 30, over: false });
    expect(moveSummary(d, 20).over).toBe(true);
    expect(moveSummary(d, 0).speed).toBeNull();
  });
  it("a move with no history walked nothing; difficult terrain counts by cost", () => {
    const w = { stage: "planned", measurement: { distance: 10, cost: 20 }, previous: { stage: "planned", measurement: { distance: 0, cost: 0 } } };
    expect(moveSummary(w, 30)).toEqual({ move: 20, walked: 0, total: 20, speed: 30, over: false });
  });
  it("speed: the action's own or walking when faster", () => {
    expect(speedFor({ walk: 30, fly: 60 }, "fly")).toBe(60);
    expect(speedFor({ walk: 30, climb: 15 }, "climb")).toBe(30);
    expect(speedFor(null, "walk")).toBeNull();
    expect(speedFor({ walk: 30, fly: 20 }, "fly", { walkFallback: false })).toBe(20);
  });
});

describe("movement ruler class", () => {
  class Base {
    static WAYPOINT_LABEL_TEMPLATE = "foundry.hbs";
    constructor() { this.token = { h: 100, actor: { system: { attributes: { movement: { speeds: { walk: 30 } } } } } }; }
    _getGridHighlightStyle() { return { color: 1, alpha: 0.5 }; }
    _getSegmentStyle() { return { width: 4, color: 2, alpha: 1 }; }
    _getWaypointStyle() { return { radius: 6, color: 3, alpha: 1 }; }
    _getWaypointLabelContext() { return { foundry: true }; }
  }
  const setup = (on) => {
    const state = { on };
    const env = { CONFIG: { Token: { rulerClass: Base } }, canvas: { dimensions: { uiScale: 1 }, grid: { units: "ft" } }, game: { i18n: { lang: "en" }, user: { id: "me" } } };
    const Cls = installMovementRuler({ env, enabled: () => state.on, template: "buxa.hbs" });
    return { env, Cls, ruler: new Cls(), state };
  };
  it("on: no coloured squares, a neutral line, one label at the end with walked and speed", () => {
    const { Cls, ruler, env } = setup(true);
    expect(env.CONFIG.Token.rulerClass).toBe(Cls);
    expect(Cls.WAYPOINT_LABEL_TEMPLATE).toBe("buxa.hbs");
    const { b, d } = chain();
    expect(ruler._getGridHighlightStyle(d)).toEqual({ alpha: 0 });
    expect(ruler._getSegmentStyle(d)).toMatchObject({ color: LINE, alpha: 1 });
    expect(ruler._getSegmentStyle(b)).toMatchObject({ alpha: 0.45 });
    expect(ruler._getWaypointLabelContext(d.previous, {})).toBeUndefined();
    // The walked path's own end says how far the token moved this turn (no "+ this move").
    expect(ruler._getWaypointLabelContext({ ...b, next: null, center: { x: 0, y: 0 } }, {})).toMatchObject({ total: "10", move: null, cssClass: "is-walked" });
    // ...but not while this user plans a move for that token (one label, at the end of the move).
    ruler.token._plannedMovement = { me: {} };
    expect(ruler._getWaypointLabelContext({ ...b, next: null, center: { x: 0, y: 0 } }, {})).toBeUndefined();
    expect(ruler._getWaypointLabelContext(d, {})).toMatchObject({ move: "15", walked: "10", total: "25", speed: "30", units: "ft" });
  });
  it("off: the system's ruler exactly as before", () => {
    const { Cls, ruler, state } = setup(false);
    const { d } = chain();
    expect(Cls.WAYPOINT_LABEL_TEMPLATE).toBe("foundry.hbs");
    expect(ruler._getGridHighlightStyle(d)).toEqual({ color: 1, alpha: 0.5 });
    expect(ruler._getWaypointLabelContext(d, {})).toEqual({ foundry: true });
    state.on = true;
    expect(Cls.WAYPOINT_LABEL_TEMPLATE).toBe("buxa.hbs");
  });
});

describe("turn marker (boards 42, 44)", () => {
  it("every style is still under reduced motion and moves otherwise; the pointer sits above the token", () => {
    for (const st of MARKER_STYLES) {
      expect(markerShapes(st, 100, 100, 0, true), st).toEqual(markerShapes(st, 100, 100, 3, true));
      expect(markerShapes(st, 100, 100, 0, false), st).not.toEqual(markerShapes(st, 100, 100, 0.6, false));
    }
    const arrow = markerShapes("pointer", 100, 100, 0, true).at(-1);
    const ys = arrow.points.filter((_, i) => i % 2 === 1);
    expect(Math.max(...ys)).toBeLessThan(0);
    expect(markerShapes("unknown", 100, 100, 0, true)).toEqual(markerShapes("pointer", 100, 100, 0, true));
  });
  function setup(on) {
    const original = vi.fn();
    const proto = { _refreshTurnMarker: original };
    const ticker = { add: vi.fn(), remove: vi.fn() };
    class G { constructor() { this.position = { set() {} }; } clear() {} lineStyle() { return this; } beginFill() { return this; } endFill() { return this; } drawPolygon() { return this; } drawRect() { return this; } destroy() { this.destroyed = true; } }
    const env = { CONFIG: { Token: { objectClass: { prototype: proto } } }, CONST: { TOKEN_TURN_MARKER_MODES: { DISABLED: 0 } }, PIXI: { Graphics: G },
      canvas: { app: { ticker }, tokens: { turnMarkers: new Set() } }, game: { combat: { combatant: { tokenId: "t1" } } } };
    const state = { on };
    installTurnMarker({ env, enabled: () => state.on });
    const token = { id: "t1", x: 0, y: 0, w: 100, h: 100, center: { x: 50, y: 50 }, document: { turnMarker: { mode: 1 } }, children: [], addChild(c) { this.children.push(c); }, turnMarker: { destroy: vi.fn() } };
    return { proto, original, token, ticker, state, env };
  }
  it("on: Foundry's spinning marker goes, Buxa's pointer comes; not your turn: nothing", () => {
    const w = setup(true);
    const foundry = w.token.turnMarker;
    w.proto._refreshTurnMarker.call(w.token);
    expect(foundry.destroy).toHaveBeenCalled();
    expect(w.original).not.toHaveBeenCalled();
    expect(w.token.bxfTurnMarker).toBeTruthy();
    expect(w.ticker.add).toHaveBeenCalled();
    w.env.game.combat.combatant.tokenId = "other";
    w.proto._refreshTurnMarker.call(w.token);
    expect(w.token.bxfTurnMarker).toBeNull();
    expect(w.ticker.remove).toHaveBeenCalled();
  });
  it("off: Foundry's own marker code runs", () => {
    const w = setup(false);
    w.proto._refreshTurnMarker.call(w.token);
    expect(w.original).toHaveBeenCalled();
  });
});
