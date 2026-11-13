/**
 * Buxa turn marker (board 42; owner 2026-11-13: remake Foundry's spinning "your turn" marker).
 * Under the token whose turn it is: a gold ring with a slow glow; still (no glow change) with reduced motion.
 * Foundry decides when a token shows its marker in `Token#_refreshTurnMarker` (combat changes set that refresh
 * flag); Buxa wraps it: setting on → Foundry's marker is removed and Buxa's drawn instead; off → Foundry's, untouched.
 * The world's own combat settings are never changed.
 * Verified: client/canvas/placeables/token.mjs `_refreshTurnMarker` (markersEnabled && combatant.tokenId === id,
 * canvas.tokens.turnMarkers), position = token center - token position; TokenTurnMarker in tokens/turn-marker.mjs.
 *
 * deps: { env, enabled() → boolean }
 */
export const GOLD = 0xd9b25a;

/** The ring and glow for one frame. t: seconds; still: reduced motion. → { r, glowAlpha, glowWidth } */
export function markerFrame(radius, t, still) {
  const wave = still ? 0.5 : (Math.sin(t * 1.6) + 1) / 2;
  return { r: radius, glowAlpha: 0.12 + 0.14 * wave, glowWidth: radius * 0.16 + 4 * wave };
}

export function installTurnMarker({ env, enabled }) {
  const proto = env.CONFIG.Token.objectClass?.prototype;
  if (!proto?._refreshTurnMarker) return null;
  const original = proto._refreshTurnMarker;
  const still = () => env.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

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
    token.addChildAt(g, 0);
    const start = env.performance?.now?.() ?? Date.now();
    const tick = () => {
      if (g.destroyed || token.destroyed) { env.canvas.app?.ticker?.remove(tick); return; }
      const t = ((env.performance?.now?.() ?? Date.now()) - start) / 1000;
      const c = token.center;
      const f = markerFrame(Math.max(token.w, token.h) * 0.6, t, still());
      g.position.set(c.x - token.x, c.y - token.y);
      g.clear();
      g.lineStyle(f.glowWidth, GOLD, f.glowAlpha);
      g.drawCircle(0, 0, f.r + f.glowWidth / 2);
      g.lineStyle(3, GOLD, 0.95);
      g.drawCircle(0, 0, f.r);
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

  /** Redraw every token's marker (after the setting changes). */
  function refreshAll() {
    for (const t of env.canvas?.tokens?.placeables ?? []) t.renderFlags?.set({ refreshTurnMarker: true });
  }
  return { refreshAll, original };
}
