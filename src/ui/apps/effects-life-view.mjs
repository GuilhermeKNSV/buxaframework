import { MOMENTS, lifeLines, lineOfError } from "../../core/effects/life.mjs";
import { plusView } from "../options/plus-view.mjs";

/**
 * The five moments of the effect editor (board 128 A): every line in words, the open one with its controls. Pure.
 * v: buildEffectEditorView's own parts (all payloads, modifiers, rules, extras) · ui: { open: line id | null, more: bool }
 * say: the words' options · lists: what special rules can point at (plusLists)
 */
export function lifeView(e, v, { say, L, ui = {}, errors = {}, lists = {} }) {
  const lines = lifeLines(e, say, ui.open ? [ui.open] : []);
  const bad = new Map();
  const loose = [];
  for (const [path, text] of Object.entries(errors)) {
    const id = lineOfError(lines, path);
    if (id) bad.set(id, bad.get(id) ?? text); else loose.push(path);
  }
  const plus = Object.fromEntries(plusView(e, "effect", { prefix: "effect.", L, lists, errors }).rows.map((r) => [r.id, r.fields]));
  const controls = (l) => {
    const [kind, a, b] = l.id.split(":");
    if (kind === "pay") return { isPay: true, p: v.payloads[a][Number(b)], turns: a === "start" || a === "end" ? ["start", "end"].map((t) => ({ value: t, on: t === a, label: L(`BUXA.Fx.When.${t}`) })) : null };
    if (kind === "mod") return { isMod: true, m: v.modifiers[Number(a)] };
    if (kind === "rule") return { isRule: true, r: v.rules.list[Number(a)] };
    if (kind === "plus") return { isPlus: true, fields: plus[a] };
    return { isOne: true, x: v.extras, c: v.counter, tickLabel: e.tickLabel };
  };
  return {
    moments: MOMENTS.map((id) => ({
      id, label: L(`BUXA.Fx.Life.Moment.${id}`),
      lines: lines[id].map((l) => {
        const open = !l.flat && ui.open === l.id;
        return { ...l, open, err: bad.get(l.id) ?? "", ...(open ? controls(l) : {}) };
      })
    })),
    more: ui.more === true || loose.some((p) => /^effect\.(stack|countAt|turnRule|counter\.again)/.test(p)),
    firstBad: [...bad.keys()][0] ?? null
  };
}
