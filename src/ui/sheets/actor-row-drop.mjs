/**
 * Owner 2026-12-14: an item, skill or effect dropped on an actor's row (the Actors sidebar, a folder panel or a folder
 * window) lands on that actor as if dropped on its sheet: NPCs get usable things as actions, characters learn skills,
 * effects become conditions, everything else goes to the inventory. The sheet does not have to be open.
 * Owner 2026-12-26: the same on its token on the map, several picked items at once, and the actor lights up while
 * something is held over it.
 */
import { addCanvasDropGuard } from "../../services/canvas-drops.mjs";
import { addItemPort } from "../../services/item-ports.mjs";
import { notices } from "../base/notices.mjs";

const ROWS = "#actors, .bxf-dir-panels, .bxf-dir-view";

export function wireActorRowDrops({ env, invTab = null, actionsTab = null, skillsPanel = null, fxStrip = null, played = () => null }) {
  const doc = env.document;
  /** A name in a list, or a player's row on the screen. A city there is no character: its own window takes things. */
  const idOf = (row) => row?.dataset.entryId ?? row?.dataset.actor;
  const rowAt = (target) => {
    const row = target?.closest?.("[data-entry-id], .bxf-ps__row[data-actor]");
    const actor = row && (row.matches(".bxf-ps__row") || row.closest(ROWS)) ? env.game.actors?.get(idOf(row)) : null;
    return actor && actor.type !== "group" ? row : null;
  };
  const actorAt = (target) => { const row = rowAt(target); return row ? env.game.actors.get(idOf(row)) : null; };
  // The same places for things dragged out of an inventory, a bag, a warehouse or off the map.
  addItemPort((el) => {
    const face = el.closest("[data-pp-face]"), who = face && env.foundry.utils.fromUuidSync?.(face.dataset.ppFace);
    if (who?.items && who.type !== "group") return { el: face, actor: who };
    const row = rowAt(el);
    return row ? { el: row, actor: actorAt(el) } : null;
  });
  /** The parts of the sheet the drop code reads, for a sheet that is not drawn. */
  const pseudo = (actor) => ({ actor, element: doc.createElement("div") });

  async function toActor(actor, item) {
    if (!actor || !item || item.parent === actor) return;
    const sheet = pseudo(actor);
    // An NPC's usable things (skills, mob skills, anything with rolls) become its actions.
    if (actor.type === "npc" && actionsTab?.shows(actor) && played(item)) return void await actionsTab.drop(actor, item);
    if (skillsPanel && await skillsPanel.dropNative(sheet, item)) return;
    if (!invTab && fxStrip?.isEffect(item)) return void await fxStrip.drop(sheet, item);
    if (invTab) await invTab.dropNative(sheet, { target: null }, item);
  }
  /** What the actor holds, to know whether a drop really arrived. */
  const holds = (a) => (a.items?.contents ?? []).reduce((n, i) => n + (i.system?.quantity ?? 1), a.effects?.size ?? 0);

  /** The item, or every picked one when it is among them, one after the other. → how many arrived */
  async function give(actor, uuid) {
    const item = await env.foundry.utils.fromUuid(uuid);
    if (item?.documentName !== "Item") return { n: 0 };
    const list = !item.parent && !item.pack ? env.ui?.items?.groupOf?.(item) ?? [item] : [item];
    let n = 0;
    for (const one of list) {
      const before = holds(actor);
      await toActor(actor, one);
      if (holds(actor) !== before) n++;
    }
    return { n, item };
  }

  let itemDrag = false;
  let lit = null;
  const light = (row) => { if (lit === row) return; lit?.classList.remove("is-drop"); lit = row; row?.classList.add("is-drop"); };
  const isItem = (e) => { try { return JSON.parse(e.dataTransfer?.getData("text/plain") || "null")?.type === "Item"; } catch { return false; } };
  // What is dragged can only be read when the drag starts and when it ends. Bubbling: after the list wrote it.
  env.addEventListener("dragstart", (e) => { itemDrag = isItem(e); });
  env.addEventListener("dragend", () => { itemDrag = false; light(null); }, true);
  doc.addEventListener("dragover", (e) => {
    const row = itemDrag ? rowAt(e.target) : null;
    light(row);
    if (row || ([...(e.dataTransfer?.types ?? [])].includes("text/plain") && actorAt(e.target))) e.preventDefault();
  }, true);
  doc.addEventListener("drop", async (e) => {
    const row = rowAt(e.target);
    light(null);
    if (!row) return;
    let data;
    try { data = JSON.parse(e.dataTransfer?.getData("text/plain") || "null"); } catch { data = null; }
    if (data?.type !== "Item" || typeof data.uuid !== "string") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const id = idOf(row);
    const { n } = await give(env.game.actors.get(id), data.uuid);
    // The list may have been redrawn meanwhile: every place that shows this actor says it arrived.
    if (n) for (const el of doc.querySelectorAll(`[data-entry-id="${id}"], .bxf-ps__row[data-actor="${id}"]`)) if (el.closest(`${ROWS}, .bxf-ps`)) { el.classList.add("is-got"); env.setTimeout(() => el.classList.remove("is-got"), 700); }
  }, true);

  // On a token of someone you own: it gets the item, instead of the item lying on the ground under it.
  addCanvasDropGuard((data) => {
    if (data?.type !== "Item" || typeof data.uuid !== "string" || data.uuid.startsWith("Actor.") || data.uuid.startsWith("Scene.")) return false;
    const token = [...(env.canvas?.tokens?.placeables ?? [])].reverse().find((t) => t.actor?.isOwner && t.bounds?.contains(data.x, data.y));
    if (!token) return false;
    give(token.actor, data.uuid).then(({ n, item }) => {
      if (n) notices.info(env.game.i18n.format(n > 1 ? "BUXA.Dir.GaveMany" : "BUXA.Dir.Gave", { name: token.name, item: item.name, n }));
    }).catch((error) => console.error("Buxa | drop on a token", error));
    return true;
  });
  return { toActor, give };
}
