import { arrivedIn, lightUp, portAt } from "../../services/item-ports.mjs";

/**
 * Items dragged out of a window that is not an inventory: a city's warehouse, a dead enemy (owner 2026-12-27). The window
 * says what is held when the drag starts; where it can land is the same everywhere: an open sheet, a name in a list, a
 * token, a bag on the map, another warehouse, the ground.
 * source: { max, inside (its own window, which handles its own drops), actorsOnly (never the ground, a bag or a warehouse), ask(at, then(n)), take(actor, n) → { ok, … } }
 * deps: { env, myActor(), inventory, loot (services/loot), bagWindows(), say(reason) }
 */
let held = null;
export const holdItem = (source) => { held = source; };
export const letGo = () => { held = null; lightUp(null); };

export function wireHeldItems({ env, myActor, inventory, loot, bagWindows, say }) {
  const doc = env.document;
  const board = () => doc.getElementById("board");
  const appAt = (el) => env.foundry.applications.instances.get(el.closest(".application")?.id);

  function targetAt(e) {
    const el = e.target;
    if (!held || !el?.closest || held.inside?.contains(el)) return null;
    const port = portAt(el);
    if (port) return port.actor || !held.actorsOnly ? port : null;
    const bag = el.closest(".bxf-bag-win.is-ground");
    if (bag) return held.actorsOnly ? null : { el: bag, bag: true };
    const sheet = el.closest(".bxf-player-sheet");
    if (sheet) { const app = appAt(sheet), actor = app?.actor ?? app?.document; return actor?.documentName === "Actor" ? { el: sheet, actor, grid: el.closest("[data-bxf-grid]:not([data-bag])") } : null; }
    if (el !== board() && !board()?.contains(el)) return null;
    const point = env.canvas?.ready ? env.canvas.canvasCoordinatesFromClient({ x: e.clientX, y: e.clientY }) : null;
    if (!point) return null;
    const token = [...env.canvas.tokens.placeables].reverse().find((t) => t.actor?.isOwner && t.visible && t.bounds?.contains(point.x, point.y));
    if (!token && held.actorsOnly) return null;
    return token ? { actor: token.actor } : { ground: point, scene: env.canvas.scene.id, level: env.canvas.level?.id };
  }

  /** The cell under the pointer, as the inventory writes places. */
  function cellOf(grid, x, y) {
    if (!grid) return null;
    const r = grid.getBoundingClientRect(), c = Number(grid.dataset.cell) || 48;
    const cx = Math.floor((x - r.left) / c), cy = Math.floor((y - r.top) / c);
    return grid.dataset.mode === "simple" ? { slot: cy * Math.max(1, Math.round(grid.clientWidth / c)) + cx } : { x: cx, y: cy, rot: 0 };
  }

  async function land(source, to, at, n) {
    const actor = to.actor ?? myActor();
    if (!actor) return say("no-character");
    if (!actor.isOwner) return say("not-allowed");
    const { res, id } = await arrivedIn(actor, () => source.take(actor, n));
    if (!res?.ok || !id) return undefined;
    if (to.grid) return void await inventory.move(actor, id, cellOf(to.grid, at.x, at.y));
    if (to.put) return void await to.put(actor.items.get(id), at);
    if (to.bag) return void await bagWindows()?.dropFromSheet({ actor }, { id, target: at.el, clientX: at.x, clientY: at.y });
    if (!to.ground) return undefined;
    const out = await loot.drop({ sceneId: to.scene, actorUuid: actor.uuid, itemId: id, quantity: n, point: to.ground, level: to.level });
    return out.ok ? undefined : say(out.reason);
  }

  doc.addEventListener("dragover", (e) => {
    if (!held) return;
    const to = targetAt(e);
    lightUp(to?.el ?? null);
    if (!to) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  doc.addEventListener("drop", (e) => {
    const source = held, to = targetAt(e);
    letGo();
    if (!source || !to) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const at = { x: e.clientX, y: e.clientY, el: e.target };
    const go = (n) => land(source, to, at, n).catch((error) => console.error("Buxa | item dropped", error));
    if (source.max > 1 && source.ask) source.ask({ left: at.x, top: at.y, right: at.x, bottom: at.y, width: 0, height: 0 }, go); else go(source.max);
  }, true);
  env.addEventListener("dragend", letGo, true);
}
