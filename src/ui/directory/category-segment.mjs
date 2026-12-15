import { MODULE_ID } from "../../data/module.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { tagsOf, CAT_LIMITS } from "../../core/categories/categories.mjs";
import { createCategoryActions } from "../apps/category-actions.mjs";
import { notices } from "../base/notices.mjs";

/**
 * Board 109 A (owner 2026-12-05): the Categories tab of the Items sidebar, next to Items | Effects. Every category is
 * a row (colour, name, how many items and actors use it). Click one to see the items in it (normal cards: open,
 * drag, select as anywhere else), ‹ All categories goes back. + makes one (GM), right-click: Rename · Colour · Delete,
 * and an item dragged onto a row joins that category. It replaces the small Buxa settings window.
 * deps: { env, gateway } → a directory segment { id, test, view, act, menu, drop, create }
 */
export function createCategorySegment({ env, gateway }) {
  const acts = createCategoryActions(env);
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const byName = (a, b) => a.name.localeCompare(b.name);

  function view({ docs, s, card }) {
    const list = acts.list();
    const use = acts.usage();
    const q = (s.query ?? "").trim().toLowerCase();
    const hit = (name) => !q || name.toLowerCase().includes(q);
    const base = { tabs: [], folders: [], main: null, searching: Boolean(q) };
    const cat = list.find((c) => c.id === s.cat);
    if (cat) {
      const entries = docs.filter((d) => d.cats?.includes(cat.id) && hit(d.name)).sort(byName).map(card);
      return { ...base, entries, cats: { open: { ...cat, use: acts.useText(use.get(cat.id)) } }, empty: !entries.length,
        emptyText: L(q ? "BUXA.Dir.NoMatch" : "BUXA.Cat.EmptyOne"), total: F(entries.length === 1 ? "BUXA.Cat.ItemsOne" : "BUXA.Cat.Items", { n: entries.length }) };
    }
    const rows = list.filter((c) => hit(c.name)).sort(byName).map((c) => ({ ...c, use: [acts.forText(c), acts.useText(use.get(c.id))].filter(Boolean).join(" · ") }));
    return { ...base, entries: [], cats: { rows }, empty: !rows.length,
      emptyText: L(list.length ? "BUXA.Dir.NoMatch" : "BUXA.Cat.NoneYetDir"), total: F(list.length === 1 ? "BUXA.Cat.TotalOne" : "BUXA.Cat.Total", { n: list.length }) };
  }

  /** A row click opens that category; ‹ All categories (empty id) goes back. */
  function act(dir, el) {
    dir.s.cat = el.dataset.cat || null;
    dir.s.query = "";
    const box = dir.element?.querySelector("search input");
    if (box) box.value = "";
    return dir.render({ parts: ["directory", "footer"] });
  }

  async function menu(dir, row) {
    const id = row.dataset.bxfCat;
    await acts.menu(id, row, [{ key: "open", label: L("BUXA.Cat.Show"), run: () => act(dir, { dataset: { cat: id } }) }]);
    if (!acts.list().some((c) => c.id === dir.s.cat)) dir.s.cat = null;
    return dir.render({ parts: ["directory", "footer"] });
  }

  /** An item dropped on a row joins it; when it is one of the picked cards, every picked item joins. */
  async function drop(dir, row, event) {
    if (!acts.gm()) return notices.warn(L("BUXA.Cat.OnlyGm"));
    let data;
    try { data = JSON.parse(event.dataTransfer.getData("text/plain")); } catch { return undefined; }
    if (data?.type !== "Item") return undefined;
    const first = await dir._getDroppedEntryFromData(data);
    if (!first) return undefined;
    const items = dir.sel.has(first.id) ? [...dir.sel].map((id) => dir.collection.get(id)).filter(Boolean) : [first];
    const id = row.dataset.bxfCat;
    let added = 0;
    for (const item of items) {
      const rules = readItemRules(item._source?.flags?.[MODULE_ID]?.item);
      if (!rules || tagsOf(rules).includes(id) || tagsOf(rules).length >= CAT_LIMITS.perItem) continue;
      // Built from the flag as it is when the write runs (not the read above), and never past the per-item limit:
      // rules over it fail validation and the item's whole setup would read as missing.
      const res = await gateway.updateFlag(item, "item", (cur) => {
        const now = readItemRules(cur);
        const tags = tagsOf(now);
        return !now || tags.includes(id) || tags.length >= CAT_LIMITS.perItem ? cur : { ...now, categories: [...tags, id] };
      }, { context: { action: "category-drop" } });
      if (res?.ok !== false && res?.changed !== false) added += 1;
    }
    if (added) notices.info(F("BUXA.Cat.Joined", { n: added, name: acts.list().find((c) => c.id === id)?.name ?? "" }));
    return dir.render({ parts: ["directory", "footer"] });
  }

  /** + in this tab: a new category by name. */
  async function create(dir) {
    if (!acts.gm()) return null;
    const { DialogV2 } = env.foundry.applications.api;
    // Owner 2026-12-12: a category is for items or for characters, so each picker shows only its own.
    const forRow = ["items", "actors"].map((f, i) => `<label class="bxf-catfor__opt"><input type="radio" name="for" value="${f}"${i ? "" : " checked"}><span>${L(`BUXA.Cat.For.${f}`)}</span></label>`).join("");
    const got = await DialogV2.wait({
      window: { title: L("BUXA.Cat.New") }, classes: ["bxf", "bxf-dialog"], rejectClose: false,
      content: `<input type="text" name="name" maxlength="40" aria-label="${L("BUXA.Cat.Name")}" autofocus><div class="bxf-catfor" role="radiogroup" aria-label="${L("BUXA.Cat.ForLabel")}">${forRow}</div>`,
      buttons: [{ action: "ok", label: L("BUXA.Cat.Make"), default: true, callback: (_e, b) => ({ name: b.form.elements.name.value, for: b.form.elements.for.value }) }, { action: "cancel", label: L("BUXA.Common.Cancel") }]
    });
    const name = got?.name;
    if (typeof name !== "string" || !name.trim()) return null;
    const id = await acts.create(name.trim(), got.for);
    if (id) dir.render({ parts: ["directory", "footer"] });
    return id;
  }

  return { id: "categories", test: (d) => !d.effect, view, act, menu, drop, create };
}
