import { MODULE_ID } from "../../data/module.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { RARITIES } from "../../core/rarity.mjs";
import { readEconomy, activeCurrencies, currencyOf, readWallet, walletFlag } from "../../core/economy/economy.mjs";
import { readQuest, questView, questEdit, step, hasAccepted, objectiveDone, progressOf, rewardsToGive, rewardKindFor, QUEST_STATUS, REWARD_GROUPS } from "../../core/journal/quest.mjs";
import { linkOf } from "../base/links.mjs";
import { setEvolutionQuestsDone } from "./quest-evolutions.mjs";

/**
 * Quest journals in the codex (board 99). Players: read, Accept (a stamp lands), tick / count objectives when the GM
 * allows it, pin the quest to their screen. GM: the same page plus "Edit" (picture, rarity, level, giver, text,
 * objectives, rewards, who advances, accept by player or party, status) and "Give rewards" once it is done.
 * Players' clicks go through the GM ("quest.act", journal-setup).
 * deps: { env, gateway, act(entry, action) → Promise<{ ok }>, pins: { has(id), toggle(id) } }
 */
export function createQuestView({ env, gateway, act, pins }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const rawOf = (entry) => entry?._source?.flags?.[MODULE_ID]?.journal?.quest;
  const save = (entry, q) => gateway.update(entry, { [`flags.${MODULE_ID}.journal.quest`]: q }, { context: { action: "journal-quest" } });
  const docOf = (uuid) => (uuid ? env.foundry.utils.fromUuidSync?.(uuid) ?? null : null);
  const opt = (v, t, on) => `<option value="${esc(v)}"${on ? " selected" : ""}>${esc(t)}</option>`;
  const seg = (field, list, cur, label) => `<span class="bxf-qj__seg">${list.map((v) => `<button type="button" class="${v === cur ? "is-on" : ""}" data-qj-field="${field}" data-value="${v}">${esc(label(v))}</button>`).join("")}</span>`;

  function rewardHtml(r) {
    if (r.kind === "unknown" || (r.hidden && r.kind === "unknown")) return `<span class="bxf-qj__rw is-q">???</span>`;
    // Board 100: coins are a currency of the Economy (older quests named a coin item).
    const cur = r.kind === "coins" ? currencyOf(readEconomy(env.game.settings.get(MODULE_ID, "economy")), r.coin) : null;
    const d = cur ? { name: cur.name, img: cur.img } : docOf(r.kind === "coins" ? r.coin : r.uuid);
    const tree = r.kind === "points" || r.kind === "tree" ? linkOf("trees")?.list().find((t) => t.id === r.treeId)?.tree : null;
    if (tree) {
      const label = r.kind === "points" ? F("BUXA.Jr.Q.PointsOf", { n: r.amount, tree: tree.name }) : F("BUXA.Jr.Q.TreeOf", { name: tree.name });
      return `<span class="bxf-qj__rw${r.hidden ? " is-hidden" : ""}">${tree.img ? `<img src="${esc(tree.img)}" alt="">` : ""}${esc(label)}</span>`;
    }
    const name = r.kind === "coins" ? `${r.amount} ${d?.name ?? "?"}` : d?.name ?? "?";
    return `<span class="bxf-qj__rw${r.hidden ? " is-hidden" : ""}">${d?.img ? `<img src="${esc(d.img)}" alt="">` : ""}${esc(name)}</span>`;
  }

  function editHtml(q, menuOpen = false) {
    // Board 101: the documents each reward kind can name (Buxa items by their kind, journals, skill trees).
    const items = (env.game.items?.contents ?? []).filter((i) => i.flags?.[MODULE_ID]?.item).map((i) => ({ uuid: i.uuid, name: i.name, kind: rewardKindFor("Item", i.flags[MODULE_ID].item.kind) })).sort((a, b) => a.name.localeCompare(b.name));
    const journals = (env.game.journal?.contents ?? []).filter((j) => !j.flags?.[MODULE_ID]?.tree).map((j) => ({ uuid: j.uuid, name: j.name, kind: "journal" })).sort((a, b) => a.name.localeCompare(b.name));
    const trees = (linkOf("trees")?.list() ?? []).map((t) => ({ id: t.id, name: t.tree.name }));
    const docSel = (r) => `<select data-qj-set="uuid" aria-label="${esc(L("BUXA.Jr.Q.Reward"))}">${opt("", L("BUXA.Jr.Q.Pick"), !r.uuid)}${[...items, ...journals].filter((i) => i.kind === r.kind).map((i) => opt(i.uuid, i.name, i.uuid === r.uuid)).join("")}</select>`;
    const treeSel = (r) => `<select data-qj-set="treeId" aria-label="${esc(L("BUXA.Jr.Q.Tree"))}">${opt("", L("BUXA.Jr.Q.Pick"), !r.treeId)}${trees.map((t) => opt(t.id, t.name, t.id === r.treeId)).join("")}</select>`;
    const coins = activeCurrencies(readEconomy(env.game.settings.get(MODULE_ID, "economy"))).map((c) => ({ uuid: c.id, name: c.name }));
    const eye = (hidden) => `<button type="button" class="bxf-qj__ic${hidden ? " is-off" : ""}" data-qj-toggle="hidden" aria-label="${esc(L(hidden ? "BUXA.Jr.Reveal" : "BUXA.Jr.Hide"))}">${hidden ? "◌" : "👁"}</button>`;
    const x = `<button type="button" class="bxf-qj__ic" data-qj-remove aria-label="${esc(L("BUXA.Jr.Bd.Remove"))}">✕</button>`;
    const lbl = (k) => `<span class="bxf-qj__lbl">${esc(L(k))}</span>`;
    // Board 107: objectives and rewards as tidy rows (text · Tick / Count · eye · ✕; picture · name · amount · eye · ✕).
    const obj = q.objectives.map((o) => `<div class="bxf-qj__orow${o.hidden ? " is-hidden" : ""}" data-qj-row="objectives" data-id="${o.id}"><span class="bxf-qj__box"></span><input type="text" data-qj-set="text" value="${esc(o.text)}" placeholder="${esc(L("BUXA.Jr.Q.ObjPlaceholder"))}" aria-label="${esc(L("BUXA.Jr.Q.Objective"))}">
<span class="bxf-qj__seg"><button type="button" class="${o.kind === "tick" ? "is-on" : ""}" data-qj-kind="tick">${esc(L("BUXA.Jr.Q.Tick"))}</button><button type="button" class="${o.kind === "counter" ? "is-on" : ""}" data-qj-kind="counter">${esc(L("BUXA.Jr.Q.Counter"))}</button></span>${o.kind === "counter" ? `<input type="number" class="bxf-qj__need" min="1" max="9999" data-qj-set="need" value="${o.need}" aria-label="${esc(L("BUXA.Jr.Q.Need"))}">` : `<span></span>`}${eye(o.hidden)}${x}</div>`).join("");
    const rwName = (r) => {
      if (r.kind === "unknown") return `<span class="bxf-qj__rn"><b>${esc(L("BUXA.Jr.Q.Surprise"))}</b></span>`;
      if (r.kind === "coins") return `<select data-qj-set="coin" aria-label="${esc(L("BUXA.Econ.Title"))}">${opt("", L("BUXA.Jr.Q.Pick"), !r.coin)}${coins.map((c) => opt(c.uuid, c.name, c.uuid === r.coin)).join("")}</select>`;
      if (r.kind === "points" || r.kind === "tree") return treeSel(r);
      const d = docOf(r.uuid);
      return d && r.uuid ? `<span class="bxf-qj__rn"><b>${esc(d.name)}</b></span>` : docSel(r);
    };
    const rwPic = (r) => {
      const d = r.kind === "coins" ? currencyOf(readEconomy(env.game.settings.get(MODULE_ID, "economy")), r.coin) : r.kind === "points" || r.kind === "tree" ? linkOf("trees")?.list().find((t) => t.id === r.treeId)?.tree : docOf(r.uuid);
      return d?.img ? `<img src="${esc(d.img)}" alt="">` : `<span class="bxf-qj__noimg">?</span>`;
    };
    const rw = q.rewards.map((r) => `<div class="bxf-qj__rrow${r.hidden && r.kind !== "unknown" ? " is-hidden" : ""}" data-qj-row="rewards" data-id="${r.id}">${rwPic(r)}<span class="bxf-qj__rname">${rwName(r)}<em>${esc(L(`BUXA.Jr.Q.RewardKind.${r.kind}`))}</em></span>
${r.kind === "coins" || r.kind === "points" ? `<input type="number" min="1" data-qj-set="amount" value="${r.amount}" aria-label="${esc(L("BUXA.Jr.Q.Amount"))}">` : "<span></span>"}${r.kind !== "unknown" ? eye(r.hidden) : "<span></span>"}${x}</div>`).join("");
    const rarities = RARITIES.map((r) => `<button type="button" class="bxf-qj__chip${r === q.rarity ? " is-on" : ""}" style="--z: var(--bxf-rarity-${r}-name)" data-qj-field="rarity" data-value="${r}">${esc(L(`BUXA.Rarity.${r}`))}</button>`).join("");
    return `<div class="bxf-qj__sheet">
<button type="button" class="bxf-qj__pic" data-qj-img>${q.img ? `<img src="${esc(q.img)}" alt="">` : ""}<span>${esc(L(q.img ? "BUXA.Jr.Q.ChangePic" : "BUXA.Jr.Q.Picture"))}</span></button>
<div class="bxf-qj__fields">
<div class="bxf-qj__f bxf-qj__wide">${lbl("BUXA.Config.Rarity")}<span class="bxf-qj__chips">${rarities}</span></div>
<div class="bxf-qj__fr"><label class="bxf-qj__f">${lbl("BUXA.Jr.Q.Level")}<input type="number" class="bxf-qj__lvl" min="0" max="99" data-qj-field-in="level" value="${q.level}"></label>
<label class="bxf-qj__f bxf-qj__grow">${lbl("BUXA.Jr.Q.Giver")}<input type="text" data-qj-field-in="giver" value="${esc(q.giver)}" placeholder="${esc(L("BUXA.Jr.Q.GiverPlaceholder"))}"></label>
<div class="bxf-qj__f">${lbl("BUXA.Jr.Q.StatusLabel")}${seg("status", QUEST_STATUS, q.status, (v) => L(`BUXA.Jr.Q.Status.${v}`))}</div></div>
<div class="bxf-qj__fr"><div class="bxf-qj__f">${lbl("BUXA.Jr.Q.Advance")}${seg("advance", ["gm", "players"], q.advance, (v) => L(`BUXA.Jr.Q.AdvanceBy.${v}`))}</div>
<div class="bxf-qj__f">${lbl("BUXA.Jr.Q.AcceptBy")}${seg("acceptBy", ["player", "party"], q.acceptBy, (v) => L(`BUXA.Jr.Q.AcceptKind.${v}`))}</div></div></div>
<textarea class="bxf-qj__story" data-qj-field-in="text" rows="4" placeholder="${esc(L("BUXA.Jr.Q.TextPlaceholder"))}" aria-label="${esc(L("BUXA.Jr.Q.Text"))}">${esc(q.text)}</textarea>
<div class="bxf-qj__sec"><div class="bxf-qj__sh">${lbl("BUXA.Jr.Q.Objectives")}<button type="button" class="bxf-qj__add" data-qj-add="objectives">+ ${esc(L("BUXA.Jr.Q.AddObjective"))}</button></div>${obj || `<p class="bxf-cx__none">${esc(L("BUXA.Jr.Q.NoObjectives"))}</p>`}</div>
<div class="bxf-qj__sec" data-qj-drop><div class="bxf-qj__sh">${lbl("BUXA.Jr.Q.Rewards")}<span class="bxf-qj__addwrap"><button type="button" class="bxf-qj__add" data-qj-menu aria-expanded="${menuOpen}">+ ${esc(L("BUXA.Jr.Q.AddReward"))} ▾</button>${menuOpen ? `<div class="bxf-qj__menu">${Object.entries(REWARD_GROUPS).map(([g, ks]) => `<span class="bxf-qj__mcap">${esc(L(`BUXA.Jr.Q.RewardGroup.${g}`))}</span>${ks.map((k) => `<button type="button" data-qj-addkind="${k}">${esc(L(`BUXA.Jr.Q.RewardKind.${k}`))}</button>`).join("")}`).join("")}</div>` : ""}</span><span class="bxf-qj__hint">${esc(L("BUXA.Jr.Q.DropHint"))}</span></div>${rw}</div>
</div>`;
  }

  async function context(entry, codex) {
    const gm = entry.isOwner === true;
    const raw = readQuest(rawOf(entry));
    const q = questView(raw, gm);
    const me = env.game.user.id;
    const accepted = hasAccepted(q, me);
    const canStep = gm || (q.advance === "players" && accepted && q.status === "accepted");
    // Board 107: the owner sees the sheet (Edit) unless they switched the Codex header to "As players see it".
    const editing = gm && !codex.questPlayerView?.has?.(entry.id);
    const objectives = q.objectives.map((o) => {
      const done = objectiveDone(o);
      const label = o.hidden && !gm ? "???" : esc(o.text || L("BUXA.Jr.Q.Untitled"));
      const counter = o.kind === "counter" ? `<span class="bxf-qj__n">${o.have} / ${o.need}</span>${canStep && !(o.hidden && !gm) ? `<span class="bxf-qj__pm"><button type="button" data-qj-step="${o.id}" data-delta="-1" aria-label="−">−</button><button type="button" data-qj-step="${o.id}" data-delta="1" aria-label="+">+</button></span>` : ""}` : "";
      const box = o.kind === "tick" && canStep && !(o.hidden && !gm) ? `<button type="button" class="bxf-qj__box" data-qj-step="${o.id}" data-delta="1" aria-label="${esc(o.text)}"></button>` : `<span class="bxf-qj__box"></span>`;
      return `<div class="bxf-qj__obj${done ? " is-done" : ""}${o.hidden ? " is-hidden" : ""}${o.hidden && !gm ? " is-q" : ""}">${box}<span class="bxf-qj__ot">${label}</span>${counter}</div>${o.kind === "counter" && !(o.hidden && !gm) ? `<div class="bxf-qj__bar"><div style="width:${Math.round((o.have / o.need) * 100)}%"></div></div>` : ""}`;
    }).join("") || `<p class="bxf-cx__none">${esc(L("BUXA.Jr.Q.NoObjectives"))}</p>`;
    const rewards = q.rewards.map(rewardHtml).join("") || `<p class="bxf-cx__none">${esc(L("BUXA.Jr.Q.NoRewards"))}</p>`;
    const status = `<span class="bxf-qj__status is-${q.status}">${esc(L(`BUXA.Jr.Q.Status.${q.status}`))}</span>`;
    const actions = [
      !gm && q.status !== "done" && q.status !== "failed" && !accepted ? `<button type="button" class="bxf-qj__accept" data-qj-accept>${esc(L("BUXA.Jr.Q.Accept"))}</button>` : "",
      `<button type="button" data-qj-pin>${esc(L(pins.has(entry.id) ? "BUXA.Jr.Q.Unpin" : "BUXA.Jr.Q.Pin"))}</button>`,
      gm && !editing ? `<select data-qj-field-sel="status" aria-label="${esc(L("BUXA.Jr.Q.StatusLabel"))}">${QUEST_STATUS.map((s) => opt(s, L(`BUXA.Jr.Q.Status.${s}`), s === q.status)).join("")}</select>` : "",
      gm && q.status === "done" && !q.given && rewardsToGive(raw).length ? `<button type="button" class="bxf-qj__accept" data-qj-give>${esc(L("BUXA.Jr.Q.Give"))}</button>` : ""
    ].join("");
    const who = gm && q.accepted.length ? `<span class="bxf-qj__who">${esc(F("BUXA.Jr.Q.AcceptedBy", { names: q.accepted.map((id) => env.game.users.get(id)?.name ?? "?").join(", ") }))}</span>` : "";
    // The stamp belongs to the finished page, not the sheet being edited (it would cover the fields).
    const stamp = !editing && (accepted || (gm && q.accepted.length)) ? `<span class="bxf-qj__stamp${codex.questFresh === entry.id ? " is-fresh" : ""}">${esc(L(q.status === "done" ? "BUXA.Jr.Q.StampDone" : q.status === "failed" ? "BUXA.Jr.Q.StampFailed" : "BUXA.Jr.Q.StampAccepted"))}</span>` : "";
    codex.questFresh = null;
    const html = `<div class="bxf-qj" style="--q: var(--bxf-rarity-${q.rarity}-name)">
${editing ? "" : `<div class="bxf-qj__head">${q.img ? `<img src="${esc(q.img)}" alt="">` : ""}<div><span class="bxf-qj__meta">${esc(L(`BUXA.Rarity.${q.rarity}`))} ${esc(L("BUXA.Jr.Q.Quest"))}${q.level ? ` · ${esc(F("BUXA.Jr.Q.LevelN", { n: q.level }))}` : ""}</span>${q.giver ? `<span class="bxf-qj__giver">${esc(F("BUXA.Jr.Q.GivenBy", { name: q.giver }))}</span>` : ""}${status}</div></div>`}
${editing ? editHtml(raw, codex.questMenu === entry.id) : `${q.text ? `<p class="bxf-qj__text">${esc(q.text)}</p>` : ""}
<div class="bxf-cx__cap">${esc(L("BUXA.Jr.Q.Objectives"))}<span class="bxf-qj__pct">${Math.round(progressOf(q) * 100)}%</span></div>${objectives}
<div class="bxf-cx__cap">${esc(L("BUXA.Jr.Q.Rewards"))}</div><div class="bxf-qj__rws">${rewards}</div>`}
<div class="bxf-qj__actions">${who}${actions}</div>${stamp}</div>`;
    return { questHtml: html };
  }

  function wire(root, entry, codex) {
    const box = root.querySelector(".bxf-qj");
    if (!box) return;
    const gm = entry.isOwner === true;
    let q = readQuest(rawOf(entry));
    const commit = async (next) => { q = next; await save(entry, next); codex.render(); };
    box.addEventListener("click", async (e) => {
      const b = (s) => e.target.closest(s);
      if (b("[data-qj-pin]")) { await pins.toggle(entry.id); return codex.render(); }
      if (b("[data-qj-accept]")) {
        const r = await act(entry, { action: "accept" });
        if (r?.ok) { codex.questFresh = entry.id; return codex.render(); }
        return env.ui.notifications?.warn(L("BUXA.Jr.Q.NeedGm"));
      }
      const st = b("[data-qj-step]");
      if (st) {
        if (gm) return commit(step(q, st.dataset.qjStep, Number(st.dataset.delta)));
        const r = await act(entry, { action: "step", id: st.dataset.qjStep, delta: Number(st.dataset.delta) });
        return r?.ok ? undefined : env.ui.notifications?.warn(L("BUXA.Jr.Q.NeedGm"));
      }
      if (!gm) return undefined;
      if (b("[data-qj-give]")) return give(entry, q).then(() => commit({ ...q, given: true }));
      if (b("[data-qj-img]")) {
        return pickImage({ type: "image" }).then((src) => { if (src) ((src) => commit(questEdit(q, { kind: "field", field: "img", value: src })))(src); });
      }
      const sg = b("[data-qj-field]");
      if (sg) {
        // Board 101: a quest marked done finishes the item evolution quests that wait for it.
        if (sg.dataset.qjField === "status" && sg.dataset.value === "done" && q.status !== "done") setEvolutionQuestsDone(env, entry.uuid).catch(() => {});
        return commit(questEdit(q, { kind: "field", field: sg.dataset.qjField, value: sg.dataset.value }));
      }
      if (b("[data-qj-menu]")) { codex.questMenu = codex.questMenu === entry.id ? null : entry.id; return codex.render(); }
      const ak = b("[data-qj-addkind]");
      if (ak) { codex.questMenu = null; return commit(questEdit(q, { kind: "add", list: "rewards", id: env.foundry.utils.randomID(), rewardKind: ak.dataset.qjAddkind })); }
      const add = b("[data-qj-add]");
      if (add) return commit(questEdit(q, { kind: "add", list: add.dataset.qjAdd, id: env.foundry.utils.randomID() }));
      const row = b("[data-qj-row]");
      const kd = b("[data-qj-kind]");
      if (row && kd) return commit(questEdit(q, { kind: "set", list: "objectives", id: row.dataset.id, patch: { kind: kd.dataset.qjKind } }));
      if (row && b("[data-qj-remove]")) return commit(questEdit(q, { kind: "remove", list: row.dataset.qjRow, id: row.dataset.id }));
      if (row && b("[data-qj-toggle]")) {
        const cur = q[row.dataset.qjRow].find((x) => x.id === row.dataset.id);
        return commit(questEdit(q, { kind: "set", list: row.dataset.qjRow, id: row.dataset.id, patch: { hidden: !cur?.hidden } }));
      }
      return undefined;
    });
    box.addEventListener("change", (e) => {
      if (!gm) return undefined;
      const fs = e.target.closest("[data-qj-field-sel], [data-qj-field-in]");
      if (fs) {
        const field = fs.dataset.qjFieldSel ?? fs.dataset.qjFieldIn;
        // Board 101: a quest marked done finishes the item evolution quests that wait for it.
        if (field === "status" && fs.value === "done" && q.status !== "done") setEvolutionQuestsDone(env, entry.uuid).catch(() => {});
        return commit(questEdit(q, { kind: "field", field, value: fs.value }));
      }
      const set = e.target.closest("[data-qj-set]");
      const row = e.target.closest("[data-qj-row]");
      if (!set || !row) return undefined;
      const k = set.dataset.qjSet;
      const v = k === "need" || k === "amount" ? Math.max(1, Math.floor(Number(set.value) || 1)) : set.value;
      // A reward that changes kind starts empty (an item is no journal).
      const patch = k === "kind" && row.dataset.qjRow === "rewards" ? { kind: v, uuid: "", treeId: "", hidden: v === "unknown" } : { [k]: v };
      return commit(questEdit(q, { kind: "set", list: row.dataset.qjRow, id: row.dataset.id, patch }));
    });
    // Board 101: drag an item, skill, effect, DNA or journal onto the rewards list.
    const drop = box.querySelector("[data-qj-drop]");
    drop?.addEventListener("dragover", (e) => { if (gm) e.preventDefault(); });
    drop?.addEventListener("drop", (e) => {
      if (!gm || e.target.closest("select")) return undefined;
      e.preventDefault();
      let data;
      try { data = JSON.parse(e.dataTransfer?.getData("text/plain") || "null"); } catch { data = null; }
      const doc = data?.uuid ? env.foundry.utils.fromUuidSync?.(data.uuid) : null;
      const buxa = doc?.flags?.[MODULE_ID]?.item;
      const kind = doc && (doc.documentName !== "Item" || buxa) ? rewardKindFor(doc.documentName, buxa?.kind) : null;
      if (!kind) return env.ui.notifications?.warn(L("BUXA.Drop.DoesNotFit"));
      return commit(questEdit(q, { kind: "add", list: "rewards", id: env.foundry.utils.randomID(), rewardKind: kind, uuid: doc.uuid }));
    });
  }

  /** GM: the known rewards go to each player who accepted (their character), coins as one stack of that coin. */
  async function give(entry, q) {
    const users = q.acceptBy === "party" ? env.game.users.filter((u) => !u.isGM && u.character) : q.accepted.map((id) => env.game.users.get(id)).filter((u) => u?.character);
    for (const u of users) {
      const data = [];
      const econ = readEconomy(env.game.settings.get(MODULE_ID, "economy"));
      const add = {};
      const links = linkOf("trees");
      for (const r of rewardsToGive(q)) {
        // Board 101: what skill trees give, through the same services.
        if (r.kind === "effect") { await links?.effect(u.character, r.uuid); continue; }
        if (r.kind === "journal") { await links?.journal(u.character, r.uuid); continue; }
        if (r.kind === "points") { await links?.points(r.treeId, u.character, r.amount); continue; }
        if (r.kind === "tree") { await links?.unlock(r.treeId, u.character); continue; }
        if (r.kind === "dna") { await linkOf("dna")?.grant(u.character, { dna: r.uuid, mode: "give", activate: "empty" }, `quest:${entry.id}`); continue; }
        // A currency: added to the balance (or as its coin item when the world uses coin items only).
        const cur = r.kind === "coins" ? currencyOf(econ, r.uuid) : null;
        if (cur && (econ.mode !== "items" || !cur.item)) { add[cur.id] = (add[cur.id] ?? 0) + r.amount; continue; }
        const src = await env.foundry.utils.fromUuid(cur?.item || r.uuid);
        if (!src) continue;
        const d = src.toObject();
        delete d._id;
        if (r.kind === "coins") d.system = { ...(d.system ?? {}), quantity: r.amount };
        if (r.kind === "skill") d.flags = { ...(d.flags ?? {}), [MODULE_ID]: { ...(d.flags?.[MODULE_ID] ?? {}), skill: { schemaVersion: 1, source: r.uuid } } };
        data.push(d);
      }
      if (data.length) await u.character.createEmbeddedDocuments("Item", data, { buxa: { via: "quest" } });
      if (Object.keys(add).length) {
        const now = readWallet(u.character._source?.flags?.[MODULE_ID]?.wallet);
        for (const [id, n] of Object.entries(add)) now[id] = (now[id] ?? 0) + n;
        await u.character.update({ [`flags.${MODULE_ID}.wallet`]: walletFlag(now) });
      }
    }
    env.ui.notifications?.info(F("BUXA.Jr.Q.Given", { name: entry.name, n: users.length }));
  }

  return { context, wire };
}
