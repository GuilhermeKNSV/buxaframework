import { stageOf, scaleFor, isApplied, firedResults } from "./session.mjs";
import { animFor } from "./engine.mjs";

/**
 * Dice over tokens for one attack use (board 114 A; docs/spec/combat-dice.md). Pure.
 * The attacker's token shows the test die, then each rolled result die beside it (the older ones slide aside, small).
 * Each target's token shows its defense die, or a "?" die its owner clicks to roll. The winner's die gets a gold edge,
 * the loser's a small red ✕. A die you may drag says what dropping it does: "target" (test die, stage target) or
 * "apply" (a result die). A result die applied to everyone it reaches turns grey with ✓.
 * o: { me: { id, isGM }, owns(actorUuid) → bool, hidden: bool (a roll this user may not see: "???") }
 * → [{ key, host: { actor, token }, label, value, tone: "" | "win" | "loss" | "done", old, drag: null | { kind, part },
 *      click: null | { kind: "counter", actor }, next: bool, anim: null | { preset } | { look } }]
 * anim: the attack's first matching Dice animation row (board 114 section 4); the test die reads die face / total,
 * result dice read damage. Never for a hidden roll. Only for show: it never changes a result.
 */
export function diceOf(s, attack, { me, owns, hidden = false }) {
  if (!s || !attack) return [];
  const author = me?.isGM === true || s.user === me?.id;
  const stage = stageOf(s, attack);
  const show = (v) => (hidden ? "???" : v);
  const out = [];
  const host = { actor: s.actor, token: s.token ?? null };
  const results = attack.results ?? [];
  const nameOf = (id) => { const r = results.find((x) => x.id === id); return r?.name || ""; };
  const anims = attack.anims ?? [];
  const fx = (values) => { if (hidden) return null; const a = animFor(anims, values); return a ? (a.preset ? { preset: a.preset } : { look: a.look ?? {} }) : null; };

  if (s.test) {
    const decided = s.targets.map((t) => t.decided?.outcome).filter((o) => o === "win" || o === "loss");
    const lone = s.decided?.outcome;
    const tone = lone === "win" || decided.includes("win") ? "win" : lone === "loss" || (decided.length && decided.every((o) => o === "loss")) ? "loss" : "";
    out.push({
      key: "test", host, label: attack.test?.label || s.name, value: show(s.test.total), tone, old: s.rolls.length > 0,
      // Several targets: more can be dragged onto until the results are rolled.
      drag: author && attack.test?.against === "actor" && (stage === "target" || (attack.test.multi === true && !s.rolls.length)) ? { kind: "target" } : null, click: null,
      next: stage === "results" && author && !s.rolls.length,
      anim: fx({ natural: s.test.natural, total: s.test.total, low: attack.test?.count ?? 1, high: (attack.test?.count ?? 1) * (attack.test?.faces ?? 20) })
    });
  }
  for (const t of s.targets) {
    const label = attack.test?.counter?.label || "";
    if (!t.counter) {
      const may = me?.isGM === true || owns(t.actor);
      out.push({ key: `counter:${t.actor}`, host: { actor: t.actor, token: t.token ?? null }, label, value: "?", tone: "", old: false, drag: null, click: may ? { kind: "counter", actor: t.actor } : null, next: false });
      continue;
    }
    const o = t.decided?.outcome;
    out.push({ key: `counter:${t.actor}`, host: { actor: t.actor, token: t.token ?? null }, label, value: show(t.counter.total), tone: o === "win" ? "loss" : o === "loss" ? "win" : "", old: false, drag: null, click: null, next: false });
  }
  const fired = firedResults(s);
  s.rolls.forEach((r, i) => {
    const reach = s.targets.filter((t) => scaleFor(s, r.result, t.actor) > 0);
    const allDone = reach.length > 0 && reach.every((t) => isApplied(s, r.id, t.actor));
    const last = i === s.rolls.length - 1;
    out.push({
      key: `roll:${r.id}`, host, label: [nameOf(r.result), r.label].filter(Boolean).join(" · "), value: show(r.total), tone: allDone ? "done" : "",
      old: !last, drag: author && !allDone && fired.has(r.result) ? { kind: "apply", part: r.id } : null, click: null,
      next: last && stage === "results" && author,
      anim: fx({ damage: r.total, low: Number.isFinite(r.min) ? r.min : null, high: Number.isFinite(r.max) ? r.max : null })
    });
  });
  return out;
}

/** Where one die sits beside its host token: the newest in the middle, older ones to the left, small. */
export function diceSlots(dice) {
  const byHost = new Map();
  for (const d of dice) {
    const k = d.host.token || d.host.actor;
    const list = byHost.get(k) ?? [];
    list.push(d);
    byHost.set(k, list);
  }
  const out = new Map();
  for (const list of byHost.values()) {
    const old = list.filter((d) => d.old);
    old.forEach((d, i) => out.set(d.key, { x: -1 - (old.length - 1 - i) * 0.62, small: true }));
    list.filter((d) => !d.old).forEach((d, i) => out.set(d.key, { x: i * 1.15, small: false }));
  }
  return out;
}
