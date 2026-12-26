import { readEconomy, readPrice, priceText, activeCurrencies, priceCurrency } from "../core/economy/economy.mjs";
import { esc } from "../core/html.mjs";

/**
 * Shop zones on the map (board 98). A ground item inside a Shop zone shows a price tag; hovering shows a small card
 * (name, rarity, price); right-click: Buy / Inspect (players), Set price / Inspect (GM). Players can't drag it.
 * deps: { env, shop (services/shop client: inShop, buy, setPrice), sprites() → Map, hit(x, y), board() → canvas
 *   element, openMenu, getEconomy(), myActor() → the player's actor, L, F, notify(kind, text) }
 */
export function createLootShop({ env, shop, sprites, hit, board, openMenu, getEconomy, myActor, L, F, notify }) {
  const doc = env.document;
  const scene = () => env.canvas?.scene ?? null;
  const nameOf = (uuid) => env.foundry.utils.fromUuidSync?.(uuid)?.name ?? null;
  let tip = null;
  let tags = null;
  let raf = 0;

  const forSale = (rec) => Boolean(rec && scene() && shop.inShop(scene(), rec));
  const priceOf = (rec) => readPrice(rec.price);
  const label = (rec) => { const p = priceOf(rec); return p ? priceText(p, { econ: readEconomy(getEconomy()), nameOf }) : L("BUXA.Shop.NoPrice"); };
  const screenOf = (rec, dx, dy) => env.canvas.clientCoordinatesFromCanvas({ x: rec.x + rec.size * dx, y: rec.y + rec.size * dy });

  /** Price tags under every item for sale (redrawn each frame while any exists, so they follow pan and zoom). */
  function drawTags() {
    cancelAnimationFrame(raf);
    tags?.remove();
    tags = null;
    const list = [...(sprites()?.values() ?? [])].map((s) => s.rec).filter((r) => forSale(r) && !(r.invisible && !env.game.user.isGM));
    if (!list.length) return;
    tags = doc.createElement("div");
    tags.className = "bxf bxf-shoptags";
    tags.innerHTML = list.map((r) => `<span class="bxf-shoptag${priceOf(r) ? "" : " is-none"}" data-rec="${esc(r.id)}">${esc(label(r))}</span>`).join("");
    doc.body.append(tags);
    const place = () => {
      for (const t of tags?.querySelectorAll("[data-rec]") ?? []) {
        const s = sprites().get(t.dataset.rec);
        const r = s?.rec;
        // A player has no price tag for what their token cannot see.
        t.style.display = s?.unseen ? "none" : "";
        if (!r) continue;
        const p = screenOf(r, 0.5, 1);
        t.style.left = `${Math.round(p.x)}px`;
        t.style.top = `${Math.round(p.y + 2)}px`;
      }
      raf = requestAnimationFrame(place);
    };
    place();
  }

  function hideTip() { tip?.remove(); tip = null; }
  function showTip(rec) {
    hideTip();
    tip = doc.createElement("div");
    tip.className = "bxf bxf-shoptip";
    tip.style.setProperty("--c", `var(--bxf-rarity-${rec.rarity}-name)`);
    tip.innerHTML = `<b>${esc(rec.name)}${rec.quantity > 1 ? ` ×${rec.quantity}` : ""}</b><span>${esc(L(`BUXA.Rarity.${rec.rarity}`))}</span><em>${esc(label(rec))}</em><small>${esc(L(env.game.user.isGM ? "BUXA.Shop.TipGm" : "BUXA.Shop.Tip"))}</small>`;
    doc.body.append(tip);
    const p = screenOf(rec, 1, 0);
    tip.style.left = `${Math.round(p.x + 8)}px`;
    tip.style.top = `${Math.round(p.y)}px`;
  }

  /** Inspect: the item's own sheet, read only (a copy that is not saved anywhere). */
  function inspect(rec) {
    const Cls = env.CONFIG.Item.documentClass;
    const temp = new Cls({ ...rec.data, name: rec.name, img: rec.img }, { temporary: true });
    temp.sheet?.render({ force: true });
  }

  async function buy(rec, sceneId) {
    const actor = myActor();
    if (!actor) return notify("warn", L("BUXA.Shop.NoActor"));
    // The price shown in the menu: the GM refuses the sale if it changed since.
    const res = await shop.buy({ sceneId, recordId: rec.id, actorUuid: actor.uuid, price: priceOf(rec) });
    if (res.ok) notify("info", F("BUXA.Shop.Bought", { name: res.name, actor: res.actorName }));
    else notify("warn", L(`BUXA.Shop.Why.${res.reason}`) || res.reason);
  }

  /** The GM's price editor beside the item. */
  function editPrice(rec, sceneId) {
    doc.querySelector(".bxf-shopedit")?.remove();
    const econ = readEconomy(getEconomy());
    const cur = activeCurrencies(econ);
    const p = priceOf(rec) ?? { amount: 1, mode: cur.length ? "economy" : "item", coin: cur.at(-1)?.id ?? "", uuid: "" };
    const pc = priceCurrency(econ, p)?.id ?? p.coin;
    const items = (env.game.items?.contents ?? []).filter((i) => i.flags?.buxaframework?.item).map((i) => ({ uuid: i.uuid, name: i.name })).sort((a, b) => a.name.localeCompare(b.name));
    const el = doc.createElement("form");
    el.className = "bxf bxf-shopedit";
    const opt = (v, t, on) => `<option value="${esc(v)}"${on ? " selected" : ""}>${esc(t)}</option>`;
    el.innerHTML = `<b>${esc(rec.name)}</b>
<label><span>${esc(L("BUXA.Shop.Price"))}</span><input type="number" name="amount" min="1" step="1" value="${p.amount}"></label>
<label><span>${esc(L("BUXA.Shop.PaidWith"))}</span><select name="mode">${opt("economy", L("BUXA.Shop.Mode.economy"), p.mode === "economy")}${opt("item", L("BUXA.Shop.Mode.item"), p.mode === "item")}</select></label>
<label data-for="economy"><span>${esc(L("BUXA.Shop.Coin"))}</span><select name="coin">${cur.map((c) => opt(c.id, c.name, c.id === pc)).join("") || opt("", L("BUXA.Shop.NoCoins"), true)}</select></label>
<label data-for="item"><span>${esc(L("BUXA.Shop.Item"))}</span><select name="uuid">${items.map((i) => opt(i.uuid, i.name, i.uuid === p.uuid)).join("")}</select></label>
<label><span>${esc(L("BUXA.Shop.Stock"))}</span><select name="stock">${opt("one", L("BUXA.Shop.StockOne"), rec.stock !== "unlimited")}${opt("unlimited", L("BUXA.Shop.StockAll"), rec.stock === "unlimited")}</select></label>
<span class="bxf-shopedit__row"><button type="submit">${esc(L("BUXA.Shop.Save"))}</button><button type="button" data-shop="clear">${esc(L("BUXA.Shop.Clear"))}</button><button type="button" data-shop="close">${esc(L("BUXA.Shop.Close"))}</button></span>`;
    const sync = () => { const m = el.elements.mode.value; for (const l of el.querySelectorAll("[data-for]")) l.hidden = l.dataset.for !== m; };
    el.elements.mode.addEventListener("change", sync);
    sync();
    const send = async (price) => {
      const res = await shop.setPrice({ sceneId, recordId: rec.id, price, stock: el.elements.stock.value });
      if (!res.ok) return notify("warn", L(`BUXA.Shop.Why.${res.reason}`) || res.reason);
      el.remove();
    };
    el.addEventListener("submit", (e) => {
      e.preventDefault();
      const amount = Math.floor(Number(el.elements.amount.value));
      const mode = el.elements.mode.value;
      send(mode === "economy" ? { amount, mode, coin: el.elements.coin.value } : { amount, mode, uuid: el.elements.uuid.value });
    });
    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-shop]");
      if (b?.dataset.shop === "close") el.remove();
      if (b?.dataset.shop === "clear") send(null);
    });
    doc.body.append(el);
    const at = screenOf(rec, 1, 0);
    el.style.left = `${Math.round(at.x + 8)}px`;
    el.style.top = `${Math.round(at.y)}px`;
  }

  /** Right-click on an item for sale. → true when handled (the loot canvas then does nothing else). */
  function rightClick(e) {
    const rec = board()?.contains(e.target) ? hit(e.clientX, e.clientY) : null;
    if (!forSale(rec)) return false;
    hideTip();
    // The record belongs to this scene: the menu and the price editor can outlive a scene change.
    const sceneId = scene().id;
    const tl = screenOf(rec, 0, 0);
    const br = screenOf(rec, 1, 1);
    const gm = env.game.user.isGM;
    openMenu({
      doc, anchor: { left: tl.x, top: tl.y, right: br.x, bottom: br.y }, title: rec.name, subtitle: label(rec), color: `var(--bxf-rarity-${rec.rarity})`,
      entries: gm ? [{ key: "price", label: L("BUXA.Shop.SetPrice") }, { key: "inspect", label: L("BUXA.Shop.Inspect") }]
        : [priceOf(rec) ? { key: "buy", label: F("BUXA.Shop.BuyFor", { price: label(rec) }) } : { key: "none", label: L("BUXA.Shop.NoPrice"), disabled: true }, { key: "inspect", label: L("BUXA.Shop.Inspect") }]
    }).then((pick) => {
      if (pick === "buy") buy(rec, sceneId);
      else if (pick === "inspect") inspect(rec);
      else if (pick === "price") editPrice(rec, sceneId);
    });
    return true;
  }

  function start() {
    let hovered = null;
    doc.addEventListener("pointermove", (e) => {
      const rec = board()?.contains(e.target) ? hit(e.clientX, e.clientY) : null;
      const id = forSale(rec) ? rec.id : null;
      if (id === hovered) return;
      hovered = id;
      if (id) showTip(rec); else hideTip();
    }, { passive: true });
    for (const h of ["updateScene", "canvasReady", "createRegion", "updateRegion", "deleteRegion"]) env.Hooks.on(h, () => env.setTimeout(drawTags, 50));
    env.Hooks.on("canvasTearDown", () => { cancelAnimationFrame(raf); tags?.remove(); tags = null; hideTip(); doc.querySelector(".bxf-shopedit")?.remove(); });
    drawTags();
  }

  return { start, rightClick, forSale, redraw: drawTags };
}
