/**
 * Owner 2026-12-14: an item, skill or effect dropped on an actor's row (the Actors sidebar, a folder panel or a folder
 * window) lands on that actor as if dropped on its sheet: NPCs get usable things as actions, characters learn skills,
 * effects become conditions, everything else goes to the inventory. The sheet does not have to be open.
 */
const ROWS = "#actors, .bxf-dir-panels, .bxf-folder-window";

export function wireActorRowDrops({ env, invTab = null, actionsTab = null, skillsPanel = null, fxStrip = null, played = () => null }) {
  const doc = env.document;
  const actorAt = (target) => {
    const row = target?.closest?.("[data-entry-id]");
    if (!row?.closest(ROWS)) return null;
    return env.game.actors?.get(row.dataset.entryId) ?? null;
  };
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

  const isItemDrag = (e) => [...(e.dataTransfer?.types ?? [])].includes("text/plain");
  doc.addEventListener("dragover", (e) => {
    if (!isItemDrag(e) || !actorAt(e.target)) return;
    e.preventDefault();
  }, true);
  doc.addEventListener("drop", async (e) => {
    const actor = actorAt(e.target);
    if (!actor) return;
    let data;
    try { data = JSON.parse(e.dataTransfer?.getData("text/plain") || "null"); } catch { data = null; }
    if (data?.type !== "Item" || typeof data.uuid !== "string") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const item = await env.foundry.utils.fromUuid(data.uuid);
    if (item?.documentName === "Item") await toActor(actor, item);
  }, true);
  return { toActor };
}
