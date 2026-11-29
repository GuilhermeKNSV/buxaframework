import { RARITIES, rarityColorVar } from "../../core/rarity.mjs";
import { SHOW, LAYER_LISTS, newEvolution, newQuest, readProgress, questProgress, evolutionStatus, DONE_BY, doneBy } from "../../core/items/evolutions.mjs";
import { defaultItemRules } from "../../core/items/rules.mjs";
import { rewardWords } from "../base/evolution-words.mjs";
import { pickImage } from "../base/image-pick.mjs";

/**
 * Configure → Evolutions (board 70 D). One tab per evolution; its name, story, picture, rarity, who sees it, what it
 * needs (all or any N; Optional on a quest), In order, After / Not with; its quests (counter or checkbox, goal, start,
 * rarity and look); its reward (edited with the item's own Function cards, see rewardDraft) and, on a copy someone
 * owns, the GM's controls for that copy's progress.
 *
 * draft: the item rules being edited · ui: { e, q } selected evolution / quest · o: { L, F, resourceLabel, errors,
 *   progressFlag (the copy's saved progress, or null on a world item), savedIds: Set of evolution ids already saved }
 */
export function buildEvolutionConfigView(draft, ui, o) {
  const { L, F } = o;
  const list = draft.evolutions ?? [];
  const e = Math.min(ui.e ?? 0, Math.max(0, list.length - 1));
  const evo = list[e];
  const err = (path) => o.errors?.[path] ?? "";
  const rarityOpts = (cur) => RARITIES.map((r) => ({ value: r, label: L(`BUXA.Rarity.${r}`), selected: r === cur }));
  const seg = (path, values, cur, label) => values.map((v) => ({ path, value: v, label: label(v), on: v === cur }));
  const view = {
    count: list.length,
    tabs: list.map((x, i) => ({ i, name: x.name || L("BUXA.Evo.Cfg.unnamed"), color: rarityColorVar(x.rarity), on: i === e })),
    sel: null
  };
  if (!evo) return view;
  const base = `evolutions.${e}`;
  const quests = evo.quests ?? [];
  const q = Math.min(ui.q ?? 0, Math.max(0, quests.length - 1));
  const quest = quests[q];
  const words = rewardWords(evo.reward, { L, F, resourceLabel: o.resourceLabel ?? ((id) => id) });
  const others = list.filter((x) => x.id !== evo.id);
  const progress = o.progressFlag !== null && o.progressFlag !== undefined && o.savedIds?.has(evo.id) ? readProgress(o.progressFlag) : null;
  const st = progress ? evolutionStatus(evo, list, progress) : null;
  view.sel = {
    e, base, id: evo.id, name: evo.name, text: evo.text, img: evo.img, color: rarityColorVar(evo.rarity),
    rarities: rarityOpts(evo.rarity),
    show: seg(`${base}.show`, SHOW, evo.show, (v) => L(`BUXA.Evo.Cfg.show.${v}`)),
    needs: seg(`${base}.needs.mode`, ["all", "count"], evo.needs?.mode ?? "all", (v) => L(`BUXA.Evo.Cfg.needs.${v}`)),
    needsCount: evo.needs?.mode === "count", needsN: evo.needs?.n ?? 1,
    needsOf: F("BUXA.Evo.Cfg.ofQuests", { n: quests.filter((x) => !x.optional).length }),
    inOrder: evo.inOrder === true,
    after: [{ value: "", label: L("BUXA.Evo.Cfg.afterNone"), selected: !evo.after }, ...others.map((x) => ({ value: x.id, label: x.name || L("BUXA.Evo.Cfg.unnamed"), selected: x.id === evo.after }))],
    excludes: others.map((x) => ({ id: x.id, name: x.name || L("BUXA.Evo.Cfg.unnamed"), on: (evo.excludes ?? []).includes(x.id) })),
    quests: quests.map((x, j) => ({ j, name: x.name || L("BUXA.Evo.Cfg.unnamedQuest"), rarity: L(`BUXA.Rarity.${x.rarity}`), color: x.look?.accent || rarityColorVar(x.look?.frame || x.rarity),
      type: x.type === "counter" ? F("BUXA.Evo.Cfg.counterOf", { n: x.need }) : L("BUXA.Evo.Cfg.check"), optional: x.optional, on: j === q, first: j === 0, last: j === quests.length - 1,
      bad: Boolean(Object.keys(o.errors ?? {}).find((k) => k.startsWith(`${base}.quests.${j}.`))) })),
    reward: { text: words.join(" · "), empty: !words.length, look: { name: evo.reward?.look?.name ?? "", img: evo.reward?.look?.img ?? "", rarities: [{ value: "", label: L("BUXA.Evo.Cfg.keepRarity"), selected: !evo.reward?.look?.rarity }, ...rarityOpts(evo.reward?.look?.rarity ?? "").map((r) => ({ ...r, selected: r.value === evo.reward?.look?.rarity }))] } },
    err: { name: err(`${base}.name`), needs: err(`${base}.needs.n`), after: err(`${base}.after`), reward: Object.entries(o.errors ?? {}).filter(([k]) => k.startsWith(`${base}.reward`)).map(([, m]) => m).join(" · ") },
    quest: quest ? {
      j: q, base: `${base}.quests.${q}`, name: quest.name, text: quest.text, img: quest.img, need: quest.need, start: quest.start ?? 0, optional: quest.optional, counter: quest.type === "counter",
      type: seg(`${base}.quests.${q}.type`, ["check", "counter"], quest.type, (v) => L(`BUXA.Evo.Cfg.type.${v}`)),
      // Owner 2026-11-29, board 101: a checkbox quest is done by hand, by reading a journal, or by a journal quest finishing.
      doneBy: quest.type === "check" ? doneByView(quest, o.journals ?? [], L, `${base}.quests.${q}`) : null,
      rarities: rarityOpts(quest.rarity),
      accent: quest.look?.accent ?? "", hasAccent: Boolean(quest.look?.accent), swatch: quest.look?.accent || rarityColorVar(quest.look?.frame || quest.rarity),
      frames: [{ value: "", label: L("BUXA.Evo.Cfg.frameOwn"), selected: !quest.look?.frame }, ...RARITIES.map((r) => ({ value: r, label: L(`BUXA.Rarity.${r}`), selected: r === quest.look?.frame }))],
      banner: quest.look?.banner ?? "",
      err: { name: err(`${base}.quests.${q}.name`), need: err(`${base}.quests.${q}.need`), start: err(`${base}.quests.${q}.start`) }
    } : null,
    progress: progress ? {
      state: L(`BUXA.Evo.Cfg.state.${st.state}`), approved: F("BUXA.Evo.Approved", { n: st.approved, m: st.needed }),
      canUnlock: st.state !== "unlocked", canLock: st.state === "unlocked", secret: evo.show === "secret", revealed: progress.evolutions[evo.id]?.revealed === true,
      quests: quests.map((x) => {
        const qp = questProgress(x, progress, evo.id);
        return { id: x.id, name: x.name, value: qp.value, max: qp.max, counter: x.type === "counter", state: L(`BUXA.Evo.Cfg.qstate.${qp.state}`), approved: qp.state === "approved" };
      })
    } : null,
    unsaved: o.progressFlag !== null && o.progressFlag !== undefined && !o.savedIds?.has(evo.id)
  };
  return view;
}

/**
 * The reward's own draft: an empty item of the same kind holding only the reward's entries, so the Function cards
 * edit it unchanged. rewardBack() puts the entries back into the evolution (its new look stays as it was).
 */
export function rewardDraft(base, e) {
  const reward = base.evolutions?.[e]?.reward ?? {};
  const out = { ...defaultItemRules(), kind: base.kind, rarity: base.rarity, typeLabel: base.typeLabel };
  for (const key of LAYER_LISTS) out[key] = structuredClone(reward[key] ?? []);
  if (base.kind === "branch") out.moves = structuredClone(reward.moves ?? []);
  if (!out.onUse.length) delete out.onUse;
  for (const key of ["attached", "things", "stacks"]) if (!out[key].length) delete out[key];
  // Board 94: the reward page also sets the new name / picture / rarity, or what the item turns into.
  out.evoLook = { ...(reward.look ?? {}) };
  if (reward.becomes !== undefined) out.becomes = reward.becomes;
  return out;
}
export function rewardBack(base, e, edited) {
  const evos = structuredClone(base.evolutions);
  const reward = {};
  for (const key of LAYER_LISTS) if (Array.isArray(edited[key]) && edited[key].length) reward[key] = edited[key];
  if (Array.isArray(edited.moves) && edited.moves.length) reward.moves = edited.moves;
  const look = edited.evoLook !== undefined ? edited.evoLook : evos[e].reward?.look;
  if (look && Object.keys(look).length) reward.look = look;
  // Board 94: an evolution that turns the item into another one adds nothing to it.
  if (edited.becomes !== undefined) { evos[e] = { ...evos[e], reward: { becomes: edited.becomes, ...(reward.look ? { look: reward.look } : {}) } }; return { ...base, evolutions: evos }; }
  evos[e] = { ...evos[e], reward };
  return { ...base, evolutions: evos };
}

/**
 * Clicks on the Evolutions page. deps: { scope, get(), set(next), ui() → { e, q }, select({ e, q }), newId(),
 *   editReward(e), act(kind, ...args) (GM progress on this copy), L }
 */
export function wireEvolutionConfig(root, d) {
  d.scope.listen(root, "click", async (event) => {
    const b = event.target.closest?.("[data-evo-cfg]");
    if (!b || !root.contains(b)) return;
    const draft = d.get();
    const list = draft.evolutions ?? [];
    const { e = 0, q = 0 } = d.ui();
    const put = (evos) => d.set({ ...draft, evolutions: evos });
    const evoPut = (fn) => put(list.map((x, i) => (i === e ? fn(structuredClone(x)) : x)));
    const k = b.dataset.evoCfg;
    const n = Number(b.dataset.i);
    if (k === "add") {
      const evo = { ...newEvolution(d.newId()), name: d.L("BUXA.Evo.Cfg.newName"), quests: [{ ...newQuest(d.newId(), "counter"), name: d.L("BUXA.Evo.Cfg.newQuest") }] };
      d.select({ e: list.length, q: 0 });
      return put([...list, evo]);
    }
    if (k === "pick") { d.select({ e: n, q: 0 }); return d.set(draft); }
    if (k === "remove") {
      const gone = list[e]?.id;
      d.select({ e: Math.max(0, e - 1), q: 0 });
      // Links to the removed evolution go with it.
      return put(list.filter((_, i) => i !== e).map((x) => ({ ...x, after: x.after === gone ? "" : x.after, excludes: (x.excludes ?? []).filter((id) => id !== gone) })));
    }
    if (k === "addQuest") {
      d.select({ e, q: list[e].quests.length });
      return evoPut((x) => ({ ...x, quests: [...x.quests, { ...newQuest(d.newId(), b.dataset.type), name: d.L("BUXA.Evo.Cfg.newQuest") }] }));
    }
    if (k === "pickQuest") { d.select({ e, q: n }); return d.set(draft); }
    if (k === "removeQuest") { d.select({ e, q: Math.max(0, n - 1) }); return evoPut((x) => ({ ...x, quests: x.quests.filter((_, j) => j !== n) })); }
    if (k === "up" || k === "down") {
      const to = k === "up" ? n - 1 : n + 1;
      d.select({ e, q: to });
      return evoPut((x) => { const qs = [...x.quests]; [qs[n], qs[to]] = [qs[to], qs[n]]; return { ...x, quests: qs }; });
    }
    if (k === "exclude") {
      const id = b.dataset.id;
      // "Not with" goes both ways: Holy Blade excludes Cursed Blade and the other way round.
      return put(list.map((x, i) => {
        const has = (list[e].excludes ?? []).includes(id);
        if (i === e) return { ...x, excludes: has ? x.excludes.filter((y) => y !== id) : [...(x.excludes ?? []), id] };
        if (x.id === id) return { ...x, excludes: has ? (x.excludes ?? []).filter((y) => y !== list[e].id) : [...new Set([...(x.excludes ?? []), list[e].id])] };
        return x;
      }));
    }
    if (k === "img" || k === "qimg" || k === "banner" || k === "lookImg") {
      const cur = k === "img" ? list[e].img : k === "lookImg" ? list[e].reward?.look?.img : k === "qimg" ? list[e].quests[q].img : list[e].quests[q].look?.banner;
      const path = await pickImage({ current: cur ?? "", type: "image" });
      if (!path) return;
      return evoPut((x) => {
        if (k === "img") x.img = path;
        else if (k === "lookImg") x.reward = { ...x.reward, look: { ...(x.reward.look ?? {}), img: path } };
        else if (k === "qimg") x.quests[q].img = path;
        else x.quests[q].look = { ...(x.quests[q].look ?? {}), banner: path };
        return x;
      });
    }
    if (k === "clearImg") return evoPut((x) => { if (b.dataset.what === "banner") x.quests[q].look = { ...x.quests[q].look, banner: "" }; else if (b.dataset.what === "accent") x.quests[q].look = { ...x.quests[q].look, accent: "" }; else if (b.dataset.what === "lookImg") x.reward = { ...x.reward, look: { ...(x.reward.look ?? {}), img: "" } }; return x; });
    if (k === "reward") return d.editReward(e);
    if (k === "gm") return d.act(b.dataset.act, list[e].id, b.dataset.quest ?? null, b);
  });
}

/** Board 101: the "Done by" row and its journal / quest picker. journals: [{ value, label, quest }] */
function doneByView(quest, journals, L, base) {
  const by = doneBy(quest);
  const field = by === "quest" ? "quest" : "read";
  const list = by === "quest" ? journals.filter((j) => j.quest) : journals;
  return {
    ways: DONE_BY.map((v) => ({ value: v, label: L(`BUXA.Evo.Cfg.by.${v || "hand"}`), selected: v === by })),
    pick: by ? { path: `${base}.${field}`, label: L(by === "quest" ? "BUXA.Evo.Cfg.byQuest" : "BUXA.Evo.Cfg.byJournal"),
      options: [{ value: "", label: L("BUXA.Jr.Q.Pick"), selected: !quest[field] }, ...list.map((j) => ({ value: j.value, label: j.label, selected: j.value === quest[field] }))] } : null
  };
}
