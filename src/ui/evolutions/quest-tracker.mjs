import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { readProgress, evolutionStatus, visibleParts } from "../../core/items/evolutions.mjs";
import { readPins, togglePin, placePin, moveDock, collapseDock, prunePins, pinKey, clampTo } from "../../core/items/quest-pins.mjs";
import { questView } from "../sheets/evolution-view.mjs";
import { notices } from "../base/notices.mjs";

const CARD_W = 270;

/**
 * Pinned quests on screen (board 70 C). The pin in a quest's corner adds it to this player's stack (user flag
 * `questPins`). The stack sits left of the sidebar near the top, can be moved by its header and folded to one bar;
 * a card dragged out by its head sits alone where it is dropped, and dropped back on the stack it joins it again.
 * Cards show the same progress and controls as the sheet and read the same flag, so both always agree.
 * deps: { env, gateway, progress (evolution-progress), act(card, target, item) → handles − / + / check / Finish }
 */
export function createQuestTracker({ env, gateway, act }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const doc = env.document;
  let root = null;
  let drawing = false;
  let again = false;

  const state = () => readPins(env.game.user?._source?.flags?.[MODULE_ID]?.questPins ?? env.game.user?.flags?.[MODULE_ID]?.questPins);
  const save = (next) => {
    const { schemaVersion, pins, dock } = next;
    return gateway.updateFlag(env.game.user, "questPins", () => ({ schemaVersion, pins, dock }), { context: { action: "quest-pins" } });
  };
  const itemOf = (uuid) => { try { return env.foundry.utils.fromUuidSync(uuid); } catch { return null; } };

  /** Whether a pinned quest still exists (its item, evolution and quest). A hidden one still exists. */
  function exists(pin) {
    const item = itemOf(pin.item);
    const evo = item ? readItemRules(item._source?.flags?.[MODULE_ID]?.item)?.evolutions?.find((e) => e.id === pin.evo) : null;
    return Boolean(evo?.quests.some((q) => q.id === pin.quest));
  }

  /** One pinned quest as this player sees it now, or null (gone, hidden, or locked away). */
  function cardFor(pin) {
    const item = itemOf(pin.item);
    const rules = item ? readItemRules(item._source?.flags?.[MODULE_ID]?.item) : null;
    const evo = rules?.evolutions?.find((e) => e.id === pin.evo);
    const index = evo ? evo.quests.findIndex((q) => q.id === pin.quest) : -1;
    if (index < 0) return null;
    const progress = readProgress(item._source.flags?.[MODULE_ID]?.evolution);
    const isGM = env.game.user.isGM === true;
    if (!visibleParts(evo, rules.evolutions, progress, isGM)?.quests) return null;
    const st = evolutionStatus(evo, rules.evolutions, progress);
    const v = questView(evo, evo.quests[index], index, progress, { L, F, isGM, isOwner: item.isOwner === true, unlocked: st.state === "unlocked", blocked: Boolean(st.blocked), pinned: new Set([`${pin.evo}/${pin.quest}`]), canPin: true });
    return { ...v, compact: true, item: pin.item, evoName: `${item.name} · ${evo.name}` };
  }

  function defaultDock() {
    const side = doc.getElementById("sidebar")?.getBoundingClientRect();
    return { x: Math.round((side?.left ?? env.innerWidth) - CARD_W - 16), y: 12 };
  }

  async function draw() {
    if (drawing) { again = true; return; }
    drawing = true;
    try {
      const s = state();
      // A pin whose item was deleted or given away, or whose quest the GM removed, would sit unseen in the list
      // (and count toward the limit): it is dropped from this player's pins.
      if (env.game.ready && s.pins.some((p) => !exists(p))) { save(prunePins(s, exists)); return; }
      const cards = s.pins.map((p) => ({ pin: p, card: cardFor(p) })).filter((c) => c.card);
      if (!cards.length) { root?.remove(); root = null; return; }
      const vw = env.innerWidth;
      const vh = env.innerHeight;
      const d = s.dock.x === null ? defaultDock() : s.dock;
      const dock = clampTo(d.x, d.y, CARD_W, 40, vw, vh);
      const data = {
        collapsed: s.dock.collapsed, dock,
        docked: cards.filter((c) => c.pin.x === undefined).map((c) => c.card),
        loose: cards.filter((c) => c.pin.x !== undefined).map((c) => ({ ...clampTo(c.pin.x, c.pin.y, CARD_W, 90, vw, vh), quest: c.card }))
      };
      const html = await env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/evolutions/tracker.hbs`, data);
      if (!root) {
        root = doc.createElement("div");
        root.className = "bxf bxf-qtrack";
        doc.body.append(root);
        wire(root);
      }
      root.innerHTML = html;
    } finally {
      drawing = false;
      if (again) { again = false; draw(); }
    }
  }

  /** Pin or unpin from a sheet or the tracker. */
  async function toggle(item, evo, quest) {
    // Planned inside the write (the gateway runs one write per user at a time, each on fresh data): two quick
    // toggles both land instead of the second overwriting the first.
    let res = null;
    const out = await gateway.updateFlag(env.game.user, "questPins", (cur) => {
      res = togglePin(readPins(cur), { item: item.uuid ?? item, evo, quest });
      if (!res.ok) return cur;
      const { schemaVersion, pins, dock } = res.state;
      return { schemaVersion, pins, dock };
    }, { context: { action: "quest-pins" } });
    if (res && !res.ok) return res;
    if (out.ok && !out.cancelled && res?.pinned) notices.info(L("BUXA.Evo.Track.pinned"));
    return out.ok && !out.cancelled ? { ok: true } : { ok: false, reason: "write-failed" };
  }

  // Dragging: the stack by its header; a card by its head (out of the stack, around, or back onto the stack).
  function wire(el) {
    el.addEventListener("click", async (e) => {
      if (e.target.closest("[data-qdock-fold]")) return save(collapseDock(state(), !state().dock.collapsed));
      const card = e.target.closest("[data-evo-quest]");
      if (!card) return;
      const item = itemOf(card.dataset.evoItem);
      if (!item) return;
      const [evo, quest] = card.dataset.evoQuest.split("/");
      if (e.target.closest("[data-evo-pin]")) return toggle(item, evo, quest);
      await act(card, e.target, item);
    });
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest("button")) return;
      const dockHead = e.target.closest("[data-qdock-drag]");
      const head = e.target.closest(".bxf-q__head");
      if (!dockHead && !head) return;
      const box = (dockHead ? dockHead.closest("[data-qdock]") : head.closest(".bxf-q")).getBoundingClientRect();
      const card = head?.closest("[data-evo-quest]");
      const dx = e.clientX - box.left;
      const dy = e.clientY - box.top;
      const moving = dockHead ? dockHead.closest("[data-qdock]") : (head.closest("[data-qloose]") ?? head.closest(".bxf-q"));
      let moved = false;
      let ghost = null;
      const onMove = (m) => {
        if (!moved && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 5) return;
        if (!moved) {
          moved = true;
          // A card leaving the stack is dragged as a copy; the stack stays put until it is dropped.
          if (!dockHead && !head.closest("[data-qloose]")) { ghost = moving.cloneNode(true); ghost.classList.add("is-ghost"); ghost.style.width = `${box.width}px`; el.append(ghost); }
        }
        const t = ghost ?? moving;
        t.style.position = "fixed";
        t.style.left = `${m.clientX - dx}px`;
        t.style.top = `${m.clientY - dy}px`;
      };
      const onUp = (u) => {
        doc.removeEventListener("pointermove", onMove);
        doc.removeEventListener("pointerup", onUp);
        ghost?.remove();
        if (!moved) return;
        const x = u.clientX - dx;
        const y = u.clientY - dy;
        if (dockHead) return save(moveDock(state(), x, y));
        const [evo, quest] = card.dataset.evoQuest.split("/");
        const target = { item: card.dataset.evoItem, evo, quest };
        const over = el.querySelector("[data-qdock]")?.getBoundingClientRect();
        const onDock = over && u.clientX >= over.left && u.clientX <= over.right && u.clientY >= over.top && u.clientY <= over.bottom + 20;
        return save(onDock ? placePin(state(), target, null, null) : placePin(state(), target, x, y));
      };
      doc.addEventListener("pointermove", onMove);
      doc.addEventListener("pointerup", onUp);
    });
  }

  const pinned = () => new Set(state().pins.map((p) => `${p.evo}/${p.quest}`));
  /** "evo/quest" pinned for one item (the sheet's pin buttons). */
  const setFor = (uuid) => new Set(state().pins.filter((p) => p.item === uuid).map((p) => `${p.evo}/${p.quest}`));
  const watching = (item) => state().pins.some((p) => p.item === item?.uuid);

  env.Hooks.on("updateUser", (user, changes) => { if (user.id === env.game.user.id && changes?.flags?.[MODULE_ID]?.questPins !== undefined) draw(); });
  env.Hooks.on("updateItem", (item, changes) => { if (watching(item) && (changes?.flags?.[MODULE_ID] || changes?.name)) draw(); });
  env.Hooks.on("deleteItem", (item) => { if (watching(item)) draw(); });
  env.Hooks.once("ready", () => draw());
  env.addEventListener?.("resize", () => { if (root) draw(); });

  return { draw, toggle, pinned, setFor, key: pinKey };
}
