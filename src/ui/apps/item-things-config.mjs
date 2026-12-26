import { isSkillKind } from "../../core/skills/skills.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { pickedBuxaItem, buxaRulesOf } from "../base/buxa-items.mjs";

/**
 * Configure → Function → Gives → Things (board 65): another item, a skill or an effect this item gives while worn
 * (or simply carried). Each row is a drop zone for a Buxa item of its kind (plain dnd5e items are refused).
 */
const kindOf = (rules) => (!rules ? null : rules.kind === "effect" ? "effect" : isSkillKind(rules.kind) ? "skill" : "item");
export const THING_ICON = { item: "fa-solid fa-gem", skill: "fa-solid fa-wand-sparkles", effect: "fa-solid fa-bolt", resource: "fa-solid fa-droplet" };

/** info(uuid) → { name, img, rarity } | null (sync) · resources: [{ id, label, color }] (the world's). → rows */
export function buildThingsView({ draft, info, localize: L, resources = [] }) {
  return (draft.things ?? []).map((t, i) => {
    if (t.kind === "resource") {
      // Owner 2026-11-23: "Enables resource": the character has it while this is worn (or always).
      const r = resources.find((x) => x.id === t.resource);
      return {
        i, id: t.id, kind: t.kind, isResource: true, icon: THING_ICON.resource, kindLabel: L("BUXA.Gives.Thing.resource"), color: r?.color ?? "",
        empty: !t.resource, gone: Boolean(t.resource) && !r,
        options: [{ value: "", label: L("BUXA.Gives.ThingDrop.resource"), selected: !t.resource }, ...resources.filter((x) => x.id !== "hp").map((x) => ({ value: x.id, label: x.label, selected: x.id === t.resource }))],
        activation: ["equipped", "passive"].map((v) => ({ value: v, label: L(`BUXA.Config.ShortActivation.${v}`), on: t.activation === v }))
      };
    }
    const d = t.uuid ? info(t.uuid) : null;
    return {
      i, id: t.id, kind: t.kind, icon: THING_ICON[t.kind], kindLabel: L(`BUXA.Gives.Thing.${t.kind}`),
      canReady: t.kind === "skill", ready: t.ready === true, name: d?.name ?? "", img: d?.img ?? "", color: d ? rarityColorVar(d.rarity ?? "common") : "",
      empty: !t.uuid, gone: Boolean(t.uuid) && !d, hint: L(`BUXA.Gives.ThingDrop.${t.kind}`),
      activation: ["equipped", "passive"].map((v) => ({ value: v, label: L(`BUXA.Config.ShortActivation.${v}`), on: t.activation === v }))
    };
  });
}

/** A new row of this kind (empty until something is dropped on it). */
export const newThing = (id, kind) => (kind === "resource" ? { id, kind, resource: "", activation: "equipped" } : { id, kind, uuid: "", activation: "equipped" });

export function wireThingsConfig(root, { scope, env, get, set, warn }) {
  const zone = (e) => e.target.closest?.("[data-thing-drop]");
  const dropOf = (e) => { try { return JSON.parse(e.dataTransfer?.getData("text/plain") || "null"); } catch { return null; } };
  const patch = (i, fn) => { const d = get(); set({ ...d, things: (d.things ?? []).map((t, j) => (j === i ? fn(t) : t)) }); };
  scope.listen(root, "dragover", (e) => { if (zone(e)) { e.preventDefault(); zone(e).classList.add("is-over"); } });
  scope.listen(root, "dragleave", (e) => { const z = zone(e); if (z && !z.contains(e.relatedTarget)) z.classList.remove("is-over"); });
  scope.listen(root, "drop", async (e) => {
    const z = zone(e);
    if (!z) return;
    e.preventDefault();
    e.stopPropagation();
    z.classList.remove("is-over");
    const i = Number(z.dataset.thingDrop);
    const want = get().things?.[i]?.kind;
    const doc = await pickedBuxaItem(env, dropOf(e));
    if (!doc) return;
    if (kindOf(buxaRulesOf(doc)) !== want) return warn(`BUXA.Gives.ThingWrong.${want}`);
    patch(i, (t) => ({ ...t, uuid: doc.uuid }));
  });
  scope.listen(root, "change", (e) => {
    const sel = e.target.closest?.("[data-thing-resource]");
    if (sel) patch(Number(sel.dataset.thingResource), (t) => ({ ...t, resource: sel.value }));
  });
  scope.listen(root, "click", (e) => {
    const b = e.target.closest?.("[data-thing]");
    if (!b) return;
    const i = Number(b.dataset.i);
    if (b.dataset.thing === "remove") { const d = get(); set({ ...d, things: (d.things ?? []).filter((_, j) => j !== i) }); }
    if (b.dataset.thing === "ready") patch(i, ({ ready, ...t }) => (ready ? t : { ...t, ready: true }));
    if (b.dataset.thing === "activation") patch(i, (t) => ({ ...t, activation: b.dataset.value }));
  });
}
