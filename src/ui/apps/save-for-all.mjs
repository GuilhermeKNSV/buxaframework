import { MODULE_ID } from "../../data/module.mjs";
import { registerSettingsRun } from "./settings-runs.mjs";
import { isCopyOf, updateCopyData, rewriteData, countIn, hasOwnChanges, refreshedInstance } from "../../core/items/save-for-all.mjs";
import { esc } from "../../core/html.mjs";

const effectsOn = (actor) => [...(actor.effects?.contents ?? actor.effects ?? [])];

/**
 * Save for all (owner 2026-11-27, board 83 part 3), GM only. Finds every copy of a world item — inventories (world
 * actors and tokens that are not linked), loot on the map (and bags in it), corpse loot — and writes the new rules,
 * name and picture to each through the write gateway. Each copy keeps its quantity, charges used, place and discovery.
 */

/** Actors whose items count: world actors and every unlinked token's own actor. */
function actorsOf(env) {
  const out = [...(env.game.actors?.contents ?? [])];
  for (const scene of env.game.scenes?.contents ?? []) {
    for (const t of scene.tokens?.contents ?? []) if (!t.actorLink && t.actor) out.push(t.actor);
  }
  return out;
}

/** Where the copies are, for the dialog. → { total, own, world, actors: [names], inventories, map, scenes: [names], corpses } */
export function findCopies(env, uuid, oldRules) {
  const r = { total: 0, own: 0, world: 0, inventories: 0, actors: [], map: 0, scenes: [], corpses: 0, effects: 0 };
  const add = (c) => { r.total += c.n; r.own += c.own; return c.n; };
  for (const actor of actorsOf(env)) {
    let n = 0;
    for (const item of actor.items?.contents ?? []) n += add(countIn(item._source, uuid, oldRules));
    if (n) { r.inventories += n; r.actors.push(actor.name); }
    // An effect item: the effects running on characters (owner 2026-12-13).
    for (const ae of effectsOn(actor)) if (ae._source?.flags?.[MODULE_ID]?.effect?.template === uuid) { r.effects += 1; r.total += 1; }
  }
  for (const scene of env.game.scenes?.contents ?? []) {
    let n = 0;
    for (const rec of Object.values(scene._source?.flags?.[MODULE_ID]?.loot?.items ?? {})) n += add(countIn(rec?.data, uuid, oldRules));
    if (n) { r.map += n; r.scenes.push(scene.name); }
    for (const t of scene.tokens?.contents ?? []) {
      for (const e of Object.values(t._source?.flags?.[MODULE_ID]?.kill?.corpse ?? {})) if (!e?.takenBy) r.corpses += add(countIn(e?.item, uuid, oldRules));
    }
  }
  return r;
}

/**
 * Write everything. template: the world item · next: { rules, name, img } · oldRules: its rules before the save.
 * → { ok, changed, failed }
 */
// mine: the uuid of the copy open in the Configure window. It always takes what was saved, own changes or not
// (owner 2026-12-13: Save for all from a copy "reset my whole coloring and formatting" because that copy kept its own
// older description).
export async function saveForAll({ env, gateway, template, next, oldRules, force, mine = null }) {
  const uuid = template.uuid;
  let changed = 0;
  let failed = 0;
  const note = (ok, n = 1) => { if (ok) changed += n; else failed += n; };

  // Inventories: each copy is a real item.
  for (const actor of actorsOf(env)) {
    for (const item of actor.items?.contents ?? []) {
      if (!isCopyOf(item._source, uuid)) continue;
      const d = updateCopyData(item._source, next, oldRules, force || (Boolean(mine) && item.uuid === mine));
      if (!d) continue;
      const res = await gateway.updateFlag(item, "item", () => d.flags[MODULE_ID].item, { context: { action: "item-save-for-all" } });
      const doc = {};
      if (d.name !== item.name) doc.name = d.name;
      if (d.img !== item.img) doc.img = d.img;
      const masked = d.flags[MODULE_ID].masked;
      if (masked !== item._source.flags[MODULE_ID].masked) doc.flags = { [MODULE_ID]: { masked } };
      const res2 = Object.keys(doc).length ? await gateway.update(item, doc, { context: { action: "item-save-for-all" } }) : { ok: true };
      note(res.ok && res2?.ok !== false);
    }
    // Effects running on this character, made from this effect item: their snapshot follows it.
    for (const ae of effectsOn(actor)) {
      const flag = refreshedInstance(ae._source?.flags?.[MODULE_ID]?.effect, uuid, next);
      if (!flag) continue;
      const res = await gateway.updateFlag(ae, "effect", (cur) => refreshedInstance(cur, uuid, next) ?? cur, { context: { action: "item-save-for-all" } });
      const doc = {};
      if (flag.name !== ae.name) doc.name = flag.name;
      if (flag.img !== ae.img) doc.img = flag.img;
      const res2 = Object.keys(doc).length ? await gateway.update(ae, doc, { context: { action: "item-save-for-all" } }) : { ok: true };
      note(res.ok && res2?.ok !== false);
    }
  }
  // Loot on the map (and bags in it): one write per scene, its revision bumped so a pickup in flight re-reads it.
  for (const scene of env.game.scenes?.contents ?? []) {
    // Rewritten inside the write, from the flag as it is then (a pickup or drop meanwhile is never undone).
    const lootNow = (cur) => {
      let n = 0;
      const items = {};
      for (const [id, rec] of Object.entries(cur?.items ?? {})) {
        const r = rewriteData(rec?.data, uuid, next, oldRules, force);
        items[id] = r.count ? { ...rec, data: r.data, name: String(r.data?.name ?? rec.name), img: String(r.data?.img ?? rec.img) } : rec;
        n += r.count;
      }
      return { n, value: n ? { ...cur, rev: (cur?.rev ?? 0) + 1, items } : cur };
    };
    const loot = scene._source?.flags?.[MODULE_ID]?.loot;
    const lootCount = loot?.items ? lootNow(loot).n : 0;
    if (lootCount) {
      const res = await gateway.updateFlag(scene, "loot", (cur) => lootNow(cur).value, { context: { action: "item-save-for-all" } });
      note(res.ok, lootCount);
    }
    // Corpse loot not taken yet.
    const corpseNow = (cur) => {
      let n = 0;
      const corpse = {};
      for (const [k, e] of Object.entries(cur?.corpse ?? {})) {
        const r = e?.takenBy ? { count: 0 } : rewriteData(e?.item, uuid, next, oldRules, force);
        corpse[k] = r.count ? { ...e, item: r.data } : e;
        n += r.count;
      }
      return { n, value: n ? { ...cur, corpse } : cur };
    };
    for (const t of scene.tokens?.contents ?? []) {
      const kill = t._source?.flags?.[MODULE_ID]?.kill;
      const n = kill?.corpse ? corpseNow(kill).n : 0;
      if (!n) continue;
      const res = await gateway.updateFlag(t, "kill", (cur) => corpseNow(cur).value, { context: { action: "item-save-for-all" } });
      note(res.ok, n);
    }
  }
  return { ok: failed === 0, changed, failed };
}

/** The "Save for all copies?" dialog: where they are, what each keeps, the own-changes switch. → { force } | false */
export function askSaveForAll(env, { name, where }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const tile = (n, label, sub) => (n ? `<div><b>${n}</b> ${label}${sub ? `<span>${esc(sub)}</span>` : ""}</div>` : "");
  const list = (names) => (names.length > 3 ? `${names.slice(0, 3).join(", ")} +${names.length - 3}` : names.join(", "));
  const content = `<div class="bxf-sfa"><p>${F("BUXA.SaveAll.Intro", { name: `<b>${esc(name)}</b>` })}</p>
    <div class="bxf-sfa__where">${tile(1, L("BUXA.SaveAll.World"))}${tile(where.inventories, L("BUXA.SaveAll.Inventories"), list(where.actors))}${tile(where.map, L("BUXA.SaveAll.Map"), list(where.scenes))}${tile(where.corpses, L("BUXA.SaveAll.Corpses"))}${tile(where.effects, L("BUXA.SaveAll.Effects"))}</div>
    <p class="bxf-sfa__keep"><b>${L("BUXA.SaveAll.KeepTitle")}</b> ${L("BUXA.SaveAll.Keep")}</p>
    ${where.own ? `<label class="bxf-sfa__own"><input type="checkbox" name="force" checked> ${F("BUXA.SaveAll.Own", { n: where.own })}</label>` : ""}</div>`;
  return env.foundry.applications.api.DialogV2.confirm({
    window: { title: L("BUXA.SaveAll.Title") }, classes: ["bxf", "bxf-dialog"], content,
    yes: { label: F("BUXA.SaveAll.Go", { n: where.total + 1 }), icon: "", callback: (_e, b) => ({ force: b.form?.elements?.force?.checked === true }) },
    no: { label: L("BUXA.Common.Cancel"), icon: "" }
  });
}

export { hasOwnChanges };

/**
 * Owner 2026-12-13: Buxa settings → Items → "Reload all items": every world item with Buxa rules is saved for all,
 * own changes overwritten, so copies that missed an earlier save (an older Save for all, a skill from a tree) catch up.
 * Each copy still keeps its quantity, charges used, place, discovery and skill progress.
 */
export function installReloadAll({ env, gateway }) {
  registerSettingsRun("reloadAllItems", async () => {
    let items = 0, changed = 0, failed = 0;
    for (const item of env.game.items?.contents ?? []) {
      const rules = item._source?.flags?.[MODULE_ID]?.item;
      if (!rules || typeof rules !== "object") continue;
      items += 1;
      const r = await saveForAll({ env, gateway, template: item, next: { rules, name: item.name, img: item.img }, oldRules: rules, force: true });
      changed += r.changed;
      failed += r.failed;
    }
    return { text: env.game.i18n.format("BUXA.Set.Action.reloadAllItems.Done", { items, changed, failed }) };
  });
}
