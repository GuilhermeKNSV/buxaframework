/** The dice as the card draws them: only the best N of a line count, and its range stays inside the total's limits. */
export function flowRoll(r, group, line, localize) {
  const keep = group.combine === "keep";
  if (!keep && !Number.isInteger(group.floor) && !Number.isInteger(group.cap)) return r;
  const one = group.dice.length === 1 && Number.isFinite(line?.min) && Number.isFinite(line?.max) && r.range;
  return { ...r, type: keep ? `${r.type} · ${localize("BUXA.Flow.KeepBest").replace("{n}", group.keepN ?? 1)}` : r.type, range: one ? `${line.min}–${line.max}` : keep ? "" : r.range };
}

/**
 * What a dice group does with resources and the dice it adds by itself, in short sentences for
 * the card (2026-12-24). Pure. o: { localize, format, resourceLabel(id), words(equation), effectName(attachment id) } → [text]
 */
export function flowSays(group, { localize: L, format: F, resourceLabel = (id) => id, words = (t) => t, effectName = () => "" }) {
  const out = [];
  for (const f of group.flows ?? []) {
    const resource = f.resource ? resourceLabel(f.resource) : "";
    const what = f.kind === "refund" ? `${f.amount}%` : f.by === "roll" ? F("BUXA.Flow.Say.ofRoll", { n: f.amount, resource }) : f.by === "max" ? F("BUXA.Flow.Say.ofMax", { n: f.amount, resource }) : `${f.by === "eq" ? words(f.eq) : f.amount} ${resource}`;
    const key = f.kind === "heal" || f.kind === "burn" ? `${f.kind}-${f.who ?? (f.kind === "heal" ? "self" : "target")}` : f.kind;
    let text = F(`BUXA.Flow.Say.${key}`, { what });
    if (f.into && f.into !== f.resource) text += `${F("BUXA.Flow.Say.into", { resource: resourceLabel(f.into) })}`;
    if (f.when && f.when !== "always") text += ` ${L(`BUXA.Flow.Say.when.${f.when}`)}`;
    if (f.over && f.over !== f.resource) text += `, ${F("BUXA.Flow.Say.over", { resource: resourceLabel(f.over) })}`;
    out.push((f.chance ?? 100) < 100 ? F("BUXA.Flow.Say.chance", { n: f.chance, what: text }) : text);
  }
  for (const m of group.more ?? []) out.push(F(`BUXA.Flow.Say.if.${m.if}`, { dice: m.dice, pct: m.pct, n: m.n, resource: m.resource ? resourceLabel(m.resource) : "", effect: m.effect ? effectName(m.effect) || "?" : "" }));
  return out;
}
