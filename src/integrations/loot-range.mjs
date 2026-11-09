/**
 * Drop range ring (scene-items R52): while a player drags an item from their sheet over the map, a ring around their
 * token shows how far they may drop it (green inside, red outside), same measure as the GM-side check.
 * deps: { env, getRules, PIXI }
 */
export function createDropRange({ env, getRules, PIXI }) {
  let rangeRing = null;

  /**
   * While a player drags an item from their sheet over the map: a ring around their token with the drop range
   * (world setting), green when the pointer is inside it, red outside. Drawn on the canvas, so it follows zoom.
   * Nothing for the GM (never limited), when the range is off, when the outline is off, or with no token here.
   */
  function showDropRange(actor, { clientX, clientY }) {
    const r = getRules();
    const c = env.canvas;
    if (env.game.user.isGM || !r.dropRange?.enabled || r.dropRange.outline === false || !c?.ready || !actor) return hideDropRange();
    const token = c.tokens.controlled.find((t) => t.actor === actor) ?? c.tokens.placeables.find((t) => t.actor === actor || t.actor?.id === actor.id);
    if (!token) return hideDropRange();
    const radius = (r.dropRange.distance / (c.scene.grid.distance || 1)) * c.scene.grid.size;
    const p = c.canvasCoordinatesFromClient({ x: clientX, y: clientY });
    const inside = Math.hypot(p.x - token.center.x, p.y - token.center.y) <= radius;
    if (!rangeRing || rangeRing.destroyed) {
      rangeRing = new (PIXI().Graphics)();
      rangeRing.eventMode = "none";
      c.interface.addChild(rangeRing);
    }
    const color = inside ? 0x55c86a : 0xe25c5c;
    if (rangeRing.bxfKey !== `${token.id}:${radius}:${inside}`) {
      rangeRing.bxfKey = `${token.id}:${radius}:${inside}`;
      rangeRing.clear().beginFill(color, 0.07).lineStyle(4, color, 0.85).drawCircle(0, 0, radius).endFill();
    }
    rangeRing.position.set(token.center.x, token.center.y);
    return undefined;
  }

  function hideDropRange() {
    rangeRing?.destroy();
    rangeRing = null;
  }

  return { showDropRange, hideDropRange };
}
