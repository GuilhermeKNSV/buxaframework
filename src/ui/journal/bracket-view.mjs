import { MODULE_ID } from "../../data/module.mjs";
import { readBracket, rounds, champion, seed, setWinner, toggleSlot, toggleMatch, sideHidden, BRACKET_MAX } from "../../core/journal/bracket.mjs";

/**
 * Tournament journals in the codex (board 97). The GM picks actors (drop them on the bracket or choose from the
 * list), shuffles, then clicks a name to make it the winner (click again to undo). Right-click a name: hide or
 * reveal that participant; "Hide" on a match hides the whole match. Players see "???" for what is hidden, and the
 * champion card once the final is decided.
 * deps: { env, gateway } → { context(entry, codex), wire(root, entry, codex) }
 */
export function createBracketView({ env, gateway }) {
  const L = (k) => env.game.i18n.localize(k);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const rawOf = (entry) => entry?._source?.flags?.[MODULE_ID]?.journal?.bracket;
  const save = (entry, b) => gateway.update(entry, { [`flags.${MODULE_ID}.journal.bracket`]: b }, { context: { action: "journal-bracket" } });
  const actorOf = (uuid) => (uuid ? env.foundry.utils.fromUuidSync?.(uuid) ?? null : null);

  async function context(entry, codex) {
    const gm = entry.isOwner === true;
    const b = readBracket(rawOf(entry));
    const draft = codex.bracketDraft ?? [];
    if (!b.slots.length) {
      if (!gm) return { bracketHtml: `<p class="bxf-cx__none">${esc(L("BUXA.Jr.Br.NotYet"))}</p>` };
      const actors = (env.game.actors?.contents ?? []).filter((a) => !draft.includes(a.uuid)).map((a) => ({ uuid: a.uuid, name: a.name })).sort((x, y) => x.name.localeCompare(y.name));
      const chips = draft.map((u) => `<button type="button" class="bxf-chip is-on" data-br-unpick="${esc(u)}">${esc(actorOf(u)?.name ?? "?")} ✕</button>`).join("");
      return { bracketHtml: `<div class="bxf-br is-setup" data-br-drop><p class="bxf-cx__hint">${esc(L("BUXA.Jr.Br.SetupHint"))}</p>
<div class="bxf-br__picked">${chips || `<span class="bxf-cx__none">${esc(L("BUXA.Jr.Br.NoneYet"))}</span>`}</div>
<div class="bxf-br__row"><select data-br-pick aria-label="${esc(L("BUXA.Jr.Br.Add"))}"><option value="">${esc(L("BUXA.Jr.Br.Add"))}</option>${actors.map((a) => `<option value="${esc(a.uuid)}">${esc(a.name)}</option>`).join("")}</select>
<button type="button" data-br-start="order"${draft.length < 2 ? " disabled" : ""}>${esc(L("BUXA.Jr.Br.Start"))}</button><button type="button" data-br-start="shuffle"${draft.length < 2 ? " disabled" : ""}>${esc(L("BUXA.Jr.Br.Shuffle"))}</button></div></div>` };
    }
    const rs = rounds(b);
    const name = (match, side) => {
      if (!gm && sideHidden(b, match, side)) return { text: "???", img: "", q: true };
      if (side.pending) return { text: L("BUXA.Jr.Br.Waiting"), img: "", q: true };
      if (side.bye) return { text: L("BUXA.Jr.Br.Bye"), img: "", q: true };
      const a = actorOf(side.uuid);
      return { text: a?.name ?? "?", img: a?.img ?? "", q: false };
    };
    const cols = rs.map((list, r) => `<div class="bxf-br__col"><div class="bxf-br__round">${esc(r === rs.length - 1 ? L("BUXA.Jr.Br.Final") : r === rs.length - 2 ? L("BUXA.Jr.Br.Semi") : `${L("BUXA.Jr.Br.Round")} ${r + 1}`)}</div>${list.map((match) => {
      const sides = match.sides.map((side, k) => {
        const n = name(match, side);
        const cls = ["bxf-br__side", match.winner === k ? "is-won" : "", match.winner !== null && match.winner !== k ? "is-lost" : "", n.q ? "is-q" : "", gm && sideHidden(b, match, side) ? "is-hidden" : ""].filter(Boolean).join(" ");
        const can = gm && side.uuid ? ` data-br-win="${match.key}" data-side="${k}"${side.slot !== null ? ` data-slot="${side.slot}"` : ""}` : "";
        return `<button type="button" class="${cls}"${can}${can ? "" : " disabled"}>${n.img ? `<img src="${esc(n.img)}" alt="">` : `<span class="bxf-br__ph"></span>`}<span class="bxf-br__n">${esc(n.text)}</span></button>`;
      }).join("");
      const hide = gm ? `<button type="button" class="bxf-br__mhide" data-br-mhide="${match.key}">${esc(L(b.hiddenMatches.includes(match.key) ? "BUXA.Jr.Reveal" : "BUXA.Jr.Hide"))}</button>` : "";
      return `<div class="bxf-br__match${match.winner !== null ? " is-done" : ""}${gm && b.hiddenMatches.includes(match.key) ? " is-hidden" : ""}">${sides}${hide}</div>`;
    }).join("")}</div>`).join("");
    const champ = champion(b);
    const ca = champ ? actorOf(champ) : null;
    const champHtml = `<div class="bxf-br__champ${ca ? " is-crowned" : ""}">${ca?.img ? `<img src="${esc(ca.img)}" alt="">` : `<span class="bxf-br__ph is-big"></span>`}<b>${esc(L("BUXA.Jr.Br.Champion"))}</b><span>${esc(ca?.name ?? L("BUXA.Jr.Br.TBD"))}</span></div>`;
    const tools = gm ? `<div class="bxf-br__row"><span class="bxf-cx__hint">${esc(L("BUXA.Jr.Br.Hint"))}</span><button type="button" data-br-reset>${esc(L("BUXA.Jr.Br.Reset"))}</button></div>` : "";
    return { bracketHtml: `<div class="bxf-br">${tools}<div class="bxf-br__grid">${cols}<div class="bxf-br__col is-champ">${champHtml}</div></div></div>` };
  }

  function wire(root, entry, codex) {
    const box = root.querySelector(".bxf-br");
    if (!box || entry.isOwner !== true) return;
    let b = readBracket(rawOf(entry));
    const commit = async (next) => { b = next; await save(entry, next); codex.render(); };
    box.addEventListener("click", async (e) => {
      const win = e.target.closest("[data-br-win]");
      if (win) return commit(setWinner(b, win.dataset.brWin, Number(win.dataset.side)));
      const mh = e.target.closest("[data-br-mhide]");
      if (mh) return commit(toggleMatch(b, mh.dataset.brMhide));
      const un = e.target.closest("[data-br-unpick]");
      if (un) { codex.bracketDraft = (codex.bracketDraft ?? []).filter((u) => u !== un.dataset.brUnpick); return codex.render(); }
      const st = e.target.closest("[data-br-start]");
      if (st) { const next = seed(codex.bracketDraft ?? [], st.dataset.brStart === "shuffle" ? Math.random : null); codex.bracketDraft = []; return commit(next); }
      if (e.target.closest("[data-br-reset]")) {
        const ok = await env.foundry.applications.api.DialogV2.confirm({ window: { title: L("BUXA.Jr.Br.Reset") }, content: `<p>${esc(L("BUXA.Jr.Br.ResetAsk"))}</p>` });
        if (ok) { codex.bracketDraft = b.slots.filter(Boolean); return commit({ slots: [], winners: {}, hiddenSlots: [], hiddenMatches: [] }); }
      }
      return undefined;
    });
    box.addEventListener("contextmenu", (e) => {
      const side = e.target.closest("[data-slot]");
      if (!side) return;
      e.preventDefault();
      commit(toggleSlot(b, Number(side.dataset.slot)));
    });
    box.querySelector("[data-br-pick]")?.addEventListener("change", (e) => {
      if (!e.target.value) return;
      codex.bracketDraft = [...(codex.bracketDraft ?? []), e.target.value].slice(0, BRACKET_MAX);
      codex.render();
    });
    // Actors dropped from the sidebar join the list.
    const drop = root.querySelector("[data-br-drop]");
    drop?.addEventListener("dragover", (e) => e.preventDefault());
    drop?.addEventListener("drop", (e) => {
      e.preventDefault();
      let data;
      try { data = JSON.parse(e.dataTransfer.getData("text/plain")); } catch { return; }
      if (data?.type !== "Actor" || !data.uuid) return;
      const now = codex.bracketDraft ?? [];
      if (!now.includes(data.uuid)) codex.bracketDraft = [...now, data.uuid].slice(0, BRACKET_MAX);
      codex.render();
    });
  }

  return { context, wire };
}
