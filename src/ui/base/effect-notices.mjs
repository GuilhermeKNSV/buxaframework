import { notices } from "./notices.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";

/**
 * Corner notices for effects (effects R30; design m5/UseEffects board 13): started, started by a worn item, removed,
 * already at its stack maximum. Shown on the client that did it; the name is in the effect's rarity colour.
 * name: "effectApplied" | "effectAppliedElsewhere" | "effectRemoved" · o: { localize, format }
 */
export function effectNotice(name, payload, { format: F }) {
  // Turn ticks run on the GM's client every turn; a toast each time would be noise.
  if (name === "effectTicked") return;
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
