/**
 * Buxa turn marker (board 42; owner 2026-11-13: remake Foundry's spinning "your turn" marker).
 * Board 44 (owner 2026-11-13, B): a gold pointer above the token whose turn it is, bobbing a little; or corner brackets,
 * a floor bar or a lit cell (setting turnMarkerStyle). Square shapes, nothing spins; reduced motion: still.
 * Foundry decides when a token shows its marker in `Token#_refreshTurnMarker` (combat changes set that refresh
 * flag); Buxa wraps it: setting on → Foundry's marker is removed and Buxa's drawn instead; off → Foundry's, untouched.
 * The world's own combat settings are never changed.
 * Verified: client/canvas/placeables/token.mjs `_refreshTurnMarker` (markersEnabled && combatant.tokenId === id,
 * canvas.tokens.turnMarkers), position = token center - token position; TokenTurnMarker in tokens/turn-marker.mjs.
 *
 * deps: { env, enabled() → boolean, style() → one of MARKER_STYLES }
 */
export const GOLD = 0xd9b25a;
export const BOSS_RED = 0xd23c3c;
const SHADOW = 0x000000;
export const MARKER_STYLES = Object.freeze(["pointer", "brackets", "bar", "cell"]);

/**
 * What to draw for one frame (board 44; owner picked B, the pointer). Square shapes only, nothing spins.
 * w, h: token size; t: seconds; still: reduced motion. Coordinates from the token's top-left.
 * boss (board 49 A, owner 2026-11-14): red and thicker on a Boss's turn.
 * → [{ kind: "poly", points: [x, y, …], color, alpha } | { kind: "rect", x, y, w, h, color, alpha, line? }]
 */
export function markerShapes(style, w, h, t, still, { boss = false } = {}) {
  const col = boss ? BOSS_RED : GOLD;
  const thick = boss ? 1.6 : 1;
  const wave = still ? 0.5 : (Math.sin(t * 2.4) + 1) / 2;
  switch (style) {
    case "brackets": {
      const pad = Math.max(4, w * 0.08);
      const len = Math.max(10, Math.min(w, h) * 0.22);
      const k = Math.max(3, Math.min(w, h) * 0.04) * thick;
      const a = 0.65 + 0.35 * wave;
      const L = -pad;
      const T = -pad;
      const R = w + pad;
      const B = h + pad;
      return [
        [L, T, len, k], [L, T, k, len], [R - len, T, len, k], [R - k, T, k, len],
        [L, B - k, len, k], [L, B - len, k, len], [R - len, B - k, len, k], [R - k, B - len, k, len]
      ].map(([x, y, rw, rh]) => ({ kind: "rect", x, y, w: rw, h: rh, color: col, alpha: a }));
    }
    case "bar": {
      const y = h + Math.max(4, h * 0.05);
      const bh = Math.max(4, h * 0.06) * thick;
      return [
        { kind: "rect", x: w * 0.05 - 3, y: y - 3, w: w * 0.9 + 6, h: bh + 6, color: col, alpha: 0.12 + 0.12 * wave },
        { kind: "rect", x: w * 0.05, y, w: w * 0.9, h: bh, color: col, alpha: 0.95 }
      ];
    }
    case "cell":
      return [
        { kind: "rect", x: 0, y: 0, w, h, color: col, alpha: 0.14 + 0.08 * wave },
        { kind: "rect", x: 0, y: 0, w, h, color: col, alpha: 0.95, line: 2 * thick }
      ];
    default: {
      // pointer: a gold arrow above the token, bobbing a little
      const s = Math.max(10, w * 0.16) * (boss ? 1.25 : 1);
      const bob = still ? 0 : wave * Math.max(3, h * 0.05);
      const tip = -Math.max(6, h * 0.08) - bob;
      const top = tip - s * 1.3;
      const cx = w / 2;
      return [
        { kind: "poly", points: [cx - s + 2, top + 2, cx + s + 2, top + 2, cx + 2, tip + 2], color: SHADOW, alpha: 0.45 },
        { kind: "poly", points: [cx - s, top, cx + s, top, cx, tip], color: col, alpha: 1 }
      ];
    }
  }
}

export function installTurnMarker({ env, enabled, style = () => "pointer", boss = () => false }) {
  const proto = env.CONFIG.Token.objectClass?.prototype;
  if (!proto?._refreshTurnMarker) return null;
  const original = proto._refreshTurnMarker;
  const still = () => env.document?.documentElement?.classList?.contains("bxf-reduced-motion") || env.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;

  function drop(token) {
    env.canvas.tokens?.turnMarkers?.delete(token);
    const m = token.bxfTurnMarker;
    if (!m) return;
    env.canvas.app?.ticker?.remove(m.tick);
    if (!m.g.destroyed) m.g.destroy();
    token.bxfTurnMarker = null;
  }

  function show(token) {
    // Foundry refreshes only tokens in this set when the turn moves on (Combat#_updateTurnMarkers): keep ours in it,
    // or the old ring would stay on the previous token.
    env.canvas.tokens?.turnMarkers?.add(token);
    if (token.bxfTurnMarker && !token.bxfTurnMarker.g.destroyed) return;
    const g = new env.PIXI.Graphics();
    g.eventMode = "none";
    token.addChild(g);
    const start = env.performance?.now?.() ?? Date.now();
    const tick = () => {
      if (g.destroyed || token.destroyed) { env.canvas.app?.ticker?.remove(tick); return; }
      const t = ((env.performance?.now?.() ?? Date.now()) - start) / 1000;
      g.clear();
      // The pointer stands over the unit's effects (token-effects.mjs), not on them.
      g.y = style() === "pointer" ? -(token.bxfEffectsHigh ?? 0) : 0;
      for (const sh of markerShapes(style(), token.w, token.h, t, still(), { boss: boss(token) })) {
        if (sh.kind === "poly") g.beginFill(sh.color, sh.alpha).drawPolygon(sh.points).endFill();
        else if (sh.line) g.lineStyle(sh.line, sh.color, sh.alpha).drawRect(sh.x, sh.y, sh.w, sh.h).lineStyle(0);
        else g.beginFill(sh.color, sh.alpha).drawRect(sh.x, sh.y, sh.w, sh.h).endFill();
      }
    };
    token.bxfTurnMarker = { g, tick };
    tick();
    env.canvas.app?.ticker?.add(tick);
  }

  proto._refreshTurnMarker = function bxfRefreshTurnMarker(...args) {
    if (!enabled()) { drop(this); return original.apply(this, args); }
    if (this.turnMarker) {
      env.canvas.tokens?.turnMarkers?.delete(this);
      this.turnMarker.destroy();
      this.turnMarker = null;
    }
    // Foundry's own switches still count: turn markers off in combat settings, or off on this token.
    const off = env.CONFIG.Combat?.settings?.turnMarker?.enabled === false || this.document?.turnMarker?.mode === env.CONST?.TOKEN_TURN_MARKER_MODES?.DISABLED;
    const isTurn = env.game.combat?.combatant?.tokenId === this.id;
    if (isTurn && !off) show(this);
    else drop(this);
    return undefined;
  };

  // Foundry forgets a destroyed token in turnMarkers only when it has its own marker (Token#_destroy): ours are
  // dropped here, or every scene change left old tokens and their tickers behind (owner 2026-12-05: lag after teleports).
  env.Hooks?.on?.("destroyToken", (t) => { if (t?.bxfTurnMarker || env.canvas?.tokens?.turnMarkers?.has?.(t)) drop(t); });

  /** Redraw every token's marker (after the setting changes). */
  function refreshAll() {
    for (const t of env.canvas?.tokens?.placeables ?? []) t.renderFlags?.set({ refreshTurnMarker: true });
  }
  return { refreshAll, original };
}
