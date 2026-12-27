import { esc } from "../../core/html.mjs";
import { cleanRarity } from "../../core/rarity.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { activeCurrencies } from "../../core/economy/economy.mjs";
import { moveProblem } from "../../core/city/needs.mjs";
import { yieldOf } from "../../core/city/yields.mjs";
import { newPart } from "../../core/city/parts.mjs";
import { nextKind } from "../../core/city/build.mjs";
import { isEquippedSource } from "../../core/equipment/equip-mark.mjs";
import { btn, cross, flip, seg, step } from "../base/kit.mjs";
import { confirmGlow, refuse } from "../base/feedback.mjs";
import { floatAsk, floatPick } from "../base/float-ask.mjs";
import { floatBox, floatMenu, pointAt } from "../base/float.mjs";
import { notices } from "../base/notices.mjs";
import { holdItem } from "../base/held-items.mjs";
import { openPicker } from "../base/doc-picker.mjs";
import { patch } from "../base/patch.mjs";
import { passHtml } from "./economy-view.mjs";

/**
 * What the city's buttons, right-clicks and drags do. Everything that changes the city is one request to the GM
 * (services/city); a refusal says why where it was asked.
 */
const PERSON = "BuxaCityPerson";
const STOCK = "BuxaCityStock";

export function createCityActs({ env, app, cities, card, myActor }) {
  const say = (key) => env.game.i18n.localize(`BUXA.City.${key}`);
  const m = () => app.m;
  const doc = () => app.document;
  const newId = () => env.foundry.utils.randomID();
  const rect = (el) => el.getBoundingClientRect();
  const why = (reason) => { for (const k of [`BUXA.City.Why.${reason}`, `BUXA.BShop.Why.${reason}`, `BUXA.Loot.Why.${reason}`]) if (env.game.i18n.has(k)) return env.game.i18n.localize(k); return env.game.i18n.localize("BUXA.City.Why.write-failed"); };

  /** One request; while it runs the buttons that could repeat it are off. */
  async function ask(op, payload = {}, from = null) {
    app.show({ busy: true });
    const me = myActor();
    const r = await cities[op]({ cityUuid: doc().uuid, ...(me ? { actorUuid: me.uuid } : {}), ...payload }).catch((error) => { console.error("Buxa | city", error); return { ok: false, reason: "write-failed" }; });
    app.show({ busy: false });
    if (!r.ok) { notices.warn(why(r.reason)); if (from?.isConnected) refuse(from); } else if (from?.isConnected) confirmGlow(from);
    return r;
  }

  /** The things a character can give: its own items, not what it wears, not its skills. */
  function bagOf(actor) {
    return [...actor.items].filter((i) => { const f = i._source.flags?.[MODULE_ID]; return f?.item && (f.item.kind ?? "item") === "item" && !f.granted && !isEquippedSource(i._source); })
      .map((i) => ({ id: i.id, doc: i, name: i.name, img: i.img, qty: i._source.system?.quantity ?? 1, rarity: cleanRarity(i._source.flags[MODULE_ID].item.rarity, "common") })).filter((i) => i.qty > 0).sort((a, b) => a.name.localeCompare(b.name));
  }

  /** "How many?" with its button. max: what can be asked for. */
  function askN(at, title, max, go, done, { value = max, min = 1, dec = false, more = "" } = {}) {
    const box = floatBox({ env, at, label: title, kind: "bxf-float is-ask" });
    box.el.innerHTML = `<header><b>${esc(title)}</b>${cross("close", say("Close"))}</header><form class="bxf-city-n">${step("n", value, { min, max, label: say("Amount") })}${btn("go", go, { kind: "is-go" })}</form>${more}`;
    const input = box.el.querySelector("[data-num]");
    const read = (by = 0) => { const n = Number(String(input.value).replace(",", ".")); if (!Number.isFinite(n)) return null; return Math.min(max, Math.max(min, (dec ? Math.round(n * 100) / 100 : Math.round(n)) + by)); };
    const finish = () => { const n = read(); if (n === null) return refuse(input); box.close(); done(n); return undefined; };
    box.el.addEventListener("submit", (e) => { e.preventDefault(); finish(); });
    box.el.addEventListener("click", (e) => {
      const s = e.target.closest("[data-step]");
      if (s) { const n = read(Number(s.dataset.by)); if (n !== null) input.value = String(n); return; }
      const a = e.target.closest("[data-act]");
      if (a?.dataset.act === "close") box.close();
      else if (a?.dataset.act === "go") { e.preventDefault(); finish(); } else if (a) { box.close(); a.dataset.run && extra[a.dataset.run]?.(at); }
    });
    box.place();
    input.focus();
    input.select();
    return box;
  }
  const extra = {};

  // ── People ──────────────────────────────────────────────────────────────────────────────────
  const person = (id) => m().city.people.find((p) => p.id === id);
  const actorOf = (uuid) => env.foundry.utils.fromUuidSync?.(uuid);
  const openCard = (id) => { const p = person(id); if (p) card.open(p.uuid); };

  async function personTip(id) {
    const p = person(id);
    if (!p) return null;
    const { w, ctx, city } = m();
    const g = m().town.find((x) => x.id === p.group);
    const makes = p.dead || p.off ? [] : (g?.parts.makes?.rows ?? []).filter((r) => r.what && r.how === "person").map((r) => ({ r, n: yieldOf(r, p, ctx) }));
    const lines = [...makes.map(({ r, n }) => (r.skill && ctx.level(p.uuid, r.skill) < r.min ? `<li class="bxf-city__fact is-bad"><span>${esc(w.F("TooLow", { skill: w.h.skill(r.skill), n: r.min }))}</span></li>` : `<li class="bxf-city__fact is-good">${w.amount(r.what, n, { sign: true, tone: "good" })} <span>${esc(w.period(r.every))}${p.qty > 1 ? ` ${esc(w.L("EachOne"))}` : ""}</span></li>`)), p.times !== 1 ? `<li class="bxf-city__fact"><span>${esc(w.F("EatsTimes", { n: w.fmt(p.times) }))}</span></li>` : ""].join("");
    void city;
    return card.tip(p.uuid, { name: m().look(p).name, img: m().look(p).img, more: lines ? `<ul class="bxf-city__facts">${lines}</ul>` : "" });
  }

  function move(id, group, at, from) {
    const p = person(id);
    if (!p || p.group === group) return;
    const { w, city, ctx, gm } = m();
    const no = moveProblem(city, id, group, ctx, { gm, qty: 1 });
    if (no) { notices.warn(no.reason === "needs" ? w.F("CannotEnter", { name: m().look(p).name, needs: w.h.needs(no.needs) }) : why(no.reason)); if (from) refuse(from); return; }
    if (p.qty === 1) { ask("move", { personId: id, group }, from); return; }
    const max = city.groups.find((g) => g.id === group) ? m().town.find((g) => g.id === group)?.parts.people?.max ?? 0 : 0;
    const room = max ? Math.min(p.qty, max - city.people.filter((x) => x.group === group && !x.dead).reduce((s, x) => s + x.qty, 0)) : p.qty;
    askN(at, m().look(p).name, room, w.L("Move"), (quantity) => ask("move", { personId: id, group, quantity }, from));
  }

  /** Who came out of the picker: one by one named or a crowd, then all at once into the group. */
  function addBox(at, group, uuids) {
    const { w } = m();
    const list = uuids.map((uuid) => { const a = actorOf(uuid); return a ? { id: newId(), uuid, name: a.name, img: a.img, named: a.type === "character" || a.prototypeToken?.actorLink === true, qty: 1 } : null; }).filter(Boolean);
    if (!list.length) return;
    const box = floatBox({ env, at, label: w.L("AddPeople"), kind: "bxf-float is-people" });
    const draw = () => patch(box.el, `<header data-key="h"><b>${esc(w.L("AddPeople"))}</b>${cross("close", w.L("Close"))}</header><div class="bxf-city-add" data-key="l">${list.map((p) => `<div class="bxf-city__lrow" data-key="${p.id}"><span class="bxf-city__who">${w.pic(p.img)}${esc(p.name)}</span>${seg(`named:${p.id}`, [["yes", w.L("Named")], ["no", w.L("Placeholder")]], p.named ? "yes" : "no", { label: p.name })}${p.named ? "<span></span>" : step(`qty:${p.id}`, p.qty, { min: 1, max: 99999, label: w.L("Amount") })}</div>`).join("")}</div>${btn("go", w.L("Add"), { kind: "is-go" })}`);
    draw();
    const at2 = (name) => list.find((p) => p.id === name.split(":")[1]);
    const qty = (input, by = 0) => { const p = at2(input.dataset.num); const n = Math.round(Number(input.value)) + by; if (Number.isFinite(n)) p.qty = Math.min(99999, Math.max(1, n)); };
    box.el.addEventListener("change", (e) => { if (e.target.matches("[data-num]")) { qty(e.target); draw(); } });
    box.el.addEventListener("click", async (e) => {
      const s = e.target.closest("[data-set]");
      if (s) { at2(s.dataset.set).named = s.dataset.value === "yes"; draw(); return; }
      const st = e.target.closest("[data-step]");
      if (st) { qty(st.parentElement.querySelector("[data-num]"), Number(st.dataset.by)); draw(); return; }
      const a = e.target.closest("[data-act]")?.dataset.act;
      if (a === "close") box.close();
      if (a !== "go") return;
      box.close();
      const r = await ask("edit", { op: { do: "people", group, entries: list } });
      if (r.ok && r.refused?.length) notices.warn(w.F("AlreadyHere", { names: r.refused.join(", ") }));
      if (r.ok && r.short?.length) notices.info?.(w.F("BelowNeeds", { names: r.short.join(", ") }));
    });
    box.place();
  }

  // ── Warehouse ───────────────────────────────────────────────────────────────────────────────
  const canPut = (id) => { const g = m().stores.find((x) => x.id === id); return Boolean(g) && (m().gm || (g.parts.doors?.put ?? "players") === "players"); };
  const line = (id) => m().lines.find((l) => l.id === id);

  function openStock(id, at) {
    const l = line(id);
    const { w, me, gm } = m();
    if (!l) return;
    const max = Math.floor(l.n);
    if (me && max >= 1 && (gm || m().canTake(l))) askN(at, l.name, max, w.F("TakeFor", { name: me.name }), (quantity) => ask("withdraw", { itemId: id, quantity }), { value: 1 });
    else if (gm) setStock(id, at);
    else notices.warn(w.L(l.n < 1 ? "NoneToTake" : me ? "Why.gm-only" : "Why.no-character"));
  }
  const setStock = (id, at) => { const l = line(id); if (l) askN(at, l.name, 1e9, m().w.L("Set"), (n) => ask("set", { itemId: id, n }), { value: l.n, min: -1e9, dec: true }); };

  function createItems(at, store, uuids) {
    const { w } = m();
    const things = uuids.map((uuid) => { const d = actorOf(uuid); return d ? { kind: "item", uuid, name: d.name, img: d.img, type: d.type } : null; }).filter(Boolean);
    if (!things.length) return;
    askN(at, things.length === 1 ? things[0].name : w.F("NItems", { n: things.length }), 1e9, w.L("Add"), async (n) => { for (const thing of things) await ask("set", { thing, n, store }); }, { value: 1, dec: true, min: 0.01 });
  }
  function coins(at, way) {
    const { w, econ, me } = m();
    const list = activeCurrencies(econ);
    const go = (coin) => askN(at, coin.name, 1e9, w.L(way === "in" ? "PutIn" : "TakeOut"), (amount) => ask("money", { way, coin: coin.id, amount }), { value: 1 });
    if (!me) return;
    if (list.length === 1) { go(list[0]); return; }
    floatPick({ env, at, title: w.L(way === "in" ? "PutIn" : "TakeOut"), find: w.L("FindItem"), close: w.L("Close"), items: list.map((c) => ({ id: c.id, name: c.name, img: c.img })), pick: (id) => go(list.find((c) => c.id === id)) });
  }

  // ── Time ────────────────────────────────────────────────────────────────────────────────────
  function passBox(at) {
    let days = 1;
    const { w } = m();
    const box = floatBox({ env, at, label: w.L("PassTime"), kind: "bxf-float is-pass" });
    const draw = () => { patch(box.el, `<header data-key="h"><b>${esc(w.L("PassTime"))}</b>${cross("close", w.L("Close"))}</header><div data-key="b" class="bxf-city-pass">${passHtml(w, days, cities.preview(doc(), days))}</div>`); box.place(); };
    const typed = (input, by = 0) => { const n = Math.round(Number(input.value)) + by; if (Number.isFinite(n)) days = Math.min(3650, Math.max(1, n)); draw(); };
    draw();
    box.el.addEventListener("change", (e) => { if (e.target.matches("[data-num]")) typed(e.target); });
    box.el.addEventListener("click", async (e) => {
      const s = e.target.closest("[data-set]");
      const st = e.target.closest("[data-step]");
      const a = e.target.closest("[data-act]")?.dataset.act;
      if (s) { days = Number(s.dataset.value); draw(); }
      if (st) typed(st.parentElement.querySelector("[data-num]"), Number(st.dataset.by));
      if (a === "close") box.close();
      if (a === "pass-go") { box.close(); await ask("pass", { days }); }
    });
  }

  // ── The buttons ─────────────────────────────────────────────────────────────────────────────
  const RUN = {
    pass: (b) => passBox(rect(b)), unpass: (b) => ask("unpass", {}, b),
    build: () => app.show({ build: { from: m().gm ? "free" : "city", name: "" }, deposit: null }),
    upgrade: (b) => app.show({ build: { group: b.dataset.id, kind: nextKind(m().city, b.dataset.id)?.id, from: m().gm ? "free" : "city" }, deposit: null }),
    "build-go": async (b) => { const s = app.view.build; const r = await ask("build", { kindId: b.dataset.id, optionId: b.dataset.option, from: s.from, name: s.name, ...(s.group ? { groupId: s.group } : {}) }, b); if (r.ok) { app.show({ build: null }); notices.info?.(m().w.F(s.group ? "Upgraded" : "Built", { name: r.name })); } },
    people: async (b) => { const at = rect(b); const got = await openPicker({ tab: "people", toggle: true }); if (got?.length) addBox(at, b.dataset.id, got.map((g) => g.uuid)); },
    deposit: (b) => app.show({ deposit: { store: b.dataset.id, item: null, n: 1, query: "" }, build: null }),
    "bag-pick": (b) => app.show({ deposit: { ...app.view.deposit, item: b.dataset.id, n: 1 } }),
    "deposit-all": (b) => app.show({ deposit: { ...app.view.deposit, n: Number(b.dataset.n) } }),
    "deposit-go": (b) => { const s = app.view.deposit, from = m().me; const it = bagOf(from).find((i) => i.id === s.item); if (!it) return undefined; const n = Math.min(it.qty, Math.max(1, s.n)); const t = m().canTurn(it.doc, n); return ask("deposit", { actorUuid: from.uuid, itemId: it.id, quantity: n, store: s.store, convert: t?.out > 0 ? { ruleId: t.rule.id, out: t.out } : null }, b); },
    create: async (b) => { const at = rect(b); const got = await openPicker({ tab: "items", toggle: true }); if (got?.length) createItems(at, b.dataset.id, got.map((g) => g.uuid)); },
    "coin-in": (b) => coins(rect(b), "in"), "coin-out": (b) => coins(rect(b), "out"),
    prefer: (b) => ask("choose", { costId: b.dataset.id, optionId: b.dataset.option }, b), boost: (b) => ask("boost", { modId: b.dataset.id }, b),
    post: async (b) => { const box = b.closest(".bxf-city__write"); const area = box.querySelector("[data-note]"); if (!area.value.trim()) return refuse(area); const r = await ask("board", { text: area.value, pin: box.querySelector('[data-flip="note-pin"]').getAttribute("aria-checked") === "true" }); if (r.ok) { area.value = ""; area.dispatchEvent(new env.Event("input", { bubbles: true })); } return undefined; },
    pin: (b) => ask("board", { id: b.dataset.id, set: { pin: !m().log.find((e) => e.id === b.dataset.id)?.pin } }), unlog: (b) => ask("board", { id: b.dataset.id, set: null })
  };
  /** → true when the button was one of these */
  function run(b) {
    const slot = RUN[b.dataset.act];
    if (!slot) return undefined;
    slot(b);
    return true;
  }

  // ── Right-click ─────────────────────────────────────────────────────────────────────────────
  function menu(e) {
    if (e.target.closest("input, textarea")) return;
    const { w, gm, city } = m();
    const at = pointAt(e);
    const slot = e.target.closest("[data-stock]");
    const who = e.target.closest("[data-person]");
    const head = e.target.closest("[data-group-card]");
    const edit = e.target.closest("[data-edit]");
    if (!(slot || who || head || edit)) return;
    e.preventDefault();
    if (edit && gm) { const [k, id] = edit.dataset.edit.split(":"); if (k === "coin") askN(at, activeCurrencies(m().econ).find((c) => c.id === id)?.name ?? "", 1e9, w.L("Set"), (n) => ask("set", { coin: id, n }), { value: m().money[id] ?? 0, min: -1e9, dec: true }); else askN(at, w.L("BaseCap"), 1e6, w.L("Set"), (n) => ask("edit", { op: { do: "city", patch: { cap: n } } }), { value: city.cap, min: 0 }); return; }
    if (slot && gm) { setStock(slot.dataset.stock, at); return; }
    if (who) {
      const p = person(who.dataset.person);
      const set = (patchOf) => ask("edit", { op: { do: "set", in: "people", id: p.id, patch: patchOf } });
      floatMenu({ env, at, title: m().look(p).name, items: [{ act: "card", label: w.L("OpenCard") }, ...(gm ? [{ act: "sheet", label: w.L("OpenSheet") }, { act: "setup", label: w.L("CardSetup") }, "-", ...(p.named ? [] : [{ act: "qty", label: w.L("Amount"), value: String(p.qty) }]), { act: "times", label: w.L("CountsAsPeople"), value: w.fmt(p.times) }, { act: "off", label: w.L(p.off ? "SwitchOn" : "SwitchOff") }, { act: "dead", label: w.L(p.dead ? "BringBack" : "MarkDead") }, "-", { act: "del", label: w.L("RemoveFromCity"), danger: true }] : [])],
        pick: (a) => ({ card: () => openCard(p.id), sheet: () => actorOf(p.uuid)?.sheet?.render({ force: true }), setup: () => card.configure(p.uuid), qty: () => askN(at, m().look(p).name, 99999, w.L("Set"), (n) => set({ qty: n }), { value: p.qty }), times: () => askN(at, w.L("CountsAsPeople"), 1000, w.L("Set"), (n) => set({ times: n }), { value: p.times, min: 0, dec: true }), off: () => set({ off: !p.off }), dead: () => set({ dead: !p.dead }), del: () => ask("edit", { op: { do: "del", in: "people", id: p.id } }) })[a]?.() });
      return;
    }
    if (head && gm) {
      const g = city.groups.find((x) => x.id === head.dataset.groupCard);
      if (!g) return;
      floatMenu({ env, at, title: w.h.group(g.id), items: [{ act: "open", label: w.L("Configure") }, { act: "off", label: w.L(g.off ? "SwitchOn" : "SwitchOff") }, { act: "hidden", label: w.L(g.hidden ? "ShowPlayers" : "HidePlayers") }, "-", { act: "del", label: w.L("Remove"), danger: true }],
        pick: (a) => ({ open: () => app.show({ tab: "config", page: g.side === "store" ? "stores" : "groups", entry: g.id }), del: () => app.config.remove("groups", g.id) })[a]?.() ?? (["off", "hidden"].includes(a) ? ask("edit", { op: { do: "set", in: "groups", id: g.id, patch: { [a]: !g[a] } } }) : undefined) });
    }
  }

  // ── Dragging ────────────────────────────────────────────────────────────────────────────────
  let held = null;
  const dataOf = (e) => { try { return JSON.parse(e.dataTransfer.getData("text/plain")); } catch { return null; } };
  function wireDrag(on) {
    const clear = () => { for (const x of app.element.querySelectorAll(".is-over, .is-no")) x.classList.remove("is-over", "is-no"); };
    on("dragstart", (e) => {
      const p = e.target.closest?.("[data-person]");
      const s = e.target.closest?.("[data-stock]");
      if (!p && !s) return;
      held = p ? { type: PERSON, id: p.dataset.person } : { type: STOCK, id: s.dataset.stock };
      e.dataTransfer.setData("text/plain", JSON.stringify({ ...held, city: doc().uuid }));
      e.dataTransfer.effectAllowed = "move";
      app.element.classList.add("is-dragging");
      if (s) hold(s);
    });
    on("dragend", () => { held = null; clear(); app.element.classList.remove("is-dragging"); });
    const zone = (e) => e.target.closest?.(held?.type === PERSON ? "[data-drop-group]" : held?.type === STOCK ? "[data-drop-store]" : "[data-drop-group], [data-drop-store], [data-drop-thing], [data-drop-line], [data-drop-from]");
    on("dragover", (e) => {
      const z = zone(e);
      if (!z) { clear(); return; }
      e.preventDefault();
      if (z.classList.contains("is-over") || z.classList.contains("is-no")) return;
      clear();
      const no = held?.type === PERSON ? moveProblem(m().city, held.id, z.dataset.dropGroup, m().ctx, { gm: m().gm, qty: 1 }) && person(held.id).group !== z.dataset.dropGroup : false;
      z.classList.add(no ? "is-no" : "is-over");
    });
    on("dragleave", (e) => { if (!app.element.contains(e.relatedTarget)) clear(); });
    on("drop", (e) => {
      const z = zone(e);
      const d = dataOf(e);
      clear();
      if (!z || !d) return;
      e.preventDefault();
      e.stopPropagation();
      const at = pointAt(e);
      if (d.type === PERSON && d.city === doc().uuid) { move(d.id, z.dataset.dropGroup, at, z); return; }
      if (d.type === STOCK && d.city === doc().uuid) { if (line(d.id)?.store !== z.dataset.dropStore) ask("set", { itemId: d.id, store: z.dataset.dropStore }, z); return; }
      if (d.type === "Actor" && m().gm && z.dataset.dropGroup !== undefined && !cities.isCity(actorOf(d.uuid))) { addBox(at, z.dataset.dropGroup, [d.uuid]); return; }
      if (d.type !== "Item" || !d.uuid) return;
      if (z.dataset.dropThing || z.dataset.dropLine || z.dataset.dropFrom) { app.config.dropped(z, d.uuid); return; }
      if (!z.dataset.dropStore) return;
      const it = actorOf(d.uuid);
      const { me, gm } = m();
      if (it?.parent && (it.parent === me || gm) && canPut(z.dataset.dropStore)) deposit(z.dataset.dropStore, it, { x: e.clientX, y: e.clientY });
      else if (gm && !it?.parent) createItems(at, z.dataset.dropStore, [d.uuid]);
      else notices.warn(say("OwnItemsOnly"));
    });
    on("click", (e) => { const s = e.target.closest("[data-stock]"); if (s) openStock(s.dataset.stock, rect(s)); });
  }
  // ── Things in and out by dragging ───────────────────────────────────────────────────────────
  /** Let go on a warehouse: it goes in. A pile asks how many; what the city would turn into something else is shown first. */
  function deposit(store, item, { x, y }) {
    const n = item._source.system?.quantity ?? 1;
    const put = (quantity) => ask("deposit", { actorUuid: item.parent.uuid, itemId: item.id, quantity, store, convert: null });
    if (m().canTurn(item, n)?.out > 0) return depositPanel(store, item);
    return n > 1 ? askN(spot(x, y), item.name, n, m().w.L("Deposit"), put) : put(1);
  }
  const spot = (x, y) => ({ left: x, right: x, top: y, bottom: y, width: 0, height: 0 });
  const depositPanel = (store, item) => { app.show({ tab: "store", build: null, deposit: { store, item: item.id, actor: item.parent.uuid, n: item._source.system?.quantity ?? 1, query: "" } }); app.bringToFront?.(); };
  /** Out of the warehouse, to anywhere an item can be let go. */
  function hold(el) {
    const l = line(el.dataset.stock), max = Math.floor(l?.n ?? 0);
    if (!l || max < 1 || !(m().gm || m().canTake(l))) return;
    holdItem({ max, inside: app.element, ask: (at, then) => askN(at, l.name, max, m().w.L("Take"), then, { value: 1 }), take: (actor, quantity) => ask("withdraw", { itemId: l.id, quantity, actorUuid: actor.uuid }) });
  }
  /** What the place under a dragged item takes (services/item-ports). */
  function portAt(el) {
    const z = el.closest("[data-drop-store]");
    if (z) return canPut(z.dataset.dropStore) && !app.view.deposit ? { el: z, put: (item, at) => { if (item?.parent.isOwner) deposit(z.dataset.dropStore, item, at); return false; } } : null;
    const c = el.closest("[data-drop-thing], [data-drop-line], [data-drop-from]");
    return c && m().gm ? { el: c, put: (item) => { app.config.dropped(c, item._source.flags?.[MODULE_ID]?.origin ?? item.uuid); return false; } } : null;
  }
  void flip; void newPart; void floatAsk;
  return { portAt, ask, askN, run, menu, wireDrag, openCard, personTip, bagOf, newId };
}
