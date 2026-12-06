import { stageOf, firedResults, scaleFor, appliedKey, isApplied } from "../../core/attacks/session.mjs";

/**
 * The chat card of one attack use (docs/spec/combat-dice.md; drawn from the message's combatUse flag). Pure.
 * Shows the test, each target with its defense and outcome, the rolled results with Apply per target, and the
 * applied marks (GM: Undo). Buttons appear only for who may press them.
 * o: { L, F, me: { id, isGM }, owns(actorUuid) → bool, nameOf(uuid) → string, resName(id)? → string }
 */
export function combatCardView(s, attack, { L, F, me, owns, nameOf, resName = (id) => id }) {
  const author = me?.isGM === true || s.user === me?.id;
  const stage = stageOf(s, attack);
  const outcomeOf = (d, vsCd = false) => {
    if (!d) return null;
    if (d.outcome === "ask") return { label: L("BUXA.Atk.Out.ask"), tone: "ask" };
    if (d.outcome === "reroll") return { label: L("BUXA.Atk.Out.reroll"), tone: "ask" };
    const tag = d.crit ? "crit" : d.fumble ? "fumble" : d.outcome === "loss" && vsCd ? "miss" : d.outcome;
    return { label: L(`BUXA.Atk.Out.${tag}`), tone: d.outcome === "win" ? "win" : "loss" };
  };
  const resultName = (id) => { const r = attack.results.find((x) => x.id === id); return r ? (r.name || L(`BUXA.Cmb.On.${r.on}`)) : ""; };
  const targets = s.targets.map((t) => ({
    actor: t.actor, name: t.name || nameOf(t.actor),
    counter: t.counter ? t.counter.total : null, counterFormula: t.counter?.formula ?? "",
    canRoll: !t.counter && (me?.isGM === true || owns(t.actor)),
    waiting: !t.counter && !(me?.isGM === true || owns(t.actor)),
    outcome: outcomeOf(t.decided), canSettle: t.decided?.outcome === "ask" && me?.isGM === true,
    results: (t.rows ?? []).map((r) => `${resultName(r.result)}${r.scale !== 1 ? ` ×${r.scale}` : ""}`).join(" · ")
  }));
  const recipients = (resultId) => s.targets.filter((t) => scaleFor(s, resultId, t.actor) > 0).map((t) => ({ actor: t.actor, name: t.name || nameOf(t.actor), scale: scaleFor(s, resultId, t.actor) }));
  const appliedTo = (part) => Object.entries(s.applied ?? {}).filter(([k]) => k.startsWith(`${part}|`)).map(([k, rec]) => ({ key: k, name: nameOf(k.slice(part.length + 1)), rec }));
  // Step 9: what extras did, in words: "Goblin: Burn, Poison ×2, 5 MP stolen".
  const extrasText = (part, name, rec) => {
    const r = attack.results.find((x) => `fx:${x.id}` === part);
    const bits = [...(r?.attached ?? []).map((a) => nameOf(a.uuid)), ...(r?.stacks ?? []).map((x) => `${nameOf(x.uuid)} ×${Math.abs(x.n ?? 1)}`)];
    if (rec.steal) bits.push(rec.steal.amount > 0 ? F("BUXA.Atk.Stole", { n: rec.steal.amount, resource: resName(rec.steal.resource) }) : F("BUXA.Atk.StoleNone", { resource: resName(rec.steal.resource) }));
    return bits.length ? `${name}: ${bits.join(", ")}` : F("BUXA.Atk.GotExtras", { name });
  };
  // Effects and stacks given by extras can't be taken back, so those records get no Undo (only a lone steal can).
  const lasting = (rec) => rec.kind === "extras" && Boolean((rec.effects ?? []).length || (rec.stacks ?? []).length);
  const alone = !s.targets.length;
  const applyRow = (part, list, amountOf) => ({
    to: list.filter((w) => !isApplied(s, part, w.actor)).map((w) => ({ part, actor: w.actor, label: F("BUXA.Atk.ApplyTo", { name: w.name, n: amountOf(w) }) })),
    toTargets: alone && author ? { part } : null,
    done: appliedTo(part).map(({ key, name, rec }) => ({ key, text: rec.kind === "extras" ? extrasText(part, name, rec) : F(rec.kind === "heal" ? "BUXA.Atk.Healed" : "BUXA.Atk.Hurt", { name, n: Math.abs(rec.delta ?? rec.amount) }), canUndo: me?.isGM === true && !lasting(rec) }))
  });
  const rolls = s.rolls.map((r) => ({
    label: r.label || resultName(r.result), formula: r.formula, total: r.total, purpose: L(`BUXA.Config.DicePurposeLabel.${r.purpose}`),
    isMax: Number.isFinite(r.max) && r.total >= r.max,
    ...(author && (r.purpose === "damage" || r.purpose === "healing") ? applyRow(r.id, recipients(r.result), (w) => Math.floor(r.total * w.scale)) : { to: [], toTargets: null, done: applyRow(r.id, [], () => 0).done })
  }));
  const fired = firedResults(s);
  const extras = attack.results.filter((r) => fired.has(r.id) && ((r.attached ?? []).length || (r.stacks ?? []).length || r.steal)).map((r) => ({
    label: F("BUXA.Atk.Extras", { name: resultName(r.id) }),
    ...(author ? applyRow(`fx:${r.id}`, recipients(r.id), () => "") : { to: [], toTargets: null, done: applyRow(`fx:${r.id}`, [], () => "").done })
  }));
  const cd = attack.test?.against === "cd" ? { text: F(`BUXA.Atk.Cd.${attack.test.cd?.op ?? "atLeast"}`, { v: attack.test.cd?.value ?? "?", max: attack.test.cd?.max ?? "?" }), outcome: outcomeOf(s.decided, true) } : null;
  return {
    name: s.name,
    // Step 9: the roll mode names its sources; advantage and disadvantage together cancel (5e).
    test: s.test ? { formula: s.test.formula, total: s.test.total, faces: (s.test.faces ?? []).join(", "),
      mode: s.test.mode !== "normal" ? L(`BUXA.Cmb.Mode.${s.test.mode}`) : (s.test.why ?? []).length > 1 ? L("BUXA.Atk.Cancelled") : "",
      why: (s.test.why ?? []).join(" · ") } : null,
    cd, targets,
    needTarget: stage === "target" && author, waitingTarget: stage === "target" && !author,
    crit: s.crit && s.crit !== "note" ? L(`BUXA.Cmb.Rule.crit.${s.crit}`) : s.crit === "note" ? L("BUXA.Atk.Out.crit") : "",
    canNext: stage === "results" && author, rolls, extras,
    done: stage === "done" && !rolls.length && !extras.length
  };
}

export { appliedKey };
