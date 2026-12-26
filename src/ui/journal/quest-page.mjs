import { MODULE_ID } from "../../data/module.mjs";
import { ANIMATED_RARITIES, RARITIES } from "../../core/rarity.mjs";
import { readQuest, questView, questEdit, step, hasAccepted, objectiveDone, progressOf, rewardsToGive, QUEST_STATUS } from "../../core/journal/quest.mjs";
import { esc } from "../../core/html.mjs";
import { floatMenu, pointAt } from "../base/float.mjs";
import { seg } from "../base/kit.mjs";
import { notices } from "../base/notices.mjs";
import { setEvolutionQuestsDone } from "./quest-evolutions.mjs";
import { createQuestRewards } from "./quest-rewards.mjs";

const rarityRows = (L, ids) => ids.map((r) => ({ act: r, label: L(`BUXA.Rarity.${r}`) }));

/**
 * Quest journals (board 126 A): one page for everyone. The GM changes any text in place, ticks and counts objectives and
 * adds rewards; players read, accept (a stamp lands), pin it to their screen, and tick when the quest lets them. Hidden
 * objectives and rewards read "???" for players. Their clicks go through the GM ("journal.act", journal-setup).
 * deps: { env, gateway, act (journal-actions), menus, ask(entry, action) → { ok }, pins: { has(id), toggle(id) } }
 */
export function createQuestPage({ env, gateway, act, menus, ask, pins }) {
  const { L, F } = act;
  const rewards = createQuestRewards({ env, act, menus });
  const rawOf = (entry) => readQuest(act.rawOf(entry)?.quest);
  const save = (entry, q) => gateway.update(entry, { [`flags.${MODULE_ID}.journal.quest`]: q }, { context: { action: "journal-quest" } });
  const change = (entry, fn) => save(entry, fn(rawOf(entry)));
  const fresh = new Set(); // quests accepted this moment: their stamp lands
  const me = () => env.game.user.id;
  const nameOf = (id) => env.game.users.get(id)?.name ?? "?";

  /** The journal the quest giver's name belongs to. */
  const giverEntry = (q) => (q.giver ? act.entries().find((e) => e.name.toLowerCase() === q.giver.toLowerCase()) ?? null : null);

  const mark = (name, label, attrs, cls = "") => `<button type="button" class="bxf-jq__ic${cls}" ${attrs} aria-label="${esc(label)}"><i class="fa-solid fa-${name}" aria-hidden="true"></i></button>`;

  function objective(o, { own, can }) {
    const secret = o.hidden && !own;
    const done = objectiveDone(o);
    const text = secret ? "???" : own ? `<input type="text" maxlength="200" data-text="${o.id}" value="${esc(o.text)}" aria-label="${esc(L("BUXA.Jr.Q.Objective"))}">` : esc(o.text);
    const box = can && !secret && (own || o.kind === "tick") ? `<button type="button" class="bxf-jq__box" role="checkbox" aria-checked="${done}" data-tick="${o.id}" aria-label="${esc(o.text || L("BUXA.Jr.Q.Objective"))}"><i class="fa-solid fa-check" aria-hidden="true"></i></button>` : `<span class="bxf-jq__box" aria-hidden="true"><i class="fa-solid fa-check"></i></span>`;
    const count = o.kind === "counter" && !secret ? `<span class="bxf-jq__count">${can ? mark("minus", "−", `data-step="${o.id}" data-by="-1"${o.have <= 0 ? " disabled" : ""}`) : ""}<b data-roll>${o.have}</b><span>/</span>${own ? `<input type="text" inputmode="numeric" maxlength="4" data-need="${o.id}" value="${o.need}" aria-label="${esc(L("BUXA.Jr.Q.Need"))}">` : `<b>${o.need}</b>`}${can ? mark("plus", "+", `data-step="${o.id}" data-by="1"${done ? " disabled" : ""}`) : ""}</span>` : "";
    return `<div class="bxf-jq__obj${done ? " is-done" : ""}${o.hidden ? " is-hidden" : ""}" data-key="o-${o.id}" data-obj="${o.id}"${own ? ' draggable="true"' : ""}>${box}<span class="bxf-jq__text">${text}</span>${count}${own ? mark(o.hidden ? "eye-slash" : "eye", L(o.hidden ? "BUXA.Jr.Reveal" : "BUXA.Jr.Hide"), `data-eye="objectives" data-id="${o.id}"`, o.hidden ? " is-on" : "") + mark("ellipsis", L("BUXA.Jr.More"), `data-obj-menu="${o.id}"`) : ""}${o.kind === "counter" && !secret ? `<i class="bxf-jq__bar" style="transform:scaleX(${o.have / o.need})"></i>` : ""}</div>`;
  }
  function reward(r, own) {
    const d = rewards.read(r);
    return `<button type="button" class="bxf-jq__rw${r.hidden ? " is-hidden" : ""}" data-key="r-${r.id}" data-reward="${r.id}"${d.uuid ? ` data-peek="${esc(d.uuid)}"` : ""}${d.rarity ? ` style="--c:var(--bxf-rarity-${esc(d.rarity)}-name)"` : ""}>${d.img ? `<img src="${esc(d.img)}" alt="">` : `<i class="${d.icon}" aria-hidden="true"></i>`}<b>${esc(d.name)}</b>${own && r.hidden && r.kind !== "unknown" ? '<i class="fa-solid fa-eye-slash is-off" aria-hidden="true"></i>' : ""}</button>`;
  }

  function draw(entry) {
    const own = entry.isOwner;
    const q = questView(rawOf(entry), own);
    const mine = hasAccepted(q, me());
    const can = own || (q.advance === "players" && mine && q.status === "accepted");
    const giver = giverEntry(q);
    const who = q.accepted.length ? (q.acceptBy === "party" ? L("BUXA.Jr.Q.ByParty") : F("BUXA.Jr.Q.AcceptedBy", { names: q.accepted.map(nameOf).join(", ") })) : "";
    const rarity = esc(L(`BUXA.Rarity.${q.rarity}`));
    const link = giver ? ` data-open="${giver.id}" data-peek="${giver.uuid}"` : "";
    const meta = own
      ? `<button type="button" class="bxf-jq__rarity" data-rarity aria-haspopup="menu">${rarity}</button><label>${esc(L("BUXA.Jr.Q.Level"))}<input type="text" inputmode="numeric" maxlength="2" data-field="level" value="${q.level || ""}" placeholder="–"></label><label>${esc(L("BUXA.Jr.Q.From"))}<input type="text" class="is-name" maxlength="80" data-field="giver" value="${esc(q.giver)}" placeholder="${esc(L("BUXA.Jr.Q.GiverPlaceholder"))}"></label>${giver ? mark("arrow-up-right-from-square", giver.name, link) : ""}`
      : `<b class="bxf-jq__rarity">${rarity}</b>${q.level ? `<span>${esc(F("BUXA.Jr.Q.LevelN", { n: q.level }))}</span>` : ""}${q.giver ? `<span>${esc(L("BUXA.Jr.Q.From"))} ${giver ? `<button type="button" class="bxf-jq__link"${link}>${esc(q.giver)}</button>` : esc(q.giver)}</span>` : ""}`;
    const text = own ? `<textarea class="bxf-jq__story" rows="2" maxlength="4000" data-field="text" placeholder="${esc(L("BUXA.Jr.Q.TextPlaceholder"))}" aria-label="${esc(L("BUXA.Jr.Q.Text"))}">${esc(q.text)}</textarea>` : q.text ? `<p class="bxf-jq__story">${esc(q.text)}</p>` : "";
    return `<div class="bxf-jq" style="--q:var(--bxf-rarity-${q.rarity}-name)"><div class="bxf-jq__meta">${meta}${who ? `<span class="bxf-jq__who">${esc(who)}</span>` : ""}</div>
${own ? seg("status", QUEST_STATUS.map((s) => [s, L(`BUXA.Jr.Q.Status.${s}`)]), q.status, { label: L("BUXA.Jr.Q.StatusLabel") }) : ""}${text}
${own || q.objectives.length ? `<section data-key="objectives"><h4>${esc(L("BUXA.Jr.Q.Objectives"))}<em>${q.objectives.length ? `${Math.round(progressOf(q) * 100)}%` : ""}</em></h4><div class="bxf-jq__list">${q.objectives.map((o) => objective(o, { own, can })).join("")}</div>${own ? `<label class="bxf-jq__new"><i class="fa-solid fa-plus" aria-hidden="true"></i><input type="text" maxlength="200" data-new placeholder="${esc(L("BUXA.Jr.Q.AddObjective"))}" aria-label="${esc(L("BUXA.Jr.Q.AddObjective"))}"></label>` : ""}</section>` : ""}
${own || q.rewards.length ? `<section data-key="rewards"><h4>${esc(L("BUXA.Jr.Q.Rewards"))}</h4><div class="bxf-jq__rws">${q.rewards.map((r) => reward(r, own)).join("")}${own ? `<button type="button" class="bxf-jq__rw is-add" data-key="add" data-add-reward><i class="fa-solid fa-plus" aria-hidden="true"></i>${esc(L("BUXA.Jr.Q.AddReward"))}</button>` : ""}</div></section>` : ""}</div>`;
  }

  /** Accepted, completed, failed: a stamp on the picture. */
  function stamp(entry) {
    const q = rawOf(entry);
    const what = q.status === "done" ? "Done" : q.status === "failed" ? "Failed" : hasAccepted(q, me()) ? "Accepted" : "";
    if (!what) return "";
    const lands = fresh.delete(entry.id);
    return `<span class="bxf-jq__stamp is-${what.toLowerCase()}${lands ? " is-fresh" : ""}" data-key="stamp">${esc(L(`BUXA.Jr.Q.Stamp${what}`))}</span>`;
  }
  /** The bar under the page: only what can be done now. */
  function foot(entry) {
    const own = entry.isOwner;
    const q = rawOf(entry);
    const over = q.status === "done" || q.status === "failed";
    const btns = [
      !env.game.user.isGM && !over && `<button type="button" class="bxf-k-btn" data-pin aria-pressed="${pins.has(entry.id)}">${esc(L(pins.has(entry.id) ? "BUXA.Jr.Q.Unpin" : "BUXA.Jr.Q.Pin"))}</button>`,
      !own && !over && !hasAccepted(q, me()) && `<button type="button" class="bxf-k-btn is-go" data-accept>${esc(L("BUXA.Jr.Q.Accept"))}</button>`,
      own && q.status === "done" && !q.given && rewardsToGive(q).length && `<button type="button" class="bxf-k-btn is-go" data-give>${esc(L("BUXA.Jr.Q.Give"))}</button>`
    ].filter(Boolean);
    return btns.length ? `<footer class="bxf-cx__foot">${btns.join("")}</footer>` : "";
  }

  // ---- changes -----------------------------------------------------------------------------------------------------
  const field = (entry, name, value) => change(entry, (q) => {
    // Board 101: a quest marked done finishes the item evolution quests that wait for it.
    if (name === "status" && value === "done" && q.status !== "done") setEvolutionQuestsDone(env, entry.uuid).catch(() => {});
    return questEdit(q, { kind: "field", field: name, value });
  });
  const patchIn = (entry, list, id, p) => change(entry, (q) => questEdit(q, { kind: "set", list, id, patch: typeof p === "function" ? p(q[list].find((x) => x.id === id)) : p }));
  const removeFrom = (entry, list, id) => change(entry, (q) => questEdit(q, { kind: "remove", list, id }));
  async function stepBy(entry, id, by) {
    if (entry.isOwner) return change(entry, (q) => step(q, id, by));
    const r = await ask(entry, { action: "step", id, delta: by });
    return r?.ok ? undefined : notices.warn(L("BUXA.Jr.Q.NeedGm"));
  }
  async function accept(entry) {
    fresh.add(entry.id);
    const r = await ask(entry, { action: "accept" });
    if (!r?.ok) { fresh.delete(entry.id); notices.warn(L("BUXA.Jr.Q.NeedGm")); }
  }

  function objectiveMenu(entry, id, at) {
    const o = rawOf(entry).objectives.find((x) => x.id === id);
    floatMenu({
      env, at, title: o.text || L("BUXA.Jr.Q.Objective"),
      items: [{ act: "kind", label: L(o.kind === "tick" ? "BUXA.Jr.Q.MakeCount" : "BUXA.Jr.Q.MakeTick") }, { act: "eye", label: L(o.hidden ? "BUXA.Jr.RevealPlayers" : "BUXA.Jr.HidePlayers") }, "-", { act: "remove", label: L("BUXA.Jr.Q.RemoveObjective"), danger: true }],
      pick(what) {
        if (what === "kind") patchIn(entry, "objectives", id, o.kind === "tick" ? { kind: "counter", need: 5, have: 0 } : { kind: "tick", need: 1, have: 0 });
        if (what === "eye") patchIn(entry, "objectives", id, { hidden: !o.hidden });
        if (what === "remove") removeFrom(entry, "objectives", id);
      }
    });
  }
  function openReward(r) {
    const uuid = rewards.read(r).uuid;
    if (uuid) env.foundry.utils.fromUuid(uuid).then((d) => (d?.testUserPermission(env.game.user, "OBSERVER") ? d.sheet.render({ force: true }) : undefined));
  }
  function rewardMenu(entry, id, at) {
    const r = rawOf(entry).rewards.find((x) => x.id === id);
    const counted = r.kind === "coins" || r.kind === "points";
    floatMenu({
      env, at, title: rewards.read(r).name,
      items: [rewards.read(r).uuid && { act: "open", label: L("BUXA.Jr.Open") }, counted && { act: "amount", label: L("BUXA.Jr.Q.Amount"), value: String(r.amount) }, r.kind !== "unknown" && { act: "eye", label: L(r.hidden ? "BUXA.Jr.RevealPlayers" : "BUXA.Jr.HidePlayers") }, "-", { act: "remove", label: L("BUXA.Jr.Q.RemoveReward"), danger: true }],
      pick(what, from) {
        if (what === "open") openReward(r);
        if (what === "amount") menus.ask({ at: from, title: L("BUXA.Jr.Q.Amount"), value: String(r.amount), max: 10, done: (text) => { const n = Math.floor(Number(text)); if (n > 0) patchIn(entry, "rewards", id, { amount: n }); } });
        if (what === "eye") patchIn(entry, "rewards", id, { hidden: !r.hidden });
        if (what === "remove") removeFrom(entry, "rewards", id);
      }
    });
  }

  function clicked(e, entry, cx) {
    const b = e.target.closest("button");
    if (!b) return undefined;
    const d = b.dataset;
    const at = b.getBoundingClientRect();
    if ("pin" in d) return pins.toggle(entry.id).then(() => cx.render());
    if ("accept" in d) return accept(entry);
    if (d.step) return stepBy(entry, d.step, Number(d.by));
    if (d.tick) { const o = rawOf(entry).objectives.find((x) => x.id === d.tick); return stepBy(entry, d.tick, o.kind === "counter" ? (objectiveDone(o) ? -o.need : o.need) : 1); }
    if (d.reward) return entry.isOwner ? rewardMenu(entry, d.reward, at) : openReward(questView(rawOf(entry), false).rewards.find((r) => r.id === d.reward));
    if (!entry.isOwner) return undefined;
    if (d.set === "status") return field(entry, "status", d.value);
    if (d.eye) return patchIn(entry, d.eye, d.id, (x) => ({ hidden: !x.hidden }));
    if (d.objMenu) return objectiveMenu(entry, d.objMenu, at);
    if ("rarity" in d) return floatMenu({ env, at, title: L("BUXA.Config.Rarity"), items: [...rarityRows(L, RARITIES), "-", { act: "animated", label: L("BUXA.Config.Animated") }],
      pick: (r) => (r === "animated" ? floatMenu({ env, at, title: L("BUXA.Config.Animated"), items: rarityRows(L, ANIMATED_RARITIES), pick: (a) => field(entry, "rarity", a) }) : field(entry, "rarity", r)) });
    if ("addReward" in d) return rewards.addMenu(at, (fn) => change(entry, fn));
    if ("give" in d) return rewards.give(entry, rawOf(entry)).then((ok) => (ok ? change(entry, (q) => ({ ...q, given: true })) : undefined));
    return undefined;
  }

  function wire(root, entry, cx) {
    const { signal } = cx;
    root.addEventListener("click", (e) => { Promise.resolve(clicked(e, entry, cx)).catch((error) => notices.error(error.message)); }, { signal });
    if (!entry.isOwner) return;
    root.addEventListener("change", (e) => {
      const t = e.target;
      if (t.dataset.field) field(entry, t.dataset.field, t.dataset.field === "level" ? t.value || "0" : t.value);
      if (t.dataset.text) patchIn(entry, "objectives", t.dataset.text, { text: t.value.trim() });
      if (t.dataset.need) patchIn(entry, "objectives", t.dataset.need, (o) => { const need = Math.min(9999, Math.max(1, Math.floor(Number(t.value)) || o.need)); t.value = need; return { need, have: Math.min(o.have, need) }; });
    }, { signal });
    root.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || !e.target.matches("input")) return;
      e.preventDefault();
      // Enter adds the objective and waits for the next one.
      if (!("new" in e.target.dataset)) { e.target.blur(); return; }
      const text = e.target.value.trim();
      const id = env.foundry.utils.randomID();
      if (!text) return;
      e.target.value = "";
      change(entry, (q) => questEdit(questEdit(q, { kind: "add", list: "objectives", id }), { kind: "set", list: "objectives", id, patch: { text } }));
    }, { signal });
    root.addEventListener("focusout", (e) => { if ("new" in e.target.dataset && e.target.value.trim()) e.target.dispatchEvent(new env.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); }, { signal });
    root.addEventListener("contextmenu", (e) => {
      const o = e.target.closest("[data-obj]");
      const r = e.target.closest("[data-reward]");
      if ((!o && !r) || e.target.matches("input:focus")) return;
      e.preventDefault();
      if (o) objectiveMenu(entry, o.dataset.obj, pointAt(e)); else rewardMenu(entry, r.dataset.reward, pointAt(e));
    }, { signal });
    wireDrag(root, entry, signal);
  }

  /** Objectives drag into order; an item, skill, effect, DNA or journal dropped on the page becomes a reward. */
  function wireDrag(root, entry, signal) {
    let from = null;
    root.addEventListener("dragstart", (e) => {
      // A drag inside a text field selects text.
      if (e.target.matches?.("[data-obj]") && !root.querySelector(".bxf-jq__obj input:focus")) { from = e.target.dataset.obj; e.dataTransfer.setData("text/plain", "{}"); } else if (e.target.matches?.("[data-obj]")) e.preventDefault();
    }, { signal });
    root.addEventListener("dragover", (e) => e.preventDefault(), { signal });
    root.addEventListener("drop", (e) => {
      e.preventDefault();
      if (from) {
        const to = e.target.closest("[data-obj]")?.dataset.obj;
        if (to && to !== from) change(entry, (q) => questEdit(q, { kind: "move", list: "objectives", id: from, to }));
        return;
      }
      let data = null;
      try { data = JSON.parse(e.dataTransfer?.getData("text/plain") || "null"); } catch { /* not a document */ }
      if (data?.uuid) rewards.drop(data, (fn) => change(entry, fn));
    }, { signal });
    root.addEventListener("dragend", () => { from = null; }, { signal });
  }

  const menu = (entry) => {
    const q = rawOf(entry);
    return [
      { act: "pin", label: L(pins.has(entry.id) ? "BUXA.Jr.Q.Unpin" : "BUXA.Jr.Q.Pin") },
      entry.isOwner && { act: "advance", label: L("BUXA.Jr.Q.Advance"), value: L(`BUXA.Jr.Q.AdvanceBy.${q.advance}`) },
      entry.isOwner && { act: "acceptBy", label: L("BUXA.Jr.Q.AcceptBy"), value: L(`BUXA.Jr.Q.AcceptKind.${q.acceptBy}`) }
    ].filter(Boolean);
  };
  function pick(entry, what, _at, cx) {
    if (what === "pin") pins.toggle(entry.id).then(() => cx.render());
    if (what === "advance") change(entry, (q) => questEdit(q, { kind: "field", field: "advance", value: q.advance === "gm" ? "players" : "gm" }));
    if (what === "acceptBy") change(entry, (q) => questEdit(q, { kind: "field", field: "acceptBy", value: q.acceptBy === "party" ? "player" : "party" }));
  }

  return { draw, stamp, foot, wire, menu, pick, rewardName: (r) => rewards.read(r).name };
}
