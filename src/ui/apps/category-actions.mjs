import { MODULE_ID } from "../../data/module.mjs";
import { readCategories, addCategory, editCategory, removeCategory, categoryUse, catFits, CAT_COLORS, CAT_LIMITS } from "../../core/categories/categories.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { openItemMenu } from "../base/item-menu.mjs";
import { notices } from "../base/notices.mjs";

/**
 * Board 109 A (owner 2026-12-05): making, renaming, recolouring and deleting categories, shared by Configure's
 * Categories page and the Categories tab of the Items sidebar. GM only for changes. Saved in the world setting.
 */
export function createCategoryActions(env) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const esc = (s) => env.foundry.utils.escapeHTML(String(s ?? ""));
  const setting = () => env.game.settings.get(MODULE_ID, "categories");
  const save = (next) => env.game.settings.set(MODULE_ID, "categories", next);
  const list = () => readCategories(setting()).list;
  /** The categories that show where items ("items") or characters ("actors") are given one. */
  const listFor = (what) => list().filter((c) => catFits(c, what));
  const nameOf = (id) => list().find((c) => c.id === id)?.name ?? "";
  const gm = () => env.game.user.isGM;

  /** World items and actors that use each category: Map(id → { items, actors }). */
  const usage = () => categoryUse(
    (env.game.items?.contents ?? []).map((i) => readItemRules(i._source?.flags?.[MODULE_ID]?.item)),
    (env.game.actors?.contents ?? []).map((a) => a._source?.flags?.[MODULE_ID]?.categories)
  );
  /** "12 items · 4 actors" (actors only when some have it). */
  const useText = (u) => [F(u?.items === 1 ? "BUXA.Cat.ItemsOne" : "BUXA.Cat.Items", { n: u?.items ?? 0 }), u?.actors ? F(u.actors === 1 ? "BUXA.Cat.ActorsOne" : "BUXA.Cat.Actors", { n: u.actors }) : ""].filter(Boolean).join(" · ");

  /** A new category by name (or the one that already has it). → id | null */
  async function create(name, forWhat = null) {
    if (!gm()) { notices.warn(L("BUXA.Cat.OnlyGm")); return null; }
    const res = addCategory(setting(), name, null, forWhat);
    if (res.error) { notices.warn(L(`BUXA.Cat.Why.${res.error}`)); return null; }
    await save(res.setting);
    return res.id;
  }

  async function rename(id) {
    const { DialogV2 } = env.foundry.applications.api;
    const name = await DialogV2.wait({
      window: { title: L("BUXA.Cat.Rename") }, classes: ["bxf", "bxf-dialog"], rejectClose: false,
      content: `<input type="text" name="name" maxlength="${CAT_LIMITS.name}" value="${esc(nameOf(id))}" aria-label="${esc(L("BUXA.Cat.Name"))}" autofocus>`,
      buttons: [{ action: "ok", label: L("BUXA.Cat.Rename"), default: true, callback: (_e, b) => b.form.elements.name.value }, { action: "cancel", label: L("BUXA.Common.Cancel") }]
    });
    if (typeof name === "string" && name.trim()) await save(editCategory(setting(), id, { name }));
  }

  async function recolor(id) {
    const { DialogV2 } = env.foundry.applications.api;
    const now = list().find((c) => c.id === id)?.color ?? CAT_COLORS[0];
    const swatches = CAT_COLORS.map((c) => `<button type="button" class="bxf-catcolor__sw" style="--c:${c}" data-c="${c}" aria-label="${c}"></button>`).join("");
    const color = await DialogV2.wait({
      window: { title: F("BUXA.Cat.ColorOf", { name: nameOf(id) }) }, classes: ["bxf", "bxf-dialog"], rejectClose: false,
      content: `<div class="bxf-catcolor">${swatches}<input type="color" name="color" value="${now}" aria-label="${esc(L("BUXA.Cat.Color"))}"></div>`,
      render: (_e, dialog) => dialog.element.querySelectorAll("[data-c]").forEach((b) => b.addEventListener("click", () => { dialog.element.querySelector("input[name=color]").value = b.dataset.c; })),
      buttons: [{ action: "ok", label: L("BUXA.Cat.Color"), default: true, callback: (_e, b) => b.form.elements.color.value }, { action: "cancel", label: L("BUXA.Common.Cancel") }]
    });
    if (typeof color === "string") await save(editCategory(setting(), id, { color }));
  }

  /** Asks first and says who loses it. Items and actors keep the id; it is ignored until a category has it again. */
  async function remove(id) {
    const u = usage().get(id);
    const ok = await env.foundry.applications.api.DialogV2.confirm({
      window: { title: L("BUXA.Cat.Delete") }, classes: ["bxf", "bxf-dialog"],
      content: `<p>${esc(F("BUXA.Cat.DeleteAsk", { name: nameOf(id), use: useText(u) }))}</p>`,
      yes: { label: L("BUXA.Cat.Delete"), icon: "" }, no: { label: L("BUXA.Common.Cancel"), icon: "" }
    });
    if (ok) await save(removeCategory(setting(), id));
    return ok;
  }

  /** Right-click on a category: Rename · Colour · (Show what is in it) · Delete. extra: [{ key, label, run }] */
  async function menu(id, anchor, extra = []) {
    if (!gm()) return;
    const now = list().find((c) => c.id === id)?.for ?? "both";
    const key = await openItemMenu({ anchor, title: nameOf(id), entries: [
      { key: "rename", label: L("BUXA.Cat.Rename") }, { key: "color", label: L("BUXA.Cat.Color") }, "-",
      // Owner 2026-12-12: what the category is for.
      ...["items", "actors", "both"].map((f) => ({ key: `for:${f}`, label: `${L(`BUXA.Cat.For.${f}`)}${f === now ? "  ✓" : ""}` })),
      ...extra.map((x) => ({ key: x.key, label: x.label })), "-", { key: "delete", label: L("BUXA.Cat.Delete"), icon: "delete", danger: true }
    ] });
    if (key?.startsWith("for:")) return save(editCategory(setting(), id, { forWhat: key.slice(4) }));
    if (key === "rename") return rename(id);
    if (key === "color") return recolor(id);
    if (key === "delete") return remove(id);
    return extra.find((x) => x.key === key)?.run();
  }

  /** "For characters" / "For items" (nothing when it is for both). */
  const forText = (c) => (c?.for ? L(`BUXA.Cat.For.${c.for}`) : "");
  return { list, listFor, forText, usage, useText, create, rename, recolor, remove, menu, gm };
}
