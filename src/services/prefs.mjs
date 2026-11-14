import { PREFS, prefDef, effectivePref, readMine, setMine, resetMine, parsePref } from "../core/prefs/prefs.mjs";

/**
 * Player settings (board 46): the value each player uses (their own, else the world default, else built-in), and
 * changing / resetting their own. Every change emits "prefs.changed" { id | null } on the event bus.
 * deps: { get(key) → stored setting, set(key, value) → Promise, events? }
 */
export function createPrefs({ get, set, events = null }) {
  const mine = () => readMine(get("myPrefs"));
  const value = (id) => effectivePref(id, mine(), get(prefDef(id)?.world));
  const changed = (id) => id in mine().values;

  async function write(next, id) {
    await set("myPrefs", next);
    events?.emit?.("prefs.changed", { id });
    return { ok: true };
  }

  return {
    value, changed,
    worldDefault: (id) => effectivePref(id, null, get(prefDef(id)?.world)),
    /** raw: a form value. → { ok } */
    async change(id, raw) {
      const v = parsePref(id, raw);
      if (!v.ok) return { ok: false };
      const r = setMine(mine(), id, v.value);
      return r.ok ? write(r.mine, id) : r;
    },
    reset: (id) => write(resetMine(mine(), id), id),
    resetAll: () => write(resetMine(mine(), null), null),
    anyChanged: () => Object.keys(mine().values).length > 0,
    list: () => PREFS
  };
}
