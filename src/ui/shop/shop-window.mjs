import { cleanRarity } from "../../core/rarity.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { readEconomy, readWallet, activeCurrencies, coinWorth } from "../../core/economy/economy.mjs";
import { entryCost, timesCost, costsChanged } from "../../core/economy/button-shop.mjs";
import { openPicker } from "../base/doc-picker.mjs";
import { openItemMenu, closeItemMenu } from "../base/item-menu.mjs";
import { wireItemTooltip } from "../base/item-tooltip.mjs";
import { makeSortable } from "../base/sortable.mjs";
import { confirmGlow, refuse } from "../base/feedback.mjs";
import { holdItem } from "../base/held-items.mjs";
import { find, numberOf } from "../base/kit.mjs";
import { notices } from "../base/notices.mjs";
import { patch } from "../base/patch.mjs";
import { addItemPort } from "../../services/item-ports.mjs";
import { frontHtml, setupHtml, barHtml, shown } from "./shop-view.mjs";
import { openPriceEditor, closePriceEditor, askStock } from "./price-editor.mjs";

/**
 * The shop behind a Shop map button (board 123 A): the storefront everybody sees and, for the GM, a Setup tab. Every
 * change on the scene, the buyer or the economy redraws it in place (ui/base/patch), so nobody reopens anything.
 * GM right-click: an item (change price, restock, lock, hide, duplicate, remove) or the empty space (whole shop).
 * deps: { env, service (services/button-shop), myActor(), getEconomy(), infoHtml(item) → HTML, applications, BuxaAppMixin }
 */
export function setupShopWindow({ env, service, myActor, getEconomy, infoHtml, applications, BuxaAppMixin }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const idOf = (sceneId, buttonId) => `bxf-shop-${sceneId}-${buttonId}`;
  const thing = (uuid) => {
    const d = env.foundry.utils.fromUuidSync?.(uuid);
    return d ? { name: d.name, img: d.img, rarity: cleanRarity(d.flags?.[MODULE_ID]?.item?.rarity, "common") } : null;
  };
  /** The characters a discount can be for: the sheet linked to each player (no token needed). → [{ id, name, player }] */
  function people() {
    const out = [];
    for (const u of env.game.users ?? []) {
      if (u.isGM) continue;
      const a = env.game.actors?.find((x) => (x._source?.flags?.[MODULE_ID]?.linkedUsers ?? []).includes(u.id)) ?? u.character;
      if (a && !out.some((x) => x.id === a.id)) out.push({ id: a.id, name: a.name, player: u.name });
    }
    return out;
  }

  const droppedItem = (e) => { try { const d = JSON.parse(e.dataTransfer.getData("text/plain")); return d?.type === "Item" ? d.uuid : null; } catch { return null; } };
  class ShopWindow extends BuxaAppMixin(applications.api.ApplicationV2) {
    static DEFAULT_OPTIONS = { classes: ["bxf", "bxf-shop"], window: { resizable: true }, position: { width: 900, height: 620 } };
    constructor(options) {
      super(options);
      this.at = { sceneId: options.sceneId, buttonId: options.buttonId };
      this.view = { tab: "front", query: "", sel: null, qty: 1, note: "", busy: false, info: "" };
      this.prices = {};
    }
    get scene() { return env.game.scenes.get(this.at.sceneId); }
    get title() { return service.buttonOf(this.scene, this.at.buttonId)?.name ?? L("BUXA.BShop.Shop"); }
    get actor() { return myActor() ?? null; }
    edit(op) {
      return service.edit({ ...this.at, op }).then((r) => { if (!r.ok) notices.warn(L(`BUXA.BShop.Why.${r.reason}`)); return r; });
    }

    model() {
      const shop = service.read(this.scene, this.at.buttonId);
      const econ = readEconomy(getEconomy());
      const actor = this.actor;
      const gm = env.game.user.isGM;
      const m = { ...this.view, tab: gm ? this.view.tab : "front", gm, shop, econ, actorId: actor?.id ?? null, thing, L, F, held: (uuid) => (actor ? service.holds(actor, uuid) : 0), person: (id) => env.game.actors?.get(id)?.name ?? "?", people: people() };
      const numbers = econ.mode !== "items" ? readWallet(actor?._source?.flags?.[MODULE_ID]?.wallet) : {};
      const looks = activeCurrencies(econ).map((c) => `${c.img}|${c.color}`);
      m.alike = new Set(looks).size < looks.length;
      m.wallet = actor ? activeCurrencies(econ).map((c) => ({ ...c, n: (numbers[c.id] ?? 0) + (econ.mode !== "numbers" && c.item ? coinWorth(c, service.holds(actor, c.item)) : 0) })) : [];
      // What each item costs this buyer now: a price that moved starts the quantity again, only for whoever it moved for.
      const now = Object.fromEntries(shop.items.map((e) => [e.id, entryCost(econ, shop, e, m.actorId).cost]));
      if (this.pricedFor === m.actorId && this.view.sel && costsChanged(this.prices, now).includes(this.view.sel)) Object.assign(this.view, { qty: 1, note: L("BUXA.BShop.PriceChanged") });
      this.prices = now;
      this.pricedFor = m.actorId;
      const list = shown(m);
      if (!list.some((e) => e.id === this.view.sel)) Object.assign(this.view, { sel: list[0]?.id ?? null, qty: 1, note: "" });
      const e = shop.items.find((x) => x.id === this.view.sel);
      if (e?.stock) this.view.qty = Math.min(this.view.qty, e.stock);
      Object.assign(m, { sel: this.view.sel, qty: this.view.qty, note: this.view.note, info: this.view.infoOf === e?.uuid ? this.view.info : "" });
      const cost = e ? now[e.id] : null;
      m.quote = actor && cost ? ((cost.base ?? cost.amount) > 0 ? service.quote(actor, { ...timesCost(cost, m.qty) }, { exact: !shop.auto }) : { ok: true, pays: [], back: [] }) : null;
      if (e && this.view.infoOf !== e.uuid) this.#info(e.uuid);
      return m;
    }
    async #info(uuid) {
      this.view.infoOf = uuid;
      this.view.info = "";
      const item = await env.foundry.utils.fromUuid(uuid);
      const html = item ? await infoHtml(item) : `<p>${L("BUXA.BShop.ItemGone")}</p>`;
      if (this.view.infoOf === uuid) { this.view.info = html; this.draw(); }
    }

    /** Tabs, search and wallet sit in the window's own header. */
    #frame(content) {
      content.classList.add("bxf-k");
      this.bar = content.ownerDocument.createElement("div");
      this.bar.className = "bxf-shop__bar bxf-k";
      this.element.querySelector(".window-title").after(this.bar);
      // The header drags the window: not from its own controls.
      this.bar.addEventListener("pointerdown", (e) => { if (e.target.closest("button, input, label")) e.stopPropagation(); });
    }
    async _renderHTML() { return null; }
    _replaceHTML() { this.draw(); }
    draw() {
      const content = this.element?.querySelector(".window-content");
      if (!content) return;
      if (!this.bar) this.#frame(content);
      const m = this.model();
      this.element.querySelector(".window-title").textContent = this.title;
      patch(this.bar, barHtml(m));
      const page = m.tab === "setup" ? setupHtml(m) : frontHtml(m);
      const first = !content.firstElementChild;
      patch(content, `<div class="bxf-shop__page" data-key="${m.tab}">${page}</div>`);
      if (this.drawn !== m.tab && !first) content.firstElementChild.animate?.([{ opacity: 0, transform: `translateX(${m.tab === "setup" ? 8 : -8}px)` }, { opacity: 1, transform: "none" }], { duration: 200, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
      this.drawn = m.tab;
      // Search shows only when there is more than the window can hold (or a search is on).
      const box = this.bar.querySelector('[data-key="find"]');
      if (!box.firstChild) box.innerHTML = find("", L("BUXA.BShop.Search"));
      const cards = content.querySelector(".bxf-shop__cards");
      box.hidden = !(cards && (this.view.query || cards.scrollHeight > cards.clientHeight + 4));
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const on = (type, fn) => this.bxfScope.listen(this.element, type, fn);
      on("click", (e) => this.#click(e));
      on("contextmenu", (e) => this.#menu(e));
      on("dragstart", (e) => this.#lift(e));
      on("dragover", (e) => { if (env.game.user.isGM) e.preventDefault(); });
      on("drop", (e) => { const uuid = droppedItem(e); if (uuid && env.game.user.isGM) this.#stock([{ uuid }]); });
      on("input", (e) => { if (e.target.matches("[data-find]")) { this.view.query = e.target.value.trim(); this.draw(); } });
      on("change", (e) => this.#typed(e.target));
      on("keydown", (e) => { if (e.key === "Enter" && e.target.matches("[data-num]")) e.target.blur(); });
      wireItemTooltip(this.element, { scope: this.bxfScope, selector: ".bxf-shop__card", delay: 450, build: async (el) => { const item = await env.foundry.utils.fromUuid(el.dataset.uuid); return item ? infoHtml(item) : null; } });
      makeSortable(this.element, { scope: this.bxfScope, list: ".bxf-shop__rows", item: ".bxf-shop__row", handle: ".bxf-shop__grip", idOf: (el) => el.dataset.id,
        onDrop: (ids) => { const was = service.read(this.scene, this.at.buttonId).items.map((x) => x.id); const i = ids.findIndex((x, n) => x !== was[n]); const moved = ids[i] === was[i + 1] ? was[i] : ids[i]; this.edit({ kind: "move", id: moved, to: ids.indexOf(moved) }); } });
      const mine = (doc2) => { const a = this.actor; return a && (doc2 === a || doc2?.parent === a); };
      const hooks = [["updateScene", (s) => { if (s.id === this.at.sceneId) this.follow(); }], ["updateActor", (a) => { if (mine(a)) this.draw(); }], ["controlToken", () => this.draw()], ["deleteScene", (s) => { if (s.id === this.at.sceneId) this.close(); }],
        ...["createItem", "updateItem", "deleteItem"].map((h) => [h, (i) => { if (mine(i) || !i.parent) { if (!i.parent && i.uuid === this.view.infoOf) this.view.infoOf = null; this.draw(); } }]),
        ["updateSetting", (s) => { if (s.key === `${MODULE_ID}.economy`) this.draw(); }]];
      for (const [name, fn] of hooks) { const id = env.Hooks.on(name, fn); this.bxfScope.add(() => env.Hooks.off(name, id)); }
    }
    /** The scene changed: the button may be gone, or be something else now. */
    follow() { if (service.buttonOf(this.scene, this.at.buttonId)) this.draw(); else this.close(); }
    _onClose(options) { this.bar = null; this.drawn = null; closeItemMenu(); closePriceEditor(); super._onClose(options); }

    #entry(el) { const id = el.closest?.("[data-entry]")?.dataset.entry; return id ? service.read(this.scene, this.at.buttonId).items.find((e) => e.id === id) ?? null : null; }
    async #click(e) {
      const by = e.target.closest?.("[data-step]");
      if (by) { const input = by.parentElement.querySelector("[data-num]"); const n = numberOf(input, Number(by.dataset.by)); if (n !== null) { input.value = n; this.#typed(input); } return; }
      if (e.target.closest?.('[data-flip="auto"]')) { this.edit({ kind: "auto", value: e.target.closest("[data-flip]").getAttribute("aria-checked") !== "true" }); return; }
      const el = e.target.closest?.("[data-act]");
      if (!el) return;
      const entry = this.#entry(el);
      switch (el.dataset.act) {
        case "tab": closePriceEditor(); this.view.tab = el.dataset.value; this.draw(); break;
        case "pick": Object.assign(this.view, { sel: entry.id, qty: 1, note: "" }); this.draw(); break;
        case "buy": await this.#buy(el); break;
        case "add": await this.#add(); break;
        case "remove": this.edit({ kind: "remove", id: entry.id }); break;
        case "endless": this.edit({ kind: "set", id: entry.id, patch: { stock: entry.stock === null ? 1 : null } }); break;
        case "money": await this.#money(entry, el); break;
        case "unchange": this.edit({ kind: "unchange", id: el.dataset.id }); break;
        case "endhere": for (const c of service.read(this.scene, this.at.buttonId).changes.filter((x) => x.item === el.dataset.id && x.until === "close")) await this.edit({ kind: "unchange", id: c.id }); break;
        default:
      }
    }
    #typed(input) {
      const kind = input.dataset?.num;
      if (!kind) return;
      const n = numberOf(input);
      if (kind === "qty") { this.view.qty = n ?? 1; this.view.note = ""; input.value = this.view.qty; this.draw(); return; }
      const entry = this.#entry(input);
      if (!entry) return;
      if (kind === "stock") this.edit({ kind: "set", id: entry.id, patch: { stock: n } });
      if (kind === "price") {
        const money = entry.price ?? { mode: "economy", coin: this.#mainCoin() };
        this.edit({ kind: "set", id: entry.id, patch: { price: n && (money.coin || money.uuid) ? { ...money, amount: n } : null } });
      }
    }
    /** New prices start in the currency this shop already uses, else the world's most valuable one. */
    #mainCoin() {
      const used = service.read(this.scene, this.at.buttonId).items.findLast((e) => e.price?.mode === "economy")?.price.coin;
      return used ?? activeCurrencies(readEconomy(getEconomy())).at(-1)?.id ?? "";
    }
    async #money(entry, el) {
      const cur = activeCurrencies(readEconomy(getEconomy()));
      const pick = await openItemMenu({ doc: env.document, anchor: el, title: L("BUXA.BShop.PaidWith"), entries: [...cur.map((c) => ({ key: c.id, label: c.name })), cur.length ? "-" : null, { key: "*item", label: L("BUXA.BShop.OtherItem") }] });
      if (!pick) return;
      const amount = entry.price?.amount ?? 1;
      if (pick !== "*item") { this.edit({ kind: "set", id: entry.id, patch: { price: { amount, mode: "economy", coin: pick } } }); return; }
      const got = await openPicker({ tab: "items" });
      if (got) this.edit({ kind: "set", id: entry.id, patch: { price: { amount, mode: "item", uuid: got[0].uuid } } });
    }
    async #add() {
      const got = (await openPicker({ tab: "items", multi: true }))?.filter((p) => p.doc === "Item");
      if (got?.length) await this.#stock(got);
    }
    async #stock(got) {
      const items = got.map(({ uuid }) => ({ id: env.foundry.utils.randomID(), uuid, ...(thing(uuid) ?? {}), price: null, stock: 1 }));
      await this.edit({ kind: "add", items });
      if (this.view.tab !== "setup") { this.view.tab = "setup"; this.draw(); }
    }

    /** Things let go on the shop: for sale here (the GM's own list; the item itself stays where it is). */
    get port() { return env.game.user.isGM ? { el: this.element, put: (item) => { this.#stock([{ uuid: item._source.flags?.[MODULE_ID]?.origin ?? item.uuid }]); return false; } } : null; }
    #lift(e) {
      const card = e.target.closest?.(".bxf-shop__card[data-entry]"), entry = card && this.#entry(card);
      if (!entry) return;
      const img = card.querySelector("img");
      e.dataTransfer.setData("text/plain", JSON.stringify({ type: "BuxaHeld" }));
      e.dataTransfer.effectAllowed = "all";
      if (img) e.dataTransfer.setDragImage(img, img.clientWidth / 2, img.clientHeight / 2);
      const max = this.view.sel === entry.id ? this.view.qty : 1;
      // Dragged to the buyer: bought, at the price on its card. Anyone else has to come and buy it themselves.
      holdItem({ max, inside: this.element, actorsOnly: true, take: async (actor) => {
        if (actor !== this.actor) { notices.warn(F("BUXA.BShop.OnlyBuyer", { actor: this.actor?.name ?? "" })); return null; }
        if (this.view.sel !== entry.id) { Object.assign(this.view, { sel: entry.id, qty: 1, note: "" }); this.draw(); }
        const go = this.element.querySelector(".bxf-shop__go");
        if (go && !go.disabled) return this.#buy(go);
        refuse(this.element.querySelector(`.bxf-shop__card[data-entry="${entry.id}"]`));
        return null;
      } });
    }

    async #buy(el) {
      const actor = this.actor;
      const { sel, qty } = this.view;
      if (!actor || !sel || this.view.busy) return null;
      this.view.busy = true;
      this.view.note = "";
      el.disabled = true;
      const res = await service.take({ ...this.at, entryId: sel, actorUuid: actor.uuid, quantity: qty, cost: this.prices[sel] });
      this.view.busy = false;
      if (res.ok) {
        this.view.qty = 1;
        notices.info(F("BUXA.BShop.Bought", { actor: res.actorName, name: res.quantity > 1 ? `${res.quantity} ${res.name}` : res.name }));
      } else if (res.reason === "price-changed") Object.assign(this.view, { qty: 1, note: L("BUXA.BShop.PriceChanged") });
      else if (res.reason !== "inventory-full") this.view.note = L(`BUXA.BShop.Why.${res.reason}`);
      if (!this.element) return res;
      this.draw();
      if (res.ok) confirmGlow(this.element.querySelector(`.bxf-shop__card[data-entry="${sel}"]`), "var(--bxf-valid)");
      else refuse(this.element.querySelector(".bxf-shop__go"));
      if (res.reason === "inventory-full") await env.foundry.applications.api.DialogV2.prompt({ classes: ["bxf", "bxf-dialog"], window: { title: L("BUXA.BShop.FullTitle") }, content: `<p>${L("BUXA.BShop.FullText")}</p>`, ok: { label: L("BUXA.BShop.Ok") }, rejectClose: false });
      return res;
    }

    async #menu(e) {
      if (!env.game.user.isGM || this.view.tab !== "front" && !e.target.closest(".bxf-shop__row") || !e.target.closest(".bxf-shop__cards, .bxf-shop__row, .bxf-shop__whole")) return;
      e.preventDefault();
      e.stopPropagation();
      const entry = this.#entry(e.target);
      const spot = { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY };
      const price = (item) => openPriceEditor({ env, at: spot, item, model: () => this.model(), save: (change) => this.edit({ kind: "change", change }), end: (id) => this.edit({ kind: "unchange", id }) });
      if (!entry) {
        const pick = await openItemMenu({ doc: env.document, anchor: spot, title: L("BUXA.BShop.Whole"), entries: [{ key: "price", label: L("BUXA.BShop.ChangePrice") }, { key: "add", label: L("BUXA.BShop.AddDots") }] });
        if (pick === "price") price("*");
        if (pick === "add") this.#add();
        return;
      }
      const pick = await openItemMenu({ doc: env.document, anchor: spot, title: thing(entry.uuid)?.name ?? entry.name, color: `var(--bxf-rarity-${entry.rarity})`, entries: [
        { key: "price", label: L("BUXA.BShop.ChangePrice") }, { key: "stock", label: L("BUXA.BShop.Restock") }, { key: "locked", label: L(entry.locked ? "BUXA.BShop.Unlock" : "BUXA.BShop.Lock") },
        { key: "hidden", label: L(entry.hidden ? "BUXA.BShop.Show" : "BUXA.BShop.Hide") }, { key: "duplicate", label: L("BUXA.BShop.Duplicate") }, { key: "remove", label: L("BUXA.BShop.Remove"), danger: true }] });
      if (pick === "price") price(entry.id);
      if (pick === "stock") { const n = await askStock({ env, at: spot, value: entry.stock, L }); if (n !== undefined) this.edit({ kind: "set", id: entry.id, patch: { stock: n } }); }
      if (pick === "locked" || pick === "hidden") this.edit({ kind: "set", id: entry.id, patch: { [pick]: !entry[pick] } });
      if (pick === "duplicate") this.edit({ kind: "duplicate", id: entry.id, newId: env.foundry.utils.randomID() });
      if (pick === "remove") this.edit({ kind: "remove", id: entry.id });
    }
  }

  addItemPort((el) => env.foundry.applications.instances.get(el.closest(".application.bxf-shop")?.id)?.port ?? null);

  return {
    /** tab "setup" opens the GM's page. */
    open(scene, buttonId, { tab = null } = {}) {
      const id = idOf(scene.id, buttonId);
      const app = env.foundry.applications.instances.get(id) ?? new ShopWindow({ id, sceneId: scene.id, buttonId });
      if (tab) app.view.tab = tab;
      else if (env.game.user.isGM && !app.rendered && !service.read(scene, buttonId).items.length) app.view.tab = "setup";
      return app.rendered ? (app.draw(), app.bringToFront?.(), app) : app.render({ force: true });
    },
    drop: (scene, buttonId) => service.edit({ sceneId: scene.id, buttonId, op: { kind: "drop" } })
  };
}
