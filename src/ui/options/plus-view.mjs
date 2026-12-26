import { settingsFor } from "../../core/options/schema.mjs";
import { blockDefaults, shownFields } from "../../core/options/plus.mjs";

/**
 * Special rules, as rows for templates/config/plus.hbs: a switch with a name, and the controls when it is on.
 * Used by Configure (items, skills, DNA) and by the effect editor (prefix "effect."). Pure.
 * o: { prefix, L, lists: { item, skill, usable, effect, dna, form, res, cat: [{ value, label }] }, errors, give(target) }
 */
export function plusView(holder, kind, { prefix = "", L, lists = {}, errors = {}, give = (t) => t?.key ?? "?" }) {
  // The setting's own word when it has one ("upgrade_max"), else the shared one ("max").
  const word = (kindOf, id, key, last = null) => { const tries = [`${id}_${key}`, key, last].filter(Boolean).map((k) => `BUXA.Plus.${kindOf}.${k}`); return L(tries.find((k) => L(k) !== k) ?? tries[0]); };
  const field = (id, key, f, v, path, scope = id) => {
    const out = { path, label: f.t === "list" ? "" : word("F", scope, key), unit: f.unit ? L(`BUXA.Plus.Unit.${f.unit}`) : "", bad: Object.keys(errors).some((k) => k === path || k.startsWith(`${path}.`)), [f.t]: true, value: v };
    if (f.t === "pick") {
      out.options = f.of.map((value) => ({ value, label: word("O", `${scope}_${key}`, value), selected: value === v }));
      if (f.of.length > 4) { delete out.pick; out.select = true; }
    } else if (["ref", "res", "cat"].includes(f.t)) {
      const all = lists[f.t === "ref" ? f.of : f.t] ?? [];
      const none = f.opt ? word("None", scope, key, "any") : L("BUXA.Plus.Choose");
      out.select = true;
      out.options = [{ value: "", label: none, selected: !v }, ...all.map((x) => ({ ...x, selected: x.value === v })), ...(v && !all.some((x) => x.value === v) ? [{ value: v, label: L("BUXA.Plus.Gone"), selected: true }] : [])];
    } else if (f.t === "bonuses") {
      out.rows = (v ?? []).map((b, i) => ({ i, path: `${path}.${i}`, name: give(b.target), value: b.value, flat: b.mode !== "percent", percent: b.mode === "percent" }));
    } else if (f.t === "list") {
      out.rows = (v ?? []).map((row, i) => ({ i: i + 1, path: `${path}.${i}`, last: v.length <= f.min, fields: shownFields(f.fields, { ...blockDefaults(f.fields), ...row }).map(([k, sub]) => field(id, k, sub, row[k] ?? sub.def, `${path}.${i}.${k}`, `${id}_${key}`)) }));
      out.addLabel = word("Add", id, key); out.full = (v ?? []).length >= f.max;
    }
    return out;
  };
  const rows = Object.entries(settingsFor(kind)).map(([id, fields]) => {
    const on = Boolean(holder?.plus?.[id]);
    const at = `${prefix}plus.${id}`;
    const block = { ...blockDefaults(fields), ...(holder?.plus?.[id] ?? {}) };
    const all = on ? shownFields(fields, block).map(([k, f]) => field(id, k, f, block[k], `${at}.${k}`)) : [];
    return { id, on, path: `${at}.on`, name: L(`BUXA.Plus.Name.${id}`), fields: all, has: all.length > 0, err: Object.entries(errors).find(([k]) => k === at || k.startsWith(`${at}.`))?.[1] ?? "" };
  });
  const used = rows.filter((r) => r.on);
  return { rows, count: used.length, summary: used.map((r) => r.name).slice(0, 3).join(" · ") };
}

/**
 * The buttons of the rows (add and remove lines, pick a bonus). o: { scope, edit(path, value), pickGive(anchor, current, apply) }
 * Fields and switches go through the window's own data-path handling.
 */
export function wirePlus(root, { scope, edit, pickGive = null }) {
  scope.listen(root, "click", (event) => {
    const b = event.target.closest?.("[data-plus]");
    if (!b || !root.contains(b)) return;
    const path = b.dataset.plusPath;
    if (b.dataset.plus === "edit") edit(path, null);
    else if (b.dataset.plus === "give") pickGive?.(b, null, (entry) => edit(path, entry));
  });
}
