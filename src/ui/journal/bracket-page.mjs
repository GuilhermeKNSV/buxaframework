import { MODULE_ID } from "../../data/module.mjs";
import { BRACKET_MAX, champion, readBracket, rounds, seed, setWinner, sideHidden, toggleMatch, toggleSlot } from "../../core/journal/bracket.mjs";
import { esc } from "../../core/html.mjs";
import { floatMenu, pointAt } from "../base/float.mjs";
import { notices } from "../base/notices.mjs";

/**
 * Tournament journals (board 126 A). First the participants as portraits (picked from a list or dropped from the
 * sidebar), then the bracket: the GM clicks who won, again to undo, and right-clicks to hide someone or a whole match.
 * Players see "???" for what is hidden, and the champion once the final is decided.
 * deps: { env, gateway, act (journal-actions), menus }
 */
export function createBracketPage({ env, gateway, act, menus }) {
  const { L } = act;
  const now = (entry) => readBracket(act.rawOf(entry)?.bracket);
  // The results are replaced whole: a result that was undone has to go, and an update only adds.
  const save = (entry, b) => {
    const at = `flags.${MODULE_ID}.journal.bracket`;
    const { winners, ...rest } = b;
    const changes = Object.fromEntries(Object.entries(rest).map(([k, v]) => [`${at}.${k}`, v]));
    return gateway.update(entry, { ...changes, [`${at}.winners`]: env.foundry.data.operators.ForcedReplacement.create(winners) }, { context: { action: "journal-bracket" } });
  };
  const actorOf = (uuid) => { try { return uuid ? env.foundry.utils.fromUuidSync(uuid) : null; } catch { return null; } };
  const face = (img, cls = "") => (img ? `<img src="${esc(img)}" alt="" loading="lazy"${cls}>` : `<i class="fa-solid fa-user" aria-hidden="true"${cls}></i>`);

  const setup = (b) => `<div class="bxf-jb is-setup" data-drop>${b.draft.map((u) => { const a = actorOf(u); return `<div class="bxf-jb__who" data-key="${esc(u)}">${face(a?.img)}<b>${esc(a?.name ?? "?")}</b><button type="button" class="bxf-cx__ico" data-drop-who="${esc(u)}" aria-label="${esc(L("BUXA.Pl.Menu.Remove"))}"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div>`; }).join("")}<button type="button" class="bxf-jb__who is-add" data-key="add" data-add><i class="fa-solid fa-plus" aria-hidden="true"></i><b>${esc(L("BUXA.Jr.Br.Add"))}</b></button></div>`;

  function draw(entry) {
    const gm = entry.isOwner;
    const b = now(entry);
    if (!b.slots.length) return gm ? setup(b) : `<p class="bxf-cx__none">${esc(L("BUXA.Jr.Br.NotYet"))}</p>`;
    const rs = rounds(b);
    const read = (match, side) => {
      if (!gm && sideHidden(b, match, side)) return { text: "???", quiet: true };
      if (side.pending) return { text: "", quiet: true };
      if (side.bye) return { text: L("BUXA.Jr.Br.Bye"), quiet: true };
      const a = actorOf(side.uuid);
      return { text: a?.name ?? "?", img: a?.img };
    };
    const title = (r) => (r === rs.length - 1 ? L("BUXA.Jr.Br.Final") : r === rs.length - 2 ? L("BUXA.Jr.Br.Semi") : `${L("BUXA.Jr.Br.Round")} ${r + 1}`);
    const cols = rs.map((list, r) => `<section class="bxf-jb__col${r ? "" : " is-first"}" data-key="r-${r}"><h4>${esc(title(r))}</h4>${list.map((match) => `<div class="bxf-jb__match${match.winner !== null ? " is-done" : ""}${gm && b.hiddenMatches.includes(match.key) ? " is-hidden" : ""}" data-key="m-${match.key}">${match.sides.map((side, k) => {
      const n = read(match, side);
      const cls = `${match.winner === k ? " is-won" : match.winner !== null ? " is-lost" : ""}${n.quiet ? " is-quiet" : ""}${gm && sideHidden(b, match, side) ? " is-hidden" : ""}`;
      return `<button type="button" class="bxf-jb__side${cls}" data-match="${match.key}" data-side="${k}"${side.slot !== null && !n.quiet ? ` data-slot="${side.slot}" data-uuid="${esc(side.uuid)}"` : ""}${n.quiet ? " disabled" : ""}>${n.quiet ? "<i></i>" : face(n.img)}<span>${esc(n.text)}</span></button>`;
    }).join("")}</div>`).join("")}</section>`).join("");
    const final = rs.at(-1)[0];
    const won = champion(b);
    const known = won && (gm || !sideHidden(b, final, final.sides[final.winner]));
    const best = known ? actorOf(won) : null;
    return `<div class="bxf-jb"><div class="bxf-jb__grid">${cols}<section class="bxf-jb__col is-champ" data-key="champ"><div class="bxf-jb__champ${best ? " is-crowned" : ""}" data-key="${esc(best ? won : "none")}">${best ? face(best.img) : '<i class="fa-solid fa-trophy" aria-hidden="true"></i>'}<small>${esc(L("BUXA.Jr.Br.Champion"))}</small>${best || won ? `<b>${esc(best?.name ?? "???")}</b>` : ""}</div></section></div></div>`;
  }

  function foot(entry) {
    const b = now(entry);
    if (!entry.isOwner || b.slots.length || b.draft.length < 2) return "";
    return `<footer class="bxf-cx__foot"><button type="button" class="bxf-k-btn" data-start="order">${esc(L("BUXA.Jr.Br.Start"))}</button><button type="button" class="bxf-k-btn is-go" data-start="shuffle">${esc(L("BUXA.Jr.Br.Shuffle"))}</button></footer>`;
  }

  const setDraft = (entry, draft) => save(entry, { ...now(entry), draft: [...new Set(draft)].slice(0, BRACKET_MAX) });
  function addWho(entry, at) {
    const { draft } = now(entry);
    menus.pickFrom({
      at, title: L("BUXA.Jr.Br.Add"), many: true,
      items: [...env.game.actors].filter((a) => a.type !== "group").map((a) => ({ id: a.uuid, name: a.name, img: a.img, on: draft.includes(a.uuid) })).sort((x, y) => x.name.localeCompare(y.name)),
      pick: (id) => { const list = now(entry).draft; return setDraft(entry, list.includes(id) ? list.filter((u) => u !== id) : [...list, id]); }
    });
  }
  /** Its sheet when the viewer may open it, else its portrait. */
  function showActor(uuid) {
    const a = actorOf(uuid);
    if (!a) return;
    if (a.testUserPermission(env.game.user, "LIMITED")) a.sheet.render({ force: true });
    else new env.foundry.applications.apps.ImagePopout({ src: a.img, window: { title: a.name } }).render({ force: true });
  }
  function sideMenu(entry, el, at) {
    const b = now(entry);
    const slot = Number(el.dataset.slot);
    const { match } = el.dataset;
    const eye = (hidden) => L(hidden ? "BUXA.Jr.RevealPlayers" : "BUXA.Jr.HidePlayers");
    floatMenu({
      env, at, title: actorOf(el.dataset.uuid)?.name ?? "?",
      items: [{ act: "open", label: L("BUXA.Jr.Open") }, { act: "one", label: eye(b.hiddenSlots.includes(slot)) }, { act: "match", label: L(b.hiddenMatches.includes(match) ? "BUXA.Jr.Br.ShowMatch" : "BUXA.Jr.Br.HideMatch") }],
      pick(what) {
        if (what === "open") showActor(el.dataset.uuid);
        if (what === "one") save(entry, toggleSlot(now(entry), slot));
        if (what === "match") save(entry, toggleMatch(now(entry), match));
      }
    });
  }

  function wire(root, entry, cx) {
    const { signal } = cx;
    root.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (!entry.isOwner) { if (b.dataset.uuid) showActor(b.dataset.uuid); return; }
      if (b.dataset.match) save(entry, setWinner(now(entry), b.dataset.match, Number(b.dataset.side)));
      if (b.dataset.dropWho) setDraft(entry, now(entry).draft.filter((u) => u !== b.dataset.dropWho));
      if ("add" in b.dataset) addWho(entry, b.getBoundingClientRect());
      if (b.dataset.start) save(entry, { ...seed(now(entry).draft, b.dataset.start === "shuffle" ? Math.random : null), draft: [] });
    }, { signal });
    if (!entry.isOwner) return;
    root.addEventListener("contextmenu", (e) => {
      const side = e.target.closest("[data-slot]");
      if (side) { e.preventDefault(); sideMenu(entry, side, pointAt(e)); }
    }, { signal });
    root.addEventListener("dragover", (e) => { if (root.querySelector("[data-drop]")) e.preventDefault(); }, { signal });
    root.addEventListener("drop", async (e) => {
      if (!root.querySelector("[data-drop]")) return;
      e.preventDefault();
      let data = null;
      try { data = JSON.parse(e.dataTransfer?.getData("text/plain") || "null"); } catch { /* not a document */ }
      if (data?.type === "Actor" && data.uuid) setDraft(entry, [...now(entry).draft, data.uuid]);
      // A whole folder of actors joins at once.
      if (data?.type === "Folder" && data.uuid) { const f = await env.foundry.utils.fromUuid(data.uuid); if (f?.type === "Actor") setDraft(entry, [...now(entry).draft, ...f.contents.map((a) => a.uuid)]); }
    }, { signal });
  }

  const menu = (entry) => (entry.isOwner && now(entry).slots.length ? [{ act: "reset", label: L("BUXA.Jr.Br.Reset") }] : []);
  async function pick(entry, what) {
    if (what !== "reset") return;
    const was = now(entry);
    await save(entry, { slots: [], winners: {}, hiddenSlots: [], hiddenMatches: [], draft: was.slots.filter(Boolean) });
    notices.undo(L("BUXA.Jr.Br.WasReset"), () => save(entry, was), L("BUXA.Jr.Undo"));
  }

  return { draw, foot, wire, menu, pick };
}
