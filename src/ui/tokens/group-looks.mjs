import { showChosenRing } from "./ring-choices.mjs";
import { readTokenGroups } from "../../core/tokens/stamp.mjs";
import { paintTiles, paintGroupToken } from "./look-tiles.mjs";

/**
 * Buxa settings → Tokens → Token groups (owner 2026-12-12: "options on the stamper I can't set on groups", "see what
 * each token looks like"). A card per group with its token drawn on a sample picture; the picked group's look editor
 * below (the stamper's own ring and background tiles). Which group is open and the sample picture last while the
 * page is open in this browser.
 */
const DEFAULT_SAMPLE = "icons/svg/mystery-man.svg";
const state = { open: null, sample: null, openLast: false, scroll: new Map(), animated: new Map() }; // animated: group id → the animated rarities are shown; scroll: group id → how far its rings are scrolled

/** The person's choice for a group, or null (then its own rarity decides). */
export const showsAnimated = (id) => state.animated.get(id) ?? null;

/** A picture to try the looks on: one the user picked, else a character's picture, else Foundry's mystery man. */
function sample(env) {
  if (state.sample) return state.sample;
  const a = env.game?.actors?.contents?.find((x) => x.type === "character" && x.img && !x.img.endsWith(".svg")) ?? env.game?.actors?.contents?.find((x) => x.img && !x.img.endsWith(".svg"));
  return a?.img ?? DEFAULT_SAMPLE;
}

/** After each redraw: show the open group's editor, draw every token and tile. */
export function paintTokenGroups(root, cfg, env) {
  const box = root.querySelector("[data-tg]");
  if (!box) return;
  const c = readTokenGroups(cfg);
  if (state.openLast) { state.open = c.groups.at(-1).id; state.openLast = false; }
  if (!c.groups.some((g) => g.id === state.open)) state.open = c.groups[0].id;
  for (const card of box.querySelectorAll("[data-tg-pick]")) {
    const on = card.dataset.tgPick === state.open;
    card.classList.toggle("is-on", on);
    card.setAttribute("aria-pressed", String(on));
  }
  for (const ed of box.querySelectorAll("[data-tg-edit]")) ed.hidden = ed.dataset.tgEdit !== state.open;
  const pic = sample(env);
  for (const g of c.groups) {
    for (const canvas of box.querySelectorAll(`canvas[data-tg-token="${g.id}"]`)) paintGroupToken(canvas, g, pic);
    const ed = box.querySelector(`[data-tg-edit="${g.id}"]`);
    if (ed && !ed.hidden) paintTiles(ed, { ...g, color: g.natural ? "natural" : null }, g);
    const list = ed && !ed.hidden ? ed.querySelector(".bxf-ts__rings") : null;
    if (list) { if (state.scroll.has(g.id)) list.scrollTop = state.scroll.get(g.id); else showChosenRing(ed); }
  }
}

/** Once per window: picking a group, a custom ring picture, another sample picture. */
export function listenTokenGroups(root, scope, { env, pick, write, cfg, redraw }) {
  scope.listen(root, "scroll", (e) => { if (e.target.classList?.contains("bxf-ts__rings")) state.scroll.set(e.target.closest("[data-tg-edit]")?.dataset.tgEdit, e.target.scrollTop); }, { capture: true, passive: true });
  scope.listen(root, "click", async (e) => {
    const card = e.target.closest?.("[data-tg-pick]");
    if (card) { state.open = card.dataset.tgPick; return paintTokenGroups(root, cfg(), env); }
    if (e.target.closest?.("[data-set-kind=tokenGroups][data-op=add]")) state.openLast = true;
    const kind = e.target.closest?.("[data-tg-animated]");
    if (kind) { state.animated.set(kind.dataset.tgAnimated, kind.getAttribute("aria-pressed") !== "true"); return redraw(); }
    const custom = e.target.closest?.("[data-tg-custom]");
    if (custom) {
      const g = readTokenGroups(cfg()).groups.find((x) => x.id === custom.dataset.tgCustom);
      const path = await pick(g?.borderImg ?? "");
      if (path && typeof path === "string") write({ op: "set", id: custom.dataset.tgCustom, field: "borderImg", value: path });
      return;
    }
    if (e.target.closest?.("[data-tg-sample]")) {
      const path = await pick(state.sample ?? "");
      if (path && typeof path === "string") { state.sample = path; paintTokenGroups(root, cfg(), env); }
    }
  });
}
