import { notices } from "./notices.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";

/**
 * Corner notices for effects (effects R30; design m5/UseEffects board 13): started, started by a worn item, removed,
 * already at its stack maximum. Shown on the client that did it; the name is in the effect's rarity colour.
 * name: "effectApplied" | "effectAppliedElsewhere" | "effectRemoved" · o: { localize, format }
 */
export function effectNotice(name, payload, { format: F }) {
  // Board 68: a stack's rule ran ("Bleed reached 3: −7 Health"), on the client that ran it (the GM's, as a rule).
  if (name === "effectRule") {
    const i = payload.instance;
    const said = (payload.lines ?? []).map((l) => (l.kind === "resource" ? `${l.delta > 0 ? "+" : ""}${l.delta} ${l.name}` : l.kind === "roll" ? `${l.formula} → ${l.total}` : "")).filter(Boolean).join(", ");
    notices.toast({ text: said ? F("BUXA.FxNote.Rule", { name: "{name}", lines: said }) : F("BUXA.FxNote.RuleRan", { name: "{name}" }), name: i.name, color: rarityColorVar(i.rarity), img: i.img, framed: true });
    return;
  }
  // extras: a harmful effect shrugged off with Effect resist.
  if (name === "effectResisted") {
    const i = payload.instance;
    notices.toast({ text: F("BUXA.FxNote.Resisted", { name: "{name}", target: payload.actor?.name ?? "" }), name: i.name, color: rarityColorVar(i.rarity), img: i.img, framed: true });
    return;
  }
  // Only these three have a toast; turn ticks (every turn on the GM's client), stacks falling off and stacks turning
  // into another (the token shows those) would be noise, and they do not carry what the toast below reads.
  if (!["effectApplied", "effectAppliedElsewhere", "effectRemoved"].includes(name)) return;
  const target = payload.actor?.name ?? "";
  if (name === "effectRemoved") {
    // A replaced effect is followed by its replacement's own notice; an undone one never really started.
    if (payload.reason === "replaced" || payload.reason === "undo") return;
    const i = payload.instance;
    notices.toast({ text: F("BUXA.FxNote.Removed", { name: "{name}" }), name: i.name, color: rarityColorVar(i.rarity), img: i.img, framed: true });
    return;
  }
  const r = name === "effectAppliedElsewhere"
    ? payload.result
    : { name: payload.instance.name, img: payload.instance.img, rarity: payload.instance.rarity, stacks: payload.instance.stacks, capped: payload.capped === true, via: payload.instance.via, item: payload.instance.source?.name };
  const shown = r.stacks > 1 ? `${r.name} ×${r.stacks}` : r.name;
  const color = rarityColorVar(r.rarity);
  if (r.capped) {
    notices.toast({ text: F("BUXA.FxNote.Capped", { name: "{name}", n: r.stacks }), name: r.name, color: "var(--bxf-warning)", warn: true });
    return;
  }
  const text = r.via === "equipped" && r.item ? F("BUXA.FxNote.Equipped", { name: "{name}", item: r.item }) : F("BUXA.FxNote.On", { name: "{name}", target });
  notices.toast({ text, name: shown, color, img: r.img, framed: true });
}
