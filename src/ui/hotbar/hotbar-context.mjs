import { slotsOf, tabLabel, slotRef } from "../../core/hotbar/hotbar.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";

/** Up to this many charges are drawn as marks along the slot's foot; more are written as "12/20". */
const MARKS = 6;

/**
 * View of the hotbar (M8, board 127 A "Framed bar"). Pure.
 * h: hotbar data · actor: { uuid, name, img?, level? } | null · items: Map(id → { name, img, rarity, quantity, attacks?: [{ id, name }] })
 * state(itemId, attack) → ui/hotbar/slot-state stateOf (what the slot says right now)
 * A slot holding one attack (board 113 A) shows the item with the attack's name along its foot.
 * resources: [{ id, label, value, max, color }] · attributes: [{ id, label, modifier, dice, rarity | null }]
 * o: { isGM, drawer, localize, format }
 */
export function buildHotbarView(h, actor, { items = new Map(), state = () => null, resources = [], attributes = [], isGM = false, drawer = false, localize: L, format: F }) {
  const sign = (n) => (n < 0 ? `−${Math.abs(n)}` : `+${n}`);
  const orb = (o, i) => {
    // "auto" (the default): the resource in that place, so a new resource shows without setup (owner 2026-12-05).
    const r = o.resource === "none" ? null : !o.resource || o.resource === "auto" ? resources[i] ?? null : resources.find((x) => x.id === o.resource) ?? null;
    if (!r) return null;
    const pct = r.max > 0 ? Math.max(0, Math.min(100, Math.round((100 * r.value) / r.max))) : 0;
    return { id: r.id, label: String(r.label).slice(0, 22), value: o.show ? `${r.value} / ${r.max}` : "", pct, color: r.color, title: `${r.label} ${r.value} / ${r.max}` };
  };
  const slots = slotsOf(h, actor?.uuid ?? "", h.active).map((s, i) => {
    // The keys 1 to 0 are the first ten slots as you read them, whatever the grid's width.
    const base = { key: s.key, title: F("BUXA.Hotbar.Slot", { n: i + 1 }), num: i < 10 ? String((i + 1) % 10) : "" };
    if (!actor || !s.itemId) return { ...base, empty: true };
    const ref = slotRef(s.itemId);
    const it = items.get(ref.itemId);
    const atk = ref.attack ? (it?.attacks ?? []).find((x) => x.id === ref.attack) : null;
    if (!it || (ref.attack && !atk)) return { ...base, missing: true, itemId: ref.itemId, attack: ref.attack, title: L("BUXA.Hotbar.Missing") };
    const st = state(ref.itemId, ref.attack) ?? {};
    const ch = st.charges ?? null;
    const name = atk ? `${it.name} · ${atk.name}` : it.name;
    return {
      ...base, itemId: ref.itemId, attack: ref.attack, tag: atk?.name ?? "", name, img: it.img, color: rarityColorVar(it.rarity ?? "common"),
      said: [name, st.block?.text].filter(Boolean).join(". "),
      qty: it.quantity > 1 ? String(it.quantity) : "", marks: ch && ch.max <= MARKS ? Array.from({ length: ch.max }, (_, n) => ({ on: n < ch.remaining })) : null,
      uses: ch && ch.max > MARKS ? `${ch.remaining}/${ch.max}` : "", price: st.price?.text ?? "", priceColor: st.price?.color ?? "",
      wait: st.wait > 0 ? String(st.wait) : "", active: st.active === true, blocked: st.block?.kind ?? "", locked: st.block?.kind === "off"
    };
  });
  const orbs = h.orbs.map(orb).filter(Boolean);
  return {
    enabled: h.enabled, locked: h.locked, accent: h.accent, cols: h.cols, rows: h.rows,
    actorName: actor?.name ?? "", noActor: !actor, portrait: actor?.img ?? "", alert: actor?.alert === true, level: Number.isFinite(actor?.level) && actor.level > 0 ? String(actor.level) : "", noActorText: L(isGM ? "BUXA.Hotbar.NoActorGm" : "BUXA.Hotbar.NoActorPlayer"),
    orbs, manyBars: orbs.length > 2, slots,
    tabs: h.tabs.map((t) => ({ id: t.id, label: tabLabel(h, t), on: t.id === h.active })),
    drawer, attributes: attributes.map((a) => ({ id: a.id, abbr: abbrOf(a.label), label: a.label, mod: sign(a.modifier), dice: `${a.dice}d20`, color: a.rarity ? rarityColorVar(a.rarity) : "" }))
  };
}

/** R49: initials of a multi-word name (up to 4), else the first 3 letters. */
export function abbrOf(label) {
  const words = String(label ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) return words.slice(0, 4).map((w) => w[0]).join("").toUpperCase();
  return (words[0] ?? "").slice(0, 3).toUpperCase();
}
