import { parseAmount, previewOf } from "../../core/hud/amounts.mjs";

/**
 * The token card's view (board 72 A, owner pick 2026-11-22): name, Damage / Set, one bar per Buxa resource (the open
 * one with its quick buttons and a field to type in), the option chips.
 * entries: [{ name, sub, color, resources: [{ id, label, color, icon, value, max, temp, hp }] }] (one per selected actor)
 * o: { isGM, mode, open (resource id), typed (text in the open field), steps [10, 5, 1], L, F, chips: [] }
 */
export function buildTokenCard(entries, o) {
  const { L, F } = o;
  const first = entries[0];
  if (!first) return null;
  const many = entries.length > 1;
  const ids = first.resources.map((r) => r.id).filter((id) => entries.every((e) => e.resources.some((r) => r.id === id)));
  const open = ids.includes(o.open) ? o.open : ids[0] ?? null;
  const bars = ids.map((id) => {
    const rs = entries.map((e) => e.resources.find((r) => r.id === id));
    const r = rs[0];
    const lo = Math.min(...rs.map((x) => x.value));
    const hi = Math.max(...rs.map((x) => x.value));
    const isOpen = id === open;
    const parsed = isOpen && o.typed ? parseAmount(o.typed, o.mode) : null;
    const preview = !many && parsed ? previewOf(r, parsed) : null;
    const pct = (v) => (r.max > 0 ? Math.round((Math.max(0, Math.min(r.max, v)) / r.max) * 100) : 0);
    return {
      id, label: r.label, color: r.color || "#8c65c6", icon: r.icon || "", hp: r.hp === true,
      value: many ? (lo === hi ? String(lo) : `${lo}–${hi}`) : String(r.value), max: r.max, temp: !many && r.temp ? F("BUXA.TokenMenu.Temp", { n: r.temp }) : "",
      pct: pct(many ? lo : r.value), zero: !many && r.value === 0,
      // The part that would go, striped, while a take is typed.
      prev: preview !== null && preview < r.value ? { left: pct(preview), width: pct(r.value) - pct(preview) } : null,
      gain: preview !== null && preview > r.value ? { left: pct(r.value), width: pct(preview) - pct(r.value) } : null,
      open: isOpen, typed: isOpen ? o.typed ?? "" : "", bad: Boolean(isOpen && o.typed && !parsed?.ok)
    };
  });
  const steps = o.steps ?? [10, 5, 1];
  return {
    name: many ? F("BUXA.TokenMenu.Many", { n: entries.length, name: first.name }) : first.name,
    sub: many ? L("BUXA.TokenMenu.ManySub") : first.sub, color: first.color,
    showMore: o.isGM === true || o.canHud === true,
    modes: ["damage", "set"].map((m) => ({ value: m, label: L(`BUXA.TokenMenu.Mode.${m}`), on: m === o.mode })),
    hint: L("BUXA.TokenMenu.Hint"),
    bars, empty: !bars.length,
    down: steps.map((n) => ({ n, label: `−${n}` })), up: [...steps].reverse().map((n) => ({ n, label: `+${n}` })),
    chips: o.chips ?? [], kill: o.kill ?? null
  };
}
