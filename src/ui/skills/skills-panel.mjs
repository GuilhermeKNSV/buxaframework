import { buildSkillsPanelView } from "./skills-panel-context.mjs";
import { isSkillKind } from "../../core/skills/skills.mjs";
import { notices } from "../base/notices.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { openItemMenu } from "../base/item-menu.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";

const PANEL_W = 300;

/**
 * The Skills panel on the character sheet's inventory page (board 57 A).
 * - The gold arrow on the inventory's edge slides it open; the window grows to make room and shrinks back on close.
 * - Drag a skill between Equipped / Passive / Not equipped; drag an equipped skill (or a branch's move) to the hotbar.
 * - Click a branch's side arrow: its moves slide out.
 * - A skill dropped from the sidebar or a compendium is taught straight away (nothing used up).
 * deps: { env, skills (service) } → { context(actor, sheet), wire(sheet), dropNative(sheet, item) → handled? }
 */
export function createSkillsPanel({ env, skills, forget = null }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const why = (r) => { if (r && r.ok === false && r.reason) notices.warn(L(`BUXA.Skill.Why.${r.reason}`)); return r; };
  const reduced = () => env.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  // Other features add right-click entries for skills (board 67: the GM's Pin to GM Shortcut). With none, a right-click
  // forgets the skill as before.
  const menus = [];

  function context(actor, sheet) {
    // A new render detaches the dragged tile, so its dragend never arrives: no drag survives a redraw.
    if (sheet) sheet.bxfSkillDrag = null;
    if (actor.type === "npc") return null;
    const view = skills.view(actor);
    const byId = new Map(view.skills.map((s) => [s.id, s.item]));
    const info = (id) => {
      const it = byId.get(id);
      return it ? { name: it.name, img: it.img, uuid: it.uuid, rarity: it._source?.flags?.[MODULE_ID]?.item?.rarity ?? "common" } : null;
    };
    return buildSkillsPanelView({ view, info, open: sheet?.bxfSkillsOpen === true, localize: L });
  }

  /** Opens/closes without a redraw; the window grows by the panel when the page has no room beside the inventory. */
  function setOpen(sheet, open) {
    sheet.bxfSkillsOpen = open;
    const wrap = sheet.element.querySelector("[data-sk-wrap]");
    if (!wrap) return;
    wrap.classList.toggle("is-open", open);
    wrap.querySelector("[data-sk-toggle]")?.setAttribute("aria-expanded", String(open));
    if (open && !sheet.bxfSkillsGrew) {
      const page = wrap.closest(".bxf-invpage");
      const room = page ? page.clientWidth - [...page.children].filter((c) => c !== wrap && c.offsetTop === wrap.offsetTop).reduce((n, c) => n + c.offsetWidth + 20, 0) : PANEL_W;
      if (room < PANEL_W + 40) { sheet.bxfSkillsGrew = PANEL_W; sheet.setPosition({ width: sheet.position.width + PANEL_W }); }
    } else if (!open && sheet.bxfSkillsGrew) {
      sheet.setPosition({ width: Math.max(400, sheet.position.width - sheet.bxfSkillsGrew) });
      sheet.bxfSkillsGrew = 0;
    }
  }

  const SECTIONS = { equipped: "equipped", passive: "passive", none: "none" };

  function wire(sheet) {
    const root = sheet.element;
    const scope = sheet.bxfScope;
    sheet.bxfSkillDrag = null; // the skill being dragged; on the sheet so a render can clear it (context above)
    scope.listen(root, "click", async (e) => {
      if (e.target.closest("[data-sk-toggle]")) return setOpen(sheet, !sheet.bxfSkillsOpen);
      // Leaving the inventory page closes the panel, so the window is not left wide.
      const tab = e.target.closest("button.bxf-tab[data-bxf-tab]");
      if (tab && tab.dataset.bxfTab !== "inventory" && sheet.bxfSkillsOpen) return setOpen(sheet, false);
      const br = e.target.closest("[data-sk-branch]");
      if (br) {
        e.stopPropagation();
        const strip = br.closest(".bxf-sk__slotwrap")?.querySelector(".bxf-sk__strip");
        strip?.classList.toggle("is-open");
        why(await skills.toggle(sheet.actor, br.dataset.skBranch));
      }
    });
    scope.listen(root, "contextmenu", async (e) => {
      const s = e.target.closest("[data-sk-id]");
      if (!s || s.hasAttribute("data-sk-move")) return;
      const item = sheet.actor.items.get(s.dataset.skId);
      const extra = item ? menus.flatMap((m) => m.entries(sheet, item) ?? []) : [];
      if (!extra.length && !forget) return;
      e.preventDefault();
      e.stopPropagation();
      if (!extra.length) return forget(sheet.actor, s.dataset.skId);
      const rarity = item._source?.flags?.[MODULE_ID]?.item?.rarity ?? "common";
      const key = await openItemMenu({
        doc: env.document, anchor: s, title: item.name, color: rarityColorVar(rarity), subtitle: L(`BUXA.Rarity.${rarity}`),
        entries: [...extra, { key: "open", label: L("BUXA.Inv.Menu.Open"), icon: "open", kbd: L("BUXA.Menu.DoubleClick") }, ...(forget ? ["-", { key: "forget", label: L("BUXA.SkillPanel.Forget"), icon: "delete", danger: true }] : [])]
      });
      if (!key) return;
      if (key === "open") return item.sheet?.render(true);
      if (key === "forget") return forget(sheet.actor, item.id);
      for (const m of menus) await m.run(sheet, key, item);
    });
    scope.listen(root, "dblclick", (e) => {
      const s = e.target.closest("[data-sk-id]");
      if (s) sheet.actor.items.get(s.dataset.skId)?.sheet?.render(true);
    });
    scope.listen(root, "dragstart", (e) => {
      const s = e.target.closest?.("[data-sk-id]");
      if (!s) return;
      sheet.bxfSkillDrag = { id: s.dataset.skId, move: s.hasAttribute("data-sk-move") };
      // Only skills you can use (equipped, or a move of an equipped branch) may go on the hotbar.
      e.dataTransfer.setData("text/plain", JSON.stringify({ type: "Item", uuid: s.dataset.skUuid, bxfSkill: true, usable: s.hasAttribute("data-sk-use") }));
      e.dataTransfer.effectAllowed = "copyMove";
      s.classList.add("is-lifted");
      root.querySelector("[data-sk-wrap]")?.classList.add("is-dragging");
    });
    const endDrag = () => {
      sheet.bxfSkillDrag = null;
      root.querySelectorAll(".is-lifted, .is-over").forEach((n) => n.classList.remove("is-lifted", "is-over"));
      root.querySelector("[data-sk-wrap]")?.classList.remove("is-dragging");
    };
    // Any dragend reaching the document ends the drag (not only one bubbling through this sheet).
    scope.listen(env.document ?? root, "dragend", endDrag);
    scope.listen(root, "dragover", (e) => {
      const zone = e.target.closest?.("[data-sk-zone]");
      const dragging = sheet.bxfSkillDrag;
      if (!zone || !dragging || dragging.move) return;
      e.preventDefault();
      root.querySelectorAll("[data-sk-zone].is-over").forEach((n) => n !== zone && n.classList.remove("is-over"));
      zone.classList.add("is-over");
    });
    scope.listen(root, "drop", async (e) => {
      const zone = e.target.closest?.("[data-sk-zone]");
      const dragging = sheet.bxfSkillDrag;
      sheet.bxfSkillDrag = null; // a drop ends the drag wherever it lands
      if (!zone || !dragging || dragging.move) return;
      e.preventDefault();
      e.stopPropagation();
      const at = e.target.closest("[data-sk-at]")?.dataset.skAt;
      const id = dragging.id;
      why(await skills.move(sheet.actor, id, SECTIONS[zone.dataset.skZone], at === undefined ? null : Number(at)));
    });
  }

  /** After a redraw: keep the panel open state and pop newly equipped skills in. */
  function afterRender(sheet) {
    const wrap = sheet.element.querySelector("[data-sk-wrap]");
    if (!wrap) return;
    const seen = sheet.bxfSkillsSeen ?? null;
    const now = new Set([...wrap.querySelectorAll("[data-sk-slot] [data-sk-id]")].map((n) => n.dataset.skId));
    if (seen && !reduced()) for (const n of wrap.querySelectorAll("[data-sk-slot] [data-sk-id]")) if (!seen.has(n.dataset.skId)) n.classList.add("is-pop");
    sheet.bxfSkillsSeen = now;
  }

  /** A skill item dropped on the sheet. Its own skills are moved in the panel; others are taught. → handled */
  async function dropNative(sheet, item) {
    const kind = skills.kindOf(item);
    // NPCs have no Skills panel: their skills are plain inventory items (and drop-table entries).
    if (!isSkillKind(kind) || sheet.actor.type === "npc") return false;
    if (item.parent === sheet.actor) return true;
    // Owner 2026-12-05: players learn from scrolls, skill trees or the GM, never by dropping a skill from a compendium
    // or another character's sheet (that would be a free copy).
    if (!env.game.user.isGM) { why({ ok: false, reason: "gm-teaches" }); return true; }
    const r = why(await skills.teach(sheet.actor, item.uuid));
    if (r.ok) { notices.info(F("BUXA.Skill.Learned", { actor: sheet.actor.name, skill: r.skill })); if (!sheet.bxfSkillsOpen) setOpen(sheet, true); }
    return true;
  }

  return { context, wire, afterRender, dropNative, setExtraMenu: (m) => { menus.push(m); } };
}
