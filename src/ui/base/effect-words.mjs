import { MODULE_ID } from "../../data/module.mjs";
import { readCategories } from "../../core/categories/categories.mjs";

/** The names an effect's sentences need (describeEffect): conditions, damage types, categories, other effects. */
export function effectWords(env) {
  const L = (k) => env.game.i18n.localize(k);
  return {
    status: (id) => { const s = (env.CONFIG.statusEffects ?? []).find((x) => x.id === id); return s ? L(s.name ?? s.label ?? id) : id; },
    dtype: (id) => { const d = env.CONFIG.DND5E?.damageTypes?.[id]; return d ? L(d.label ?? id).toLowerCase() : id; },
    cat: (id) => { try { return readCategories(env.game.settings.get(MODULE_ID, "categories")).list.find((c) => c.id === id)?.name ?? id; } catch { return id; } },
    nameOf: (uuid) => { try { return env.foundry.utils.fromUuidSync(uuid)?.name ?? "?"; } catch { return "?"; } }
  };
}
