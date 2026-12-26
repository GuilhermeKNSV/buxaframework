import { cameraGoes, panTime, wentForward } from "../core/combat/turn-camera.mjs";
import { flightTime } from "../core/effects/hit-flight.mjs";
import { READ_MS, PAN_MS } from "../core/effects/turn-cue.mjs";

/**
 * The turn camera (owner 2026-12-24): glides to whoever's turn it is, on each client for itself. It waits for the
 * flash and the number of effects that end with the turn before, keeps the zoom, never changes scene, stays put while
 * something is being dragged, and lets go as soon as the user clicks or zooms.
 * "In view" asks what the player's own character sees, not whichever token is selected.
 * Verified V14: canvas/board.mjs animatePan (name "canvas.animatePan"), canvas/groups/visibility.mjs testVisibility,
 * canvas/placeables/token.mjs isVisible / initializeVisionSource.
 * deps: { env, modes() → { gm, players }, due(actor, phase, own) → [effect id], flashUntil() → ms, logger }
 */
export function createTurnCamera({ env, modes, due, flashUntil = () => 0, logger }) {
  let timer = 0;
  const on = () => { const m = modes(); return m.gm === "yes" || m.players === "yes" || m.players === "view"; };
  const still = () => env.document.documentElement.classList.contains("bxf-reduced-motion") || env.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;

  /** The sight of one token, worked out on the spot when Foundry is not using it now (another token is selected). */
  function sightOf(token) {
    if (token.vision?.active) return { source: token.vision, done() {} };
    if (!token.hasSight) return null;
    const source = new env.CONFIG.Canvas.visionSourceClass({ sourceId: `bxf-camera.${token.id}`, object: token });
    source.initialize(token._getVisionSourceData());
    return { source, done: () => source.destroy() };
  }

  function seenBy(viewer, token) {
    const { canvas } = env;
    const config = canvas.visibility._createVisibilityTestConfig(token.document.getVisibilityTestPoints(), { tolerance: 0, object: token });
    for (const light of canvas.effects.lightSources) if (light.data.vision && light.active && light.testVisibility(config) === true) return true;
    const sight = sightOf(viewer);
    if (!sight) return false;
    try {
      if (sight.source.isBlinded) return false;
      return Object.entries(viewer.document.detectionModes).some(([id, mode]) => env.CONFIG.Canvas.detectionModes[id]?.testVisibility(sight.source, mode, config) === true);
    } finally { sight.done(); }
  }

  function inView(token) {
    const { canvas, game } = env;
    // No character linked to this player: what is on their screen.
    if (!game.user.character) return token.visible;
    const mine = game.user.character.getActiveTokens().filter((t) => t.document.level === undefined || t.document.level === canvas.level?.id);
    if (!mine.length) return false;
    return mine.includes(token) || !canvas.visibility.tokenVision || mine.some((t) => seenBy(t, token));
  }

  const busy = () => env.canvas.mouseInteractionManager?.isDragging === true || (env.canvas.activeLayer?.preview?.children?.length ?? 0) > 0;

  function go(combat, combatantId) {
    const c = combat.combatants.get(combatantId);
    const { canvas, game } = env;
    const token = canvas?.ready && c?.sceneId === canvas.scene?.id ? canvas.tokens.get(c.tokenId) : null;
    // A newer turn, or a creature whose turn is passed on at once: nothing to go to.
    if (!token || combat.combatant?.id !== combatantId || c.isDefeated || busy()) return;
    const m = modes();
    const secret = (token.document.hidden || c.hidden) && !token.isOwner;
    if (!cameraGoes({ isGM: game.user.isGM, gm: m.gm, players: m.players, secret, inView: () => inView(token) })) return;
    const { x, y } = token.center;
    const from = canvas.stage.pivot;
    const duration = panTime(Math.hypot(x - from.x, y - from.y) * canvas.stage.scale.x, PAN_MS);
    if (!duration) return;
    if (still()) { canvas.pan({ x, y }); return; }
    const stop = () => env.foundry.canvas.animation.CanvasAnimation.terminateAnimation("canvas.animatePan");
    const over = () => { for (const ev of ["pointerdown", "wheel"]) env.document.removeEventListener(ev, stop, true); };
    for (const ev of ["pointerdown", "wheel"]) env.document.addEventListener(ev, stop, { capture: true, passive: true });
    Promise.resolve(canvas.animatePan({ x, y, duration })).finally(over);
  }

  function onTurn(combat, previous, current) {
    env.clearTimeout(timer);
    if (!on() || !combat?.started || !current?.combatantId) return;
    const was = wentForward(previous, current) ? combat.combatants.get(previous?.combatantId)?.actor : null;
    // A flash about to come, or one just over (a unit that died of it passes its turn at once): read it first.
    const left = () => Math.max(0, flashUntil() + READ_MS - Date.now());
    const ending = was ? due(was, "end", true).length : 0;
    const leave = () => { try { go(combat, current.combatantId); } catch (error) { logger.warn("turn camera failed", error); } };
    // Several numbers may take longer than expected: once more until the last one was read.
    timer = env.setTimeout(() => { const more = ending ? left() : 0; if (more) timer = env.setTimeout(leave, more); else leave(); }, ending ? flightTime(ending) + READ_MS : left());
  }
  env.Hooks.on("combatTurnChange", (combat, p, c) => onTurn(combat, { ...p }, { ...c }));

  return { on };
}
