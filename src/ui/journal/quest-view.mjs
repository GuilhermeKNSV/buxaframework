import { MODULE_ID } from "../../data/module.mjs";
import { RARITIES } from "../../core/rarity.mjs";
import { readEconomy, activeCurrencies, currencyOf, readWallet, walletFlag } from "../../core/economy/economy.mjs";
import { readQuest, questView, questEdit, step, hasAccepted, objectiveDone, progressOf, rewardsToGive, QUEST_STATUS, REWARD_KINDS } from "../../core/journal/quest.mjs";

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
    const name = r.kind === "coins" ? `${r.amount} ${d?.name ?? "?"}` : d?.name ?? "?";
    return `<span class="bxf-qj__rw${r.hidden ? " is-hidden" : ""}">${d?.img ? `<img src="${esc(d.img)}" alt="">` : ""}${esc(name)}</span>`;
  }

  function editHtml(q) {
    const items = (env.game.items?.contents ?? []).filter((i) => i.flags?.[MODULE_ID]?.item).map((i) => ({ uuid: i.uuid, name: i.name, skill: ["magic", "passive", "branch", "form"].includes(i.flags[MODULE_ID].item.kind) })).sort((a, b) => a.name.localeCompare(b.name));
    const coins = activeCurrencies(readEconomy(env.game.settings.get(MODULE_ID, "economy"))).map((c) => ({ uuid: c.id, name: c.name }));
    const obj = q.objectives.map((o) => `<div class="bxf-qj__erow" data-qj-row="objectives" data-id="${o.id}"><input type="text" data-qj-set="text" value="${esc(o.text)}" placeholder="${esc(L("BUXA.Jr.Q.ObjPlaceholder"))}" aria-label="${esc(L("BUXA.Jr.Q.Objective"))}">
<select data-qj-set="kind" aria-label="${esc(L("BUXA.Jr.Q.Kind"))}">${opt("tick", L("BUXA.Jr.Q.Tick"), o.kind === "tick")}${opt("counter", L("BUXA.Jr.Q.Counter"), o.kind === "counter")}</select>${o.kind === "counter" ? `<input type="number" min="1" max="9999" data-qj-set="need" value="${o.need}" aria-label="${esc(L("BUXA.Jr.Q.Need"))}">` : ""}
<button type="button" data-qj-toggle="hidden">${esc(L(o.hidden ? "BUXA.Jr.Reveal" : "BUXA.Jr.Hide"))}</button><button type="button" data-qj-remove>✕</button></div>`).join("");
    const rw = q.rewards.map((r) => `<div class="bxf-qj__erow" data-qj-row="rewards" data-id="${r.id}"><select data-qj-set="kind" aria-label="${esc(L("BUXA.Jr.Q.Reward"))}">${REWARD_KINDS.map((k) => opt(k, L(`BUXA.Jr.Q.RewardKind.${k}`), r.kind === k)).join("")}</select>
${r.kind === "item" || r.kind === "skill" ? `<select data-qj-set="uuid" aria-label="${esc(L("BUXA.Jr.Q.Reward"))}">${opt("", L("BUXA.Jr.Q.Pick"), !r.uuid)}${items.filter((i) => i.skill === (r.kind === "skill")).map((i) => opt(i.uuid, i.name, i.uuid === r.uuid)).join("")}</select>` : ""}
${r.kind === "coins" ? `<input type="number" min="1" data-qj-set="amount" value="${r.amount}" aria-label="${esc(L("BUXA.Jr.Q.Amount"))}"><select data-qj-set="coin" aria-label="${esc(L("BUXA.Econ.Title"))}">${opt("", L("BUXA.Jr.Q.Pick"), !r.coin)}${coins.map((c) => opt(c.uuid, c.name, c.uuid === r.coin)).join("")}</select>` : ""}
${r.kind !== "unknown" ? `<button type="button" data-qj-toggle="hidden">${esc(L(r.hidden ? "BUXA.Jr.Reveal" : "BUXA.Jr.Hide"))}</button>` : ""}<button type="button" data-qj-remove>✕</button></div>`).join("");
    return `<div class="bxf-qj__edit">
<div class="bxf-qj__eline"><button type="button" data-qj-img>${esc(L(q.img ? "BUXA.Jr.Map.Change" : "BUXA.Jr.Q.Picture"))}</button>
<select data-qj-field-sel="rarity" aria-label="${esc(L("BUXA.Config.Rarity"))}">${RARITIES.map((r) => opt(r, L(`BUXA.Rarity.${r}`), r === q.rarity)).join("")}</select>
<label>${esc(L("BUXA.Jr.Q.Level"))} <input type="number" min="0" max="99" data-qj-field-in="level" value="${q.level}"></label>
<input type="text" data-qj-field-in="giver" value="${esc(q.giver)}" placeholder="${esc(L("BUXA.Jr.Q.Giver"))}" aria-label="${esc(L("BUXA.Jr.Q.Giver"))}"></div>
<textarea data-qj-field-in="text" rows="4" placeholder="${esc(L("BUXA.Jr.Q.TextPlaceholder"))}" aria-label="${esc(L("BUXA.Jr.Q.Text"))}">${esc(q.text)}</textarea>
<div class="bxf-cx__cap">${esc(L("BUXA.Jr.Q.Objectives"))}</div>${obj}<button type="button" class="bxf-qj__add" data-qj-add="objectives">+ ${esc(L("BUXA.Jr.Q.AddObjective"))}</button>
<div class="bxf-cx__cap">${esc(L("BUXA.Jr.Q.Rewards"))}</div>${rw}<button type="button" class="bxf-qj__add" data-qj-add="rewards">+ ${esc(L("BUXA.Jr.Q.AddReward"))}</button>
<div class="bxf-qj__eline"><span>${esc(L("BUXA.Jr.Q.Advance"))}</span>${seg("advance", ["gm", "players"], q.advance, (v) => L(`BUXA.Jr.Q.AdvanceBy.${v}`))}</div>
<div class="bxf-qj__eline"><span>${esc(L("BUXA.Jr.Q.AcceptBy"))}</span>${seg("acceptBy", ["player", "party"], q.acceptBy, (v) => L(`BUXA.Jr.Q.AcceptKind.${v}`))}</div></div>`;
  }

  async function context(entry, codex) {
    const gm = entry.isOwner === true;
    const raw = readQuest(rawOf(entry));
    const q = questView(raw, gm);
    const me = env.game.user.id;
    const accepted = hasAccepted(q, me);
    const canStep = gm || (q.advance === "players" && accepted && q.status === "accepted");
    const editing = gm && codex.questEditing === entry.id;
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
      gm ? `<button type="button" data-qj-edit>${esc(L(editing ? "BUXA.Jr.Q.DoneEditing" : "BUXA.Jr.Q.Edit"))}</button>` : "",
      gm ? `<select data-qj-field-sel="status" aria-label="${esc(L("BUXA.Jr.Q.StatusLabel"))}">${QUEST_STATUS.map((s) => opt(s, L(`BUXA.Jr.Q.Status.${s}`), s === q.status)).join("")}</select>` : "",
      gm && q.status === "done" && !q.given && rewardsToGive(raw).length ? `<button type="button" class="bxf-qj__accept" data-qj-give>${esc(L("BUXA.Jr.Q.Give"))}</button>` : ""
    ].join("");
    const who = gm && q.accepted.length ? `<span class="bxf-qj__who">${esc(F("BUXA.Jr.Q.AcceptedBy", { names: q.accepted.map((id) => env.game.users.get(id)?.name ?? "?").join(", ") }))}</span>` : "";
    const stamp = accepted || (gm && q.accepted.length) ? `<span class="bxf-qj__stamp${codex.questFresh === entry.id ? " is-fresh" : ""}">${esc(L(q.status === "done" ? "BUXA.Jr.Q.StampDone" : q.status === "failed" ? "BUXA.Jr.Q.StampFailed" : "BUXA.Jr.Q.StampAccepted"))}</span>` : "";
    codex.questFresh = null;
    const html = `<div class="bxf-qj" style="--q: var(--bxf-rarity-${q.rarity}-name)">
<div class="bxf-qj__head">${q.img ? `<img src="${esc(q.img)}" alt="">` : ""}<div><span class="bxf-qj__meta">${esc(L(`BUXA.Rarity.${q.rarity}`))} ${esc(L("BUXA.Jr.Q.Quest"))}${q.level ? ` · ${esc(F("BUXA.Jr.Q.LevelN", { n: q.level }))}` : ""}</span>${q.giver ? `<span class="bxf-qj__giver">${esc(F("BUXA.Jr.Q.GivenBy", { name: q.giver }))}</span>` : ""}${status}</div></div>
${editing ? editHtml(raw) : `${q.text ? `<p class="bxf-qj__text">${esc(q.text)}</p>` : ""}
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
      if (b("[data-qj-edit]")) { codex.questEditing = codex.questEditing === entry.id ? null : entry.id; return codex.render(); }
      if (b("[data-qj-give]")) return give(entry, q).then(() => commit({ ...q, given: true }));
      if (b("[data-qj-img]")) {
        const FP = env.foundry.applications.apps.FilePicker.implementation;
        return new FP({ type: "image", callback: (src) => commit(questEdit(q, { kind: "field", field: "img", value: src })) }).render(true);
      }
      const sg = b("[data-qj-field]");
      if (sg) return commit(questEdit(q, { kind: "field", field: sg.dataset.qjField, value: sg.dataset.value }));
      const add = b("[data-qj-add]");
      if (add) return commit(questEdit(q, { kind: "add", list: add.dataset.qjAdd, id: env.foundry.utils.randomID() }));
      const row = b("[data-qj-row]");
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
      if (fs) return commit(questEdit(q, { kind: "field", field: fs.dataset.qjFieldSel ?? fs.dataset.qjFieldIn, value: fs.value }));
      const set = e.target.closest("[data-qj-set]");
      const row = e.target.closest("[data-qj-row]");
      if (!set || !row) return undefined;
      const k = set.dataset.qjSet;
      const v = k === "need" || k === "amount" ? Math.max(1, Math.floor(Number(set.value) || 1)) : set.value;
      return commit(questEdit(q, { kind: "set", list: row.dataset.qjRow, id: row.dataset.id, patch: { [k]: v } }));
    });
  }

  /** GM: the known rewards go to each player who accepted (their character), coins as one stack of that coin. */
  async function give(entry, q) {
    const users = q.acceptBy === "party" ? env.game.users.filter((u) => !u.isGM && u.character) : q.accepted.map((id) => env.game.users.get(id)).filter((u) => u?.character);
    for (const u of users) {
      const data = [];
      const econ = readEconomy(env.game.settings.get(MODULE_ID, "economy"));
      const add = {};
      for (const r of rewardsToGive(q)) {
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
