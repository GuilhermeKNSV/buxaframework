import { MODULE_ID } from "../data/module.mjs";
import { renameRarity } from "../core/rarity.mjs";
import { retireTargets } from "../core/gives/retired.mjs";

/**
 * Owner 2026-12-05: "ditch armor class, keep only damage reduction, migrate anything that is armor class to DR".
 * Once the world is ready, the active GM rewrites every Buxa flag that still gives armor class so it gives damage
 * reduction: world items, characters and their items and effects, unlinked tokens on scenes, and skill trees
 * (journals). Runs on every start; when nothing says AC it writes nothing. Data read before that (or a compendium item
 * dropped later) already counts as damage reduction (core/gives/retired.mjs). The rarities stored as "solid-<id>" for one
 * day (2026-12-23) get their plain names here too. deps: { env, gateway }
 */
export function installRetireAc({ env, gateway }) {
  env.Hooks.once("ready", async () => {
    const g = env.game;
    if (!g.user?.isGM || (g.users?.activeGM && !g.users.activeGM.isSelf)) return;
    const docs = retireAcDocs(g);
    let n = 0;
    let docsDone = 0;
    for (const doc of docs) {
      const flags = doc._source?.flags?.[MODULE_ID];
      if (!flags || typeof flags !== "object") continue;
      let touched = false;
      for (const [key, value] of Object.entries(flags)) {
        if (!value || typeof value !== "object" || Array.isArray(value)) continue;
        const renamed = renameRarity(value);
        const { value: next, changed: gives } = retireTargets(renamed);
        const changed = gives + (renamed === value ? 0 : 1);
        if (!changed) continue;
        const res = await gateway.updateFlag(doc, key, () => next, { context: { action: "retire-armor-class" } });
        if (res?.ok !== false) { n += changed; touched = true; }
      }
      if (touched) docsDone += 1;
    }
    if (n) console.info(`${MODULE_ID} | old data renamed (armor class → damage reduction, solid rarities): ${n} in ${docsDone} documents`);
  });
}

/** Every document whose Buxa flags may hold a give (world items, actors, their items and effects, unlinked tokens, journals). */
export function retireAcDocs(g) {
  const out = [];
  const actor = (a) => { if (!a) return; out.push(a, ...(a.items ?? []), ...(a.effects ?? [])); };
  for (const i of g.items ?? []) out.push(i);
  for (const a of g.actors ?? []) actor(a);
  for (const s of g.scenes ?? []) for (const t of s.tokens ?? []) if (!t.actorLink) actor(t.actor);
  for (const j of g.journal ?? []) out.push(j);
  return out;
}
