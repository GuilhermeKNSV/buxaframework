import { parseAmount } from "../../core/hud/amounts.mjs";
import { readAdjust, changeAdjust, writeAdjust, adjustedTotal, isAdjusted } from "../../core/chat/roll-adjust.mjs";
import { notices } from "../base/notices.mjs";

const STEPS = [-5, -1, 1, 5];

/**
 * Right-click a roll result in chat (board 120 A, owner 2026-12-13; GM only): a small panel beside the tile changes the
 * number before it is dragged (−5 −1 +1 +5, or typed +3 / −2 / =20) and lists every player character with their damage
 * reduction and what they would take. Clicking a player takes their DR off (again: puts it back); dropped on that player,
 * their DR is then not taken a second time (ui/chat/roll-drag). The change is saved on the message, so everyone sees it.
 * deps: { env, drOf(actor) → number, players() → Actor[] (default: characters a player owns) } → { open({ message, index, base, anchor }), close }
 */
export function createRollAdjust({ env, drOf = () => 0, players = null }) {
  const doc = env.document;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const esc = (s) => env.foundry.utils.escapeHTML(String(s ?? ""));
  const box = doc.createElement("div");
  box.className = "bxf bxf-radj";
  box.hidden = true;
  box.setAttribute("role", "dialog");
  let state = null;
  let busy = false;

  const playerList = () => players?.() ?? (env.game.actors?.contents ?? []).filter((a) => a.type === "character" && a.hasPlayerOwner);
  const flagOf = (m) => m.flags?.buxaframework?.adjust;
  const current = () => readAdjust(flagOf(state.message), state.index);
  const drSafe = (a) => { try { return Math.max(0, Math.round(drOf(a)) || 0); } catch { return 0; } };

  function draw() {
    if (!state) return;
    const a = current();
    const before = a.set ?? (Number(state.base) || 0) + a.delta;
    const rows = playerList().map((p) => {
      const dr = drSafe(p);
      const on = a.dr?.uuid === p.uuid;
      return `<button type="button" class="bxf-radj__pr${on ? " is-on" : ""}" data-radj-dr="${esc(p.uuid)}" aria-pressed="${on}"><img src="${esc(p.img)}" alt=""><span>${esc(p.name)}</span><small>${esc(F("BUXA.Roll.Adjust.Dr", { n: dr }))}</small><b>${Math.max(0, before - dr)}</b></button>`;
    }).join("");
    box.innerHTML = `<div class="bxf-radj__top">${STEPS.slice(0, 2).map(step).join("")}<b class="bxf-radj__n">${adjustedTotal(state.base, a)}</b>${STEPS.slice(2).map(step).join("")}</div>
      <input type="text" class="bxf-radj__in" data-radj-in placeholder="${esc(L("BUXA.Roll.Adjust.Type"))}" aria-label="${esc(L("BUXA.Roll.Adjust.TypeLabel"))}" autocomplete="off" spellcheck="false">
      <div class="bxf-radj__cap">${esc(L("BUXA.Roll.Adjust.DrTitle"))}</div>
      ${rows || `<p class="bxf-radj__none">${esc(L("BUXA.Roll.Adjust.NoPlayers"))}</p>`}
      ${isAdjusted(a) ? `<button type="button" class="bxf-radj__reset" data-radj-reset>${esc(L("BUXA.Roll.Adjust.Reset"))}</button>` : ""}`;
    if (!box.parentElement) doc.body.append(box);
    box.hidden = false;
    place();
  }
  const step = (n) => `<button type="button" class="bxf-radj__st" data-radj-step="${n}">${n > 0 ? `+${n}` : `−${-n}`}</button>`;

  /** Beside the tile: left of the chat (it sits at the right edge), else right of it; never off screen. */
  function place() {
    const r = state.anchor.isConnected ? state.anchor.getBoundingClientRect() : state.rect;
    state.rect = r;
    const w = box.offsetWidth;
    const h = box.offsetHeight;
    const left = r.left - w - 8 >= 8 ? r.left - w - 8 : Math.min(r.right + 8, env.innerWidth - w - 8);
    const top = Math.min(Math.max(8, r.top), env.innerHeight - h - 8);
    Object.assign(box.style, { left: `${Math.max(8, left)}px`, top: `${top}px` });
  }

  async function change(op) {
    if (!state || busy) return;
    const next = changeAdjust(current(), op);
    busy = true;
    try { await state.message.update({ "flags.buxaframework.adjust": writeAdjust(flagOf(state.message), state.index, next) }); }
    catch (error) { console.error("Buxa | roll change failed", error); notices.warn(L("BUXA.Roll.Adjust.Failed")); }
    finally { busy = false; }
    draw();
  }

  function open({ message, index, base, anchor }) {
    if (!env.game.user?.isGM || !message || !Number.isFinite(Number(base))) return;
    state = { message, index, base: Number(base), anchor, rect: anchor.getBoundingClientRect() };
    draw();
    box.querySelector("[data-radj-in]")?.focus({ preventScroll: true });
  }

  function close() {
    state = null;
    box.hidden = true;
    box.replaceChildren();
  }

  box.addEventListener("click", (e) => {
    const t = e.target;
    const st = t.closest?.("[data-radj-step]");
    if (st) return change({ kind: "step", n: Number(st.dataset.radjStep) });
    const pr = t.closest?.("[data-radj-dr]");
    if (pr) {
      const actor = playerList().find((p) => p.uuid === pr.dataset.radjDr);
      return actor ? change({ kind: "dr", uuid: actor.uuid, name: actor.name, value: drSafe(actor) }) : undefined;
    }
    if (t.closest?.("[data-radj-reset]")) return change({ kind: "reset" });
    return undefined;
  });
  box.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); return close(); }
    if (e.key !== "Enter" || !e.target.matches?.("[data-radj-in]")) return;
    e.preventDefault();
    const parsed = parseAmount(e.target.value, "set");
    if (!parsed.ok || parsed.dice) return notices.warn(L("BUXA.Roll.Adjust.Bad"));
    change({ kind: "typed", parsed }).then(() => box.querySelector("[data-radj-in]")?.focus({ preventScroll: true }));
  });
  // Closes on a press elsewhere (a right-click on another result opens it there instead), or when the message goes.
  doc.addEventListener("pointerdown", (e) => { if (state && !box.contains(e.target)) close(); }, true);
  env.Hooks?.on?.("deleteChatMessage", (m) => { if (state?.message?.id === m.id) close(); });

  return { open, close };
}
