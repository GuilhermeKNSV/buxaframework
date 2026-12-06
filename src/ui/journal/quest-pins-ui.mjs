import { MODULE_ID } from "../../data/module.mjs";
import { readQuest, questView, objectiveDone } from "../../core/journal/quest.mjs";

/**
 * Pinned quest journals (board 99): each player's own small list on screen, apart from the item-quest tracker.
 * User flag `journalQuestPins`: [JournalEntry id]. Shows each quest's name in its rarity colour and the first
 * objective not done yet (with its counter). Click a quest: the codex opens at it. Drag the header to move the list.
 * deps: { env, open(entryId) }
 */
export function createQuestPins({ env, open }) {
  const doc = env.document;
  const L = (k) => env.game.i18n.localize(k);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const list = () => { const v = env.game.user?.getFlag?.(MODULE_ID, "journalQuestPins"); return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []; };
  let el = null;
  let pos = null;
  try { pos = JSON.parse(env.localStorage?.getItem?.("bxf-qpins-pos") ?? "null"); } catch { pos = null; }

  const has = (id) => list().includes(id);
  // One toggle at a time (this player's own flag): each reads the list the one before saved, so none is lost.
  let line = Promise.resolve();
  function toggle(id) {
    const run = line.then(async () => {
      const now = list();
      await env.game.user.setFlag(MODULE_ID, "journalQuestPins", now.includes(id) ? now.filter((x) => x !== id) : [...now, id].slice(-8));
      draw();
    });
    line = run.catch(() => {});
    return run;
  }

  function draw() {
    const entries = list().map((id) => env.game.journal?.get(id)).filter((e) => e?.visible && e._source?.flags?.[MODULE_ID]?.journal?.type === "quest");
    if (!entries.length) { el?.remove(); el = null; return; }
    if (!el) {
      el = doc.createElement("div");
      el.className = "bxf bxf-qpins";
      doc.body.append(el);
      el.addEventListener("click", (e) => { const q = e.target.closest("[data-qpin]"); if (q) open(q.dataset.qpin); });
      el.addEventListener("pointerdown", (e) => {
        if (!e.target.closest(".bxf-qpins__head")) return;
        const r = el.getBoundingClientRect();
        const dx = e.clientX - r.left;
        const dy = e.clientY - r.top;
        const move = (m) => { pos = { x: Math.max(0, m.clientX - dx), y: Math.max(0, m.clientY - dy) }; el.style.left = `${pos.x}px`; el.style.top = `${pos.y}px`; el.style.right = "auto"; };
        const up = () => { doc.removeEventListener("pointermove", move); try { env.localStorage?.setItem?.("bxf-qpins-pos", JSON.stringify(pos)); } catch { /* private mode */ } };
        doc.addEventListener("pointermove", move);
        doc.addEventListener("pointerup", up, { once: true });
      });
    }
    if (pos) { el.style.left = `${pos.x}px`; el.style.top = `${pos.y}px`; el.style.right = "auto"; }
    el.innerHTML = `<div class="bxf-qpins__head">${esc(L("BUXA.Jr.Q.Pinned"))}</div>${entries.map((e) => {
      const q = questView(readQuest(e._source.flags[MODULE_ID].journal.quest), e.isOwner === true);
      const next = q.objectives.find((o) => !objectiveDone(o) && !o.hidden);
      const line = next ? `${esc(next.text)}${next.kind === "counter" ? ` · ${next.have} / ${next.need}` : ""}` : esc(L(`BUXA.Jr.Q.Status.${q.status}`));
      const bar = next?.kind === "counter" ? `<span class="bxf-qpins__bar"><span style="width:${Math.round((next.have / next.need) * 100)}%"></span></span>` : "";
      return `<button type="button" class="bxf-qpins__q" data-qpin="${e.id}" style="--q: var(--bxf-rarity-${q.rarity}-name)"><b>${esc(e.name)}</b><span>${line}</span>${bar}</button>`;
    }).join("")}`;
  }

  function mount() {
    env.Hooks.on("updateJournalEntry", () => draw());
    env.Hooks.on("deleteJournalEntry", () => draw());
    env.Hooks.on("updateUser", (u) => { if (u.id === env.game.user.id) draw(); });
    draw();
  }

  return { has, toggle, mount, draw };
}
