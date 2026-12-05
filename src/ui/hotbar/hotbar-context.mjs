import { slotsOf, tabLabel, slotRef } from "../../core/hotbar/hotbar.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";

/**
 * View of the hotbar (M8, board 31 A). Pure.
 * h: hotbar data · actor: { uuid, name, img?, level? } | null (board 54 B: the portrait and level by the bars) · items: Map(id → { name, img, rarity, quantity, uses: { remaining, max } | null, exhausted, attacks?: [{ id, name }] })
 * A slot holding one attack (board 113 A) shows the item with the attack's name as a small tag.
 * resources: [{ id, label, value, max, color }] · attributes: [{ id, label, modifier, dice, rarity | null }]
 * o: { isGM, selecting, drawer, localize, format }
 */
export function buildHotbarView(h, actor, { items = new Map(), resources = [], attributes = [], isGM = false, selecting = false, drawer = false, localize: L, format: F }) {
  const sign = (n) => (n < 0 ? `−${Math.abs(n)}` : `+${n}`);
  const orb = (i) => {
    const o = h.orbs[i];
    // "auto" (the default): the resource in that place, so a new resource shows without setup (owner 2026-12-05).
    const r = o.resource === "none" ? null : !o.resource || o.resource === "auto" ? resources[i] ?? null : resources.find((x) => x.id === o.resource) ?? null;
    if (!r) return { empty: true, side: i ? "right" : "left", hint: L("BUXA.Hotbar.OrbNone") };
    const pct = r.max > 0 ? Math.max(0, Math.min(100, Math.round((100 * r.value) / r.max))) : 0;
    return { side: i ? "right" : "left", id: r.id, label: String(r.label).toUpperCase().slice(0, 22), value: o.show ? String(r.value) : "", max: o.show ? `/ ${r.max}` : "", pct, color: r.color, title: `${r.label} ${r.value} / ${r.max}` };
  };
  // With no character the empty wells still show (board 33 A), with one line over them.
  const slots = slotsOf(h, actor?.uuid ?? "", h.active).map((s, i) => {
    const base = { key: s.key, r: s.r, c: s.c, title: F("BUXA.Hotbar.Slot", { n: i + 1 }), num: s.r === 0 && s.c < 10 ? String((s.c + 1) % 10) : "" };
    if (!actor) return { ...base, empty: true };
    if (!s.itemId) return { ...base, empty: true };
    const ref = slotRef(s.itemId);
    const it = items.get(ref.itemId);
    const atk = ref.attack ? (it?.attacks ?? []).find((x) => x.id === ref.attack) : null;
    if (!it || (ref.attack && !atk)) return { ...base, missing: true, itemId: ref.itemId, attack: ref.attack, title: L("BUXA.Hotbar.Missing") };
    return {
      ...base, itemId: ref.itemId, attack: ref.attack, tag: atk?.name ?? "", name: atk ? `${it.name} · ${atk.name}` : it.name, img: it.img, color: rarityColorVar(it.rarity ?? "common"),
      qty: it.quantity > 1 ? `×${it.quantity}` : "", uses: it.uses ? `${it.uses.remaining}/${it.uses.max}` : "", exhausted: it.exhausted === true
    };
  });
  return {
    enabled: h.enabled, locked: h.locked, accent: h.accent, cols: h.cols, rows: h.rows,
    actorName: actor?.name ?? "", noActor: !actor, portrait: actor?.img ?? "", alert: actor?.alert === true, level: Number.isFinite(actor?.level) && actor.level > 0 ? String(actor.level) : "", noActorText: L(isGM ? "BUXA.Hotbar.NoActorGm" : "BUXA.Hotbar.NoActorPlayer"),
    orbs: h.orbs.map((_, i) => orb(i)).filter((o, i) => i < 2 || !o.empty), manyBars: h.orbs.map((_, i) => orb(i)).filter((o) => !o.empty).length > 2, slots,
    tabs: h.tabs.map((t, i) => ({ id: t.id, label: tabLabel(h, t), num: String(i + 1), on: t.id === h.active })),
    // Pages are numbered squares (owner 2026-11-14); a page the player named shows its name over the strip.
    pageName: h.tabs.find((t) => t.id === h.active)?.name ?? "",
    isGM, selecting, selectLabel: selecting ? L("BUXA.Hotbar.Cancel") : (isGM && actor ? actor.name : L("BUXA.Hotbar.Select")),
    drawer, attributes: attributes.map((a) => ({ id: a.id, abbr: abbrOf(a.label), mod: sign(a.modifier), dice: `${a.dice}d20`, color: a.rarity ? rarityColorVar(a.rarity) : "" }))
  };
}

/** R49: initials of a multi-word name (up to 4), else the first 3 letters. */
export function abbrOf(label) {
  const words = String(label ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) return words.slice(0, 4).map((w) => w[0]).join("").toUpperCase();
  return (words[0] ?? "").slice(0, 3).toUpperCase();
}
