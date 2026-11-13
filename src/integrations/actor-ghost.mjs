/**
 * Actor drag ghost (M11b; directories R22, R44, decision D6; board 39). While an actor is dragged from a sidebar
 * over the map: its token footprint where Foundry will put it (the same drop position and snapping Foundry uses; Shift
 * turns snapping off, like Foundry), and the distance from your selected token (or your character's token).
 * Never creates or writes anything; only active over the board.
 * Verified: client/canvas/layers/tokens.mjs `_onDropActorData` → `CONFIG.Token.objectClass._getDropActorPosition(token,
 * point, { snap: !event.shiftKey })` (client/canvas/placeables/token.mjs); common/grid/base.mjs `measurePath`.
 *
 * deps: { env }
 */
export function createActorGhost({ env }) {
  const doc = env.document;
  let token = null;
  let pending = 0;
  let ghost = null;
  let label = null;

  function hide() {
    ghost?.remove();
    label?.remove();
    ghost = label = null;
  }
  function stop() { hide(); token = null; pending += 1; }

  /** The reference for the distance: the selected token, else this user's character on the scene. */
  function reference() {
    const t = env.canvas.tokens?.controlled?.[0];
    if (t) return t;
    const me = env.game.user.character;
    return me ? env.canvas.tokens?.placeables?.find((p) => p.actor === me && p.visible) ?? null : null;
  }

  async function start(e) {
    let data;
    try { data = JSON.parse(e.dataTransfer?.getData("text/plain") || "null"); } catch { return; }
    if (data?.type !== "Actor" || typeof data.uuid !== "string" || !env.canvas?.scene) return;
    const n = ++pending;
    try {
      const actor = await env.foundry.utils.fromUuid(data.uuid);
      if (!actor || n !== pending) return;
      // Only when this user could place it (Foundry asks for TOKEN_CREATE and ownership).
      if (!env.game.user.can?.("TOKEN_CREATE") || !(actor.isOwner || actor.inCompendium)) return;
      // A random-image token: show the actor's picture instead of drawing one of the random images (that pick
      // would make Foundry choose a different one for the real token).
      const t = await actor.getTokenDocument(actor.prototypeToken?.randomImg ? { texture: { src: actor.img } } : {}, { parent: env.canvas.scene });
      if (n === pending) token = t;
    } catch { token = null; }
  }

  function over(e) {
    const board = doc.getElementById("board");
    if (!token || !board || !(e.target === board || board.contains(e.target))) { hide(); return; }
    const c = env.canvas;
    const p = c.canvasCoordinatesFromClient({ x: e.clientX, y: e.clientY });
    if (!c.dimensions?.rect?.contains?.(p.x, p.y)) { hide(); return; }
    const pos = env.CONFIG.Token.objectClass._getDropActorPosition(token, { x: p.x, y: p.y }, { snap: !e.shiftKey });
    const size = c.dimensions.size;
    const a = c.clientCoordinatesFromCanvas({ x: pos.x, y: pos.y });
    const b = c.clientCoordinatesFromCanvas({ x: pos.x + pos.width * size, y: pos.y + pos.height * size });
    if (!ghost) {
      ghost = doc.createElement("div");
      ghost.className = "bxf bxf-actor-ghost";
      label = doc.createElement("div");
      label.className = "bxf bxf-actor-ghost__ft";
      doc.body.append(ghost, label);
    }
    ghost.style.backgroundImage = `url("${token.texture?.src ?? ""}")`;
    Object.assign(ghost.style, { left: `${a.x}px`, top: `${a.y}px`, width: `${b.x - a.x}px`, height: `${b.y - a.y}px` });
    const ref = reference();
    if (ref) {
      const center = { x: pos.x + (pos.width * size) / 2, y: pos.y + (pos.height * size) / 2 };
      const d = c.grid.measurePath([ref.center, center]).distance;
      label.textContent = `${Math.round(d * 10) / 10} ${c.grid.units || ""}`.trim();
      label.hidden = false;
      Object.assign(label.style, { left: `${(a.x + b.x) / 2}px`, top: `${b.y + 4}px` });
    } else label.hidden = true;
  }

  function start_() {
    doc.addEventListener("dragstart", (e) => { start(e); });
    doc.addEventListener("dragover", over);
    doc.addEventListener("drop", stop, true);
    doc.addEventListener("dragend", stop);
    env.Hooks.on("canvasTearDown", stop);
  }

  return { start: start_, over, hide, stop };
}
