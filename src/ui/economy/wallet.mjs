import { MODULE_ID } from "../../data/module.mjs";
import { readEconomy, activeCurrencies, readWallet, walletFlag, exchangePlan, convertAmount, currencyForItem, groupOf } from "../../core/economy/economy.mjs";

/**
 * Balances on the character (board 100): chips under the sheet header, Exchange (inside an exchange group, what you
 * get and what stays shown before you confirm), and Convert on a coin item ("Turn item into number"): the balance
 * goes up first, then the items go; if removing them fails the balance goes back.
 * deps: { env, gateway } → { context(actor), wire(sheet), menu: { entries, run } (inventory right-click) }
 */
export function createWallet({ env, gateway }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const econ = () => readEconomy(env.game.settings.get(MODULE_ID, "economy"));
  const balancesOf = (actor) => readWallet(actor?._source?.flags?.[MODULE_ID]?.wallet);
  const write = (actor, balances, action) => gateway.update(actor, { [`flags.${MODULE_ID}.wallet`]: walletFlag(balances) }, { context: { action } });

  /** The chips (only active currencies; a zero balance shows only when the world uses numbers). */
  function context(actor) {
    const e = econ();
    if (e.mode === "items" || actor?.type !== "character") return null;
    const b = balancesOf(actor);
    const chips = activeCurrencies(e).filter((c) => (b[c.id] ?? 0) > 0 || !c.item).map((c) => ({ id: c.id, name: c.name, img: c.img, color: c.color, n: (b[c.id] ?? 0).toLocaleString() }));
    if (!chips.length) return null;
    return { chips, canExchange: actor.isOwner && e.currencies.some((c) => c.group && e.currencies.filter((x) => x.group === c.group).length > 1) };
  }

  async function exchange(actor) {
    const e = econ();
    const b = balancesOf(actor);
    const linked = e.currencies.filter((c) => c.group && groupOf(e, c.id).list.length > 1);
    const opts = (sel) => linked.map((c) => `<option value="${c.id}"${c.id === sel ? " selected" : ""}>${esc(c.name)} (${(b[c.id] ?? 0).toLocaleString()})</option>`).join("");
    const content = `<div class="bxf bxf-exch"><label>${esc(L("BUXA.Econ.From"))}<span><input type="number" name="amount" min="1" step="1" value="1"><select name="from">${opts(linked[0]?.id)}</select></span></label>
<label>${esc(L("BUXA.Econ.To"))}<select name="to">${opts(linked[1]?.id)}</select></label><p data-exch-say></p></div>`;
    const say = (root) => {
      const amount = Math.floor(Number(root.querySelector("[name=amount]").value));
      const from = root.querySelector("[name=from]").value;
      const to = root.querySelector("[name=to]").value;
      // Rates are read again on every preview: the GM may change the economy while the dialog is open.
      const cur = econ();
      const p = exchangePlan(cur, from, to, amount);
      const have = b[from] ?? 0;
      const name = (id) => cur.currencies.find((c) => c.id === id)?.name ?? id;
      root.querySelector("[data-exch-say]").textContent = !p.ok ? L(`BUXA.Econ.Why.${p.reason}`) : amount > have ? F("BUXA.Econ.NotEnough", { n: have, name: name(from) })
        : F(p.left ? "BUXA.Econ.YouGetLeft" : "BUXA.Econ.YouGet", { get: p.get, to: name(to), spend: p.spend, from: name(from), left: p.left });
    };
    const res = await env.foundry.applications.api.DialogV2.prompt({
      window: { title: L("BUXA.Econ.Exchange") }, content,
      render: (_e, dialog) => { const root = dialog.element ?? dialog; say(root); root.addEventListener("input", () => say(root)); root.addEventListener("change", () => say(root)); },
      ok: { label: L("BUXA.Econ.Exchange"), callback: (_e, button) => { const f = button.form.elements; return { amount: Math.floor(Number(f.amount.value)), from: f.from.value, to: f.to.value }; } }
    }).catch(() => null);
    if (!res) return;
    // The current rates, not the ones captured when the dialog opened.
    const p = exchangePlan(econ(), res.from, res.to, res.amount);
    const now = balancesOf(actor);
    if (!p.ok || p.spend > (now[res.from] ?? 0)) return env.ui.notifications?.warn(L("BUXA.Econ.Why.too-little"));
    await write(actor, { ...now, [res.from]: (now[res.from] ?? 0) - p.spend, [res.to]: (now[res.to] ?? 0) + p.get }, "wallet-exchange");
  }

  /** The currency a coin item stands for (its source world item), when "Turn item into number" is on. */
  function currencyOfItem(doc) {
    const e = econ();
    if (e.mode === "items") return null;
    const s = doc?._stats ?? doc?._source?._stats ?? {};
    const from = [s.compendiumSource, s.duplicateSource, doc?._source?.flags?.[MODULE_ID]?.origin].filter(Boolean);
    const byLink = from.map((u) => currencyForItem(e, u)).find(Boolean);
    const c = byLink ?? e.currencies.find((x) => x.item && env.foundry.utils.fromUuidSync?.(x.item)?.name === doc?.name);
    return c?.convert ? c : null;
  }

  async function convert(actor, doc) {
    const c = currencyOfItem(doc);
    const qty = doc?._source?.system?.quantity ?? 1;
    const add = convertAmount(c, qty);
    if (!c || !add) return;
    const before = balancesOf(actor);
    await write(actor, { ...before, [c.id]: (before[c.id] ?? 0) + add }, "wallet-convert");
    try { await actor.deleteEmbeddedDocuments("Item", [doc.id], { buxa: { via: "wallet" } }); } catch (err) {
      await write(actor, before, "wallet-convert-undo");
      throw err;
    }
    env.ui.notifications?.info(F("BUXA.Econ.Converted", { n: qty, item: doc.name, add, name: c.name }));
  }

  const menu = {
    entries: (sheet, doc) => {
      const c = sheet.actor?.isOwner ? currencyOfItem(doc) : null;
      if (!c) return [];
      const qty = doc._source?.system?.quantity ?? 1;
      return [{ key: "wallet-convert", label: F("BUXA.Econ.Convert", { n: qty, item: doc.name, add: convertAmount(c, qty), name: c.name }), detail: L("BUXA.Econ.ConvertDetail") }];
    },
    run: (sheet, key, doc) => (key === "wallet-convert" ? convert(sheet.actor, doc) : null)
  };

  function wire(sheet) {
    // Called after every render; a partial render (basic, inventory) keeps the header button: wire it once only.
    const b = sheet.element?.querySelector("[data-wallet-exchange]");
    if (!b || b.dataset.bxfWired) return;
    b.dataset.bxfWired = "1";
    b.addEventListener("click", () => exchange(sheet.document));
  }

  return { context, wire, menu, convert, currencyOfItem };
}
