/**
 * Codex (owner 2026-12-26, board 133 A): one sidebar button for Items and Actors. Foundry keeps its two directories,
 * so everything that asks for them still finds them; the Items button becomes Codex, the Actors button is put away, and
 * the tabs on top of both lists go from one to the other. It opens on the one used last.
 * Verified V14: templates/sidebar/tabs.hbs; Sidebar#changeTab / #_onClickTab (client/applications/sidebar/sidebar.mjs:247, 220).
 */
export const PARTS = Object.freeze(["items", "actors"]);
const STORE = "bxf.codex";
const HOLD_MS = 350;
const BUTTON = '#sidebar-tabs button[data-tab="items"]';

let off = new Set();
let last = null;

const ready = (env) => PARTS.every((id) => env.ui?.[id]?.constructor?.bxfCodex);
const read = (env) => { try { return env.localStorage?.getItem(STORE); } catch { return null; } };
/** The list Codex opens: the last one used, else the first one this user may see. */
export function codexPart(env) {
  const seen = PARTS.filter((id) => !off.has(id));
  last ??= read(env);
  return seen.includes(last) ? last : seen[0] ?? "items";
}

/** The tabs on top of a list. on: the tab shown. → [] when there is only one */
export function codexTabs(L, on) {
  const ids = [...PARTS.filter((id) => !off.has(id)), ...(off.has("items") ? [] : ["categories"])];
  return ids.length > 1 ? ids.map((id) => ({ id, label: L(`BUXA.Dir.Seg.${id}`), on: id === on })) : [];
}

/** Go to a tab from either list. from: the list the click was in. */
export function openCodexTab(env, id, from) {
  const part = id === "actors" ? "actors" : "items";
  const app = env.ui[part];
  if (part === "items") app.showSegment(id);
  if (from?.isPopout) return from.tabName === part ? from.showSegment(id) : app.renderPopout();
  if (env.ui.sidebar.tabGroups.primary !== part) env.ui.sidebar.changeTab(part, "primary");
  return app;
}

/** Turns the Items button into Codex and puts the Actors one away. hidden: the buttons this user does not see. */
export function dressCodex(env, nav, hidden, editing) {
  const b = nav.querySelector(BUTTON.replace("#sidebar-tabs ", ""));
  const other = nav.querySelector('button[data-tab="actors"]')?.closest("li");
  if (!b || !other || !ready(env)) return;
  const next = new Set(PARTS.filter((id) => hidden.has(id)));
  const changed = next.size !== off.size || [...next].some((id) => !off.has(id));
  off = next;
  other.classList.add("bxf-codex-part");
  const li = b.closest("li");
  li.classList.toggle("bxf-sb-hidden", next.size === PARTS.length && !editing);
  li.classList.toggle("bxf-sb-off", next.size === PARTS.length && editing);
  if (!b.classList.contains("fa-book-bookmark")) {
    b.className = "ui-control plain icon fa-solid fa-book-bookmark";
    b.setAttribute("aria-label", env.game.i18n.localize("BUXA.Dir.Codex"));
  }
  press(env, b);
  if (changed) for (const id of PARTS) if (env.ui[id].rendered) env.ui[id].render({ parts: ["header"] });
}
/** The button is lit while either list is open. */
function press(env, b = env.document.querySelector(BUTTON)) {
  if (PARTS.includes(env.ui.sidebar?.tabGroups?.primary)) b?.setAttribute("aria-pressed", "true");
}

export function startCodex(env, { editing }) {
  const doc = env.document;
  const at = (e) => (editing() || !ready(env) ? null : e.target.closest?.(BUTTON));
  doc.addEventListener("click", (e) => {
    if (!at(e) || codexPart(env) === "items") return;
    e.stopPropagation();
    e.preventDefault();
    const bar = env.ui.sidebar;
    bar.changeTab("actors", "primary");
    if (!bar.expanded) bar.expand();
  }, true);
  // Right-click pops the list out; Foundry hears it as auxclick (application.mjs:1882).
  doc.addEventListener("auxclick", (e) => {
    if (e.button !== 2 || !at(e) || codexPart(env) === "items") return;
    e.stopPropagation();
    e.preventDefault();
    env.ui.actors.renderPopout();
  }, true);
  env.Hooks.on("changeSidebarTab", (app) => {
    const id = PARTS.find((p) => env.ui[p] === app);
    if (!id) return;
    last = id;
    try { env.localStorage?.setItem(STORE, id); } catch { /* private window */ }
    press(env);
  });
  // Something dragged and held over a tab opens it, so an item can be dropped on an actor.
  let held = null;
  let timer = 0;
  const drop = () => { env.clearTimeout(timer); held?.classList.remove("is-drop"); held = null; };
  const over = (e) => {
    const tab = e.target.closest?.(".bxf-dir__seg [data-segment]") ?? null;
    if (tab === held) return;
    drop();
    if (!tab || tab.classList.contains("is-on")) return;
    held = tab;
    tab.classList.add("is-drop");
    timer = env.setTimeout(() => { const t = held; drop(); t?.click(); }, HOLD_MS);
  };
  for (const type of ["dragenter", "dragover"]) doc.addEventListener(type, over, true);
  for (const type of ["dragend", "drop"]) doc.addEventListener(type, drop, true);
}
