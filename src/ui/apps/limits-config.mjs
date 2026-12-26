import { limitsOf, limitCount, COMBAT_USE, NEED_CMP, COOLDOWN_MAX, LIMIT_KINDS } from "../../core/items/limits.mjs";
import { isFormKind } from "../../core/forms/forms.mjs";
import { limitWords } from "../sheets/item-sheet-facts.mjs";

/**
 * Configure → When it can be used (owner 2026-12-22): cooldown, combat, a share of a resource. Pure.
 * The level sits with "Requires a level" on the Overview page: one switch says it also counts for using.
 * o: { L, F, resources: [{ id, label }], errors }
 */
export function limitsConfigView(draft, { L, F, resources, errors = {} }) {
  const kind = draft.kind ?? "item";
  if (!LIMIT_KINDS.includes(kind)) return null;
  const l = limitsOf(draft);
  const level = draft.requirement?.level ?? 0;
  const seg = (path, values, cur, key) => values.map((value) => ({ path, value, label: L(`BUXA.Limits.${key}.${value}`), selected: value === cur }));
  const bits = [...limitWords(draft, { localize: L, format: F, resourceLabel: (id) => resources.find((r) => r.id === id)?.label ?? id }), l.level && level > 0 ? F("BUXA.Item.LevelShort", { level }) : ""].filter(Boolean);
  return {
    form: isFormKind(kind), cooldown: l.cooldown, combat: seg("limits.combat", COMBAT_USE, l.combat, "Combat"),
    level: level > 0, levelOn: l.level,
    needs: { on: Boolean(l.needs), pct: l.needs?.pct ?? 50, cmp: seg("limits.needs.cmp", NEED_CMP, l.needs?.cmp ?? "below", "Cmp"),
      res: [{ value: "", label: L("BUXA.Limits.NoNeed"), selected: !l.needs }, ...resources.map((r) => ({ value: r.id, label: r.label, selected: r.id === l.needs?.resource }))] },
    count: limitCount(draft), summary: bits.join(" · "),
    err: Object.entries(errors).filter(([k]) => k.startsWith("limits")).map(([, v]) => v)[0] ?? ""
  };
}

const int = (raw, lo, hi, dflt) => { const n = Number.parseInt(String(raw), 10); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };

/** One edit of the page. → next draft, or null when the path is not one of these. */
export function limitsEdit(draft, path, raw) {
  if (!path.startsWith("limits.")) return null;
  const l = limitsOf(draft);
  const put = (patch) => {
    const next = { ...l, ...patch };
    // Nothing set: no limits block at all, as before this page existed.
    const none = !next.cooldown && !next.level && next.combat === "any" && !next.needs;
    const { limits: _old, ...rest } = draft;
    return none ? rest : { ...rest, limits: next };
  };
  const v = String(raw ?? "");
  switch (path) {
    case "limits.cooldown": return put({ cooldown: v.trim() === "" ? 0 : int(raw, 0, COOLDOWN_MAX, l.cooldown) });
    case "limits.combat": return COMBAT_USE.includes(v) ? put({ combat: v }) : draft;
    case "limits.levelOn": return put({ level: raw === true || raw === "true" });
    case "limits.needs.resource": return put({ needs: v ? { resource: v, cmp: l.needs?.cmp ?? "below", pct: l.needs?.pct ?? 50 } : null });
    case "limits.needs.cmp": return l.needs && NEED_CMP.includes(v) ? put({ needs: { ...l.needs, cmp: v } }) : draft;
    case "limits.needs.pct": return l.needs ? put({ needs: { ...l.needs, pct: int(raw, 1, 100, l.needs.pct) } }) : draft;
    default: return null;
  }
}
