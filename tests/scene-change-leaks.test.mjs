import { describe, it, expect, vi } from "vitest";
import { installTurnMarker } from "../src/integrations/turn-marker.mjs";

/** Owner 2026-12-05: teleporting between scenes got stuck or laggy. */
describe("turn marker across scene changes", () => {
  it("a destroyed token leaves Foundry's turnMarkers set and the ticker", () => {
    const hooks = {};
    const ticker = { add: vi.fn(), remove: vi.fn() };
    class G { clear() {} beginFill() { return this; } endFill() { return this; } drawPolygon() { return this; } drawRect() { return this; } lineStyle() { return this; } destroy() { this.destroyed = true; } }
    const proto = { _refreshTurnMarker: vi.fn() };
    const env = { CONFIG: { Token: { objectClass: { prototype: proto } } }, CONST: { TOKEN_TURN_MARKER_MODES: { DISABLED: 0 } }, PIXI: { Graphics: G },
      canvas: { app: { ticker }, tokens: { turnMarkers: new Set() } }, game: { combat: { combatant: { tokenId: "t1" } } }, Hooks: { on: (n, f) => { hooks[n] = f; } } };
    installTurnMarker({ env, enabled: () => true });
    const token = { id: "t1", w: 100, h: 100, document: { turnMarker: { mode: 1 } }, addChild() {} };
    proto._refreshTurnMarker.call(token);
    expect(env.canvas.tokens.turnMarkers.has(token)).toBe(true);
    const g = token.bxfTurnMarker.g;
    hooks.destroyToken(token);
    expect(env.canvas.tokens.turnMarkers.has(token)).toBe(false);
    expect(ticker.remove).toHaveBeenCalled();
    expect(g.destroyed).toBe(true);
    expect(token.bxfTurnMarker).toBeNull();
  });
});
