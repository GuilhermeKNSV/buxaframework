import { MODULE_ID } from "../../data/module.mjs";
import { angleAt, boardEdit, boardView, BOARD_BGS, BOARD_H, BOARD_PINS, BOARD_W, BOARD_WALLS, freeSpot, lookOf, mergePlayerEdit, readBoard, THING_LOOKS, THING_W } from "../../core/journal/board.mjs";
import { esc } from "../../core/html.mjs";
import { floatBox, floatMenu, pointAt } from "../base/float.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { cross, flip, seg } from "../base/kit.mjs";
import { notices } from "../base/notices.mjs";
import { createBoardPaper } from "./board-paper.mjs";
import { TYPE_ICON } from "./journal-actions.mjs";
import { panZoom } from "./pan-zoom.mjs";

/**
 * Board journals (boards 99, 106, 126 A): a notice board that fills the page; wheel to zoom, drag its empty wood to look
 * around. Editors (the GM, or everyone when the board allows it) pin pictures, notes, posters and journals with the tools at
 * the left, drop items, skills and journals from the sidebar, drag things, turn and size them by their corners, and tie
 * strings. Everyone clicks a thing to open it. Players' changes and takes go through the GM ("journal.act" → handle()).
 * deps: { env, gateway, act (journal-actions), menus, ask(entry, payload) → { ok }, open(id), rewardName(reward) }
 */
export function createBoardPage({ env, gateway, act, menus, ask, open, rewardName }) {
  const { L } = act;
  const paper = createBoardPaper({ env, act, rewardName });
  const now = (entry) => readBoard(act.rawOf(entry)?.board);
  const canEdit = (entry, b = now(entry)) => entry.isOwner || b.edit === "all";
  async function save(entry, next) {
    if (entry.isOwner) return gateway.update(entry, { [`flags.${MODULE_ID}.journal.board`]: next }, { context: { action: "journal-board" } });
    const r = await ask(entry, { action: "save", board: next });
    return r?.ok ? undefined : notices.warn(L("BUXA.Jr.Q.NeedGm"));
  }
  const edit = (entry, ...ops) => save(entry, ops.reduce(boardEdit, now(entry)));
  const change = (entry, id, patch) => edit(entry, { kind: "set", id, patch });

  function draw(entry, cx) {
    const gm = entry.isOwner;
    const raw = now(entry);
    const b = boardView(raw, gm);
    const keep = cx.of(entry);
    const editor = canEdit(entry, raw);
    const tool = (name, icon, more = "") => `<button type="button" class="bxf-cx__ico" data-add="${name}"${more} aria-label="${esc(L(`BUXA.Jr.Bd.Tool.${name}`))}"><i class="fa-solid fa-${icon}" aria-hidden="true"></i></button>`;
    const tools = editor ? `<div class="bxf-cx__tools" data-key="tools">${tool("image", "image")}${tool("note", "note-sticky")}${tool("poster", "scroll")}${tool("journal", "book")}<hr>${b.strings ? tool("string", "bezier-curve", ` aria-pressed="${Boolean(keep.string)}"`) : ""}${gm ? tool("settings", "gear") : ""}</div>` : "";
    return `<div class="bxf-bd bg-${b.bg} pin-${b.pin} wall-${b.wall}${b.sign ? " has-sign" : ""}${editor ? " is-editor" : ""}${keep.string ? " is-linking" : ""}">${tools}<div class="bxf-bd__view" data-key="view">${paper.space(entry, b, gm)}</div></div>`;
  }

  async function openThing(entry, t, at) {
    if (t.kind === "journal" || t.kind === "quest") {
      const d = await env.foundry.utils.fromUuid(t.uuid);
      if (d?.visible) open(d.id); else notices.info(L("BUXA.Jr.Bd.NotYours"));
    } else if (t.kind === "image") new env.foundry.applications.apps.ImagePopout({ src: t.src, window: { title: t.text || entry.name } }).render({ force: true });
    else if (t.kind === "item" || t.kind === "skill") {
      const d = await env.foundry.utils.fromUuid(t.uuid);
      if (!d) return;
      if (d.testUserPermission(env.game.user, "OBSERVER")) d.sheet.render({ force: true });
      else new env.CONFIG.Item.documentClass(d.toObject(), { temporary: true }).sheet?.render({ force: true });
    } else if (canEdit(entry)) write(entry, t, at);
  }
  /** The words of a note or a poster. */
  const write = (entry, t, at) => menus.ask({ at, title: L(t.kind === "note" ? "BUXA.Jr.Bd.Note" : "BUXA.Jr.Bd.PText"), value: t.text, max: 400, long: true, done: (text) => change(entry, t.id, { text }) });

  function add(entry, what, at, spot = null) {
    const p = spot ?? freeSpot(now(entry).things);
    const pin = (thing) => edit(entry, { kind: "add", random: Math.random(), thing: { id: env.foundry.utils.randomID(), ...p, ...thing } });
    if (what === "image") pickImage({ type: "image" }).then((src) => (src ? pin({ kind: "image", src }) : undefined));
    if (what === "note") menus.ask({ at, title: L("BUXA.Jr.Bd.Note"), max: 400, long: true, done: (text) => { if (text) pin({ kind: "note", text }); } });
    if (what === "poster") menus.ask({ at, title: L("BUXA.Jr.Bd.PTitle"), max: 40, options: ["Wanted", "Bounty", "Help"].map((k) => L(`BUXA.Jr.Bd.${k}`)), done: (title) => { if (title) pin({ kind: "poster", title }); } });
    if (what === "journal") menus.pickFrom({ at, title: L("BUXA.Jr.Bd.Journal"), items: act.entries().filter((e) => e !== entry).map((e) => ({ id: e.uuid, name: e.name, img: act.contents(e).thumb, icon: TYPE_ICON[act.flagOf(e).type] })).sort((a, b) => a.name.localeCompare(b.name)), pick: (uuid) => pin({ kind: kindOf(paper.docOf(uuid)), uuid }) });
    return pin;
  }
  function kindOf(doc) {
    if (doc?.documentName === "JournalEntry") return act.flagOf(doc).type === "quest" ? "quest" : "journal";
    return ["magic", "passive", "branch", "form"].includes(doc?.flags?.[MODULE_ID]?.item?.kind) ? "skill" : "item";
  }

  function settings(entry, at) {
    const set = (patch) => edit(entry, { kind: "settings", patch });
    const box = floatBox({ env, at, label: L("BUXA.Jr.Bd.Settings"), kind: "bxf-float is-board", onClose: () => env.Hooks.off("updateJournalEntry", hook) });
    const choice = (name, list, value, label) => `<div class="bxf-float__set"><span>${esc(L(label))}</span>${seg(name, list.map((v) => [v, L(`BUXA.Jr.Bd.Opt.${name}.${v}`)]), value, { label: L(label) })}</div>`;
    const redraw = () => {
      const b = now(entry);
      box.el.innerHTML = `<header><b>${esc(L("BUXA.Jr.Bd.Settings"))}</b>${cross("close", L("BUXA.BShop.Close"))}</header>
${choice("bg", BOARD_BGS, b.bg, "BUXA.Jr.Bd.Bg")}${choice("wall", BOARD_WALLS, b.wall, "BUXA.Jr.Bd.Wall")}${choice("pin", BOARD_PINS, b.pin, "BUXA.Jr.Bd.Pins")}${choice("edit", ["gm", "all"], b.edit, "BUXA.Jr.Bd.Who")}
${flip("strings", b.strings, L("BUXA.Jr.Bd.Strings"))}${flip("sign", b.sign, L("BUXA.Jr.Bd.Sign"))}${b.sign ? `<input type="text" class="bxf-k-in" maxlength="40" value="${esc(b.signText)}" placeholder="${esc(entry.name)}" aria-label="${esc(L("BUXA.Jr.Bd.Sign"))}">` : ""}`;
    };
    const hook = env.Hooks.on("updateJournalEntry", (e) => { if (e.id === entry.id) redraw(); });
    box.el.addEventListener("click", async (e) => {
      if (e.target.closest('[data-act="close"]')) return box.close();
      const c = e.target.closest("[data-set]");
      const f = e.target.closest("[data-flip]");
      if (f) return set({ [f.dataset.flip]: !now(entry)[f.dataset.flip] });
      if (!c) return undefined;
      if (c.dataset.set !== "bg" || c.dataset.value !== "image") return set({ [c.dataset.set]: c.dataset.value });
      const src = await box.hold(() => pickImage({ type: "image", current: now(entry).bgImg }));
      return src ? set({ bg: "image", bgImg: src }) : undefined;
    });
    box.el.addEventListener("change", (e) => { if (e.target.matches("input")) set({ signText: e.target.value.trim() }); });
    redraw();
    box.place();
  }

  function thingMenu(entry, t, at) {
    const gm = entry.isOwner;
    const editor = canEdit(entry);
    const linked = ["journal", "quest", "item", "skill"].includes(t.kind);
    const isPaper = Boolean(lookOf(t));
    const poster = t.kind === "poster";
    floatMenu({
      env, at, title: t.title || paper.docOf(t.uuid)?.name || L(`BUXA.Jr.Bd.Kind.${t.kind}`),
      items: [
        (linked || t.kind === "image") && { act: "open", label: L("BUXA.Jr.Open") },
        !gm && linked && t.take === "take" && { act: "take", label: L(`BUXA.Jr.Bd.Take.${t.kind}`) },
        ...(editor ? [
          t.kind === "image" && { act: "caption", label: L("BUXA.Jr.Caption") }, t.kind === "note" && { act: "text", label: L("BUXA.Jr.Q.Edit") },
          poster && { act: "title", label: L("BUXA.Jr.Bd.PTitle") }, poster && { act: "text", label: L("BUXA.Jr.Bd.PText") }, poster && { act: "price", label: L("BUXA.Jr.Bd.PPrice") }, poster && { act: "pic", label: L("BUXA.Jr.Bd.PPic") },
          "-", isPaper && { act: "look", label: L("BUXA.Jr.Bd.LookAs"), value: L(`BUXA.Jr.Bd.Look.${lookOf(t)}`) }, t.kind === "quest" && { act: "seal", label: L(t.seal === "none" ? "BUXA.Jr.Bd.SealOn" : "BUXA.Jr.Bd.SealOff") },
          t.kind === "image" && { act: "frame", label: L(t.frame === "none" ? "BUXA.Jr.Bd.FrameOn" : "BUXA.Jr.Bd.FrameOff") }, t.kind === "image" && { act: "fit", label: L(t.fit === "whole" ? "BUXA.Jr.Bd.FitCover" : "BUXA.Jr.Bd.FitWhole") },
          t.w && { act: "resize", label: L("BUXA.Jr.Bd.SizeReset") }, { act: "front", label: L("BUXA.Jr.Bd.Front") },
          gm && "-", gm && linked && { act: "takeable", label: L(t.take === "take" ? "BUXA.Jr.Bd.MakeLook" : "BUXA.Jr.Bd.MakeTake") }, gm && { act: "hide", label: L(t.hidden ? "BUXA.Jr.RevealPlayers" : "BUXA.Jr.HidePlayers") },
          "-", { act: "remove", label: L("BUXA.Jr.Bd.Remove"), danger: true }
        ] : [])
      ],
      async pick(what, from) {
        const text = (field, label, max = 40) => menus.ask({ at: from, title: L(label), value: t[field], max, done: (v) => change(entry, t.id, { [field]: v }) });
        if (what === "open") openThing(entry, t, at);
        if (what === "take") { const r = await ask(entry, { action: "take", id: t.id }); notices[r?.ok ? "info" : "warn"](L(r?.ok ? `BUXA.Jr.Bd.Took.${t.kind}` : "BUXA.Jr.Q.NeedGm")); }
        if (what === "caption") text("text", "BUXA.Jr.Caption", 120);
        if (what === "text") write(entry, t, from);
        if (what === "title") text("title", "BUXA.Jr.Bd.PTitle");
        if (what === "price") text("price", "BUXA.Jr.Bd.PPrice");
        if (what === "pic") pickImage({ type: "image", current: t.src, allowNone: true }).then((src) => (typeof src === "string" ? change(entry, t.id, { src }) : undefined));
        if (what === "look") floatMenu({ env, at, title: L("BUXA.Jr.Bd.LookAs"), items: THING_LOOKS.map((k) => ({ act: k, label: L(`BUXA.Jr.Bd.Look.${k}`) })), pick: (look) => change(entry, t.id, { look }) });
        if (what === "seal") change(entry, t.id, { seal: t.seal === "none" ? "rarity" : "none" });
        if (what === "frame") change(entry, t.id, { frame: t.frame === "none" ? "wood" : "none" });
        if (what === "fit") change(entry, t.id, { fit: t.fit === "whole" ? "cover" : "whole" });
        if (what === "resize") change(entry, t.id, { w: 0 });
        if (what === "takeable") change(entry, t.id, { take: t.take === "take" ? "look" : "take" });
        if (what === "hide") change(entry, t.id, { hidden: !t.hidden });
        if (what === "front") edit(entry, { kind: "front", id: t.id });
        if (what === "remove") { const was = now(entry); await edit(entry, { kind: "remove", id: t.id }); notices.undo(L("BUXA.Jr.Bd.Removed"), () => save(entry, { ...now(entry), things: [...now(entry).things, t], links: was.links }), L("BUXA.Jr.Undo")); }
      }
    });
  }

  function wire(root, entry, cx) {
    const { signal } = cx;
    const editor = canEdit(entry);
    const keep = cx.of(entry);
    const view = root.querySelector(".bxf-bd__view");
    const space = root.querySelector(".bxf-bd__space");
    const look = panZoom({ env, view, size: { w: BOARD_W, h: BOARD_H }, keep, signal, apply: ({ s, x, y }) => { space.style.transform = `translate(${x}px, ${y}px) scale(${s})`; } });
    const find = (el) => now(entry).things.find((t) => t.id === el?.closest?.("[data-t]")?.dataset.t) ?? null;
    if (keep.string && keep.string !== "first") space.querySelector(`[data-t="${keep.string}"]`)?.classList.add("is-picked");

    root.addEventListener("click", (e) => {
      const b = e.target.closest("[data-add]");
      if (!b) return;
      const at = b.getBoundingClientRect();
      if (b.dataset.add === "string") { keep.string = keep.string ? null : "first"; cx.render(); } else if (b.dataset.add === "settings") settings(entry, at); else add(entry, b.dataset.add, at);
    }, { signal });
    view.addEventListener("keydown", (e) => { const t = find(e.target); if (t && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openThing(entry, t, e.target.getBoundingClientRect()); } }, { signal });

    // Drag to move, the corners to turn and size, a plain click to open (or to tie a string).
    let drag = null;
    view.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.button !== 1) return;
      const el = e.button === 0 ? e.target.closest("[data-t]") : null;
      const t = find(el);
      drag = { el, t, x0: e.clientX, y0: e.clientY, start: look.at(e), moved: false, how: !t ? "look" : !editor ? "none" : e.target.closest("[data-turn]") ? "turn" : e.target.closest("[data-size]") ? "size" : "move", w0: t ? t.w || el.offsetWidth : 0 };
      cx.busy = true;
      view.setPointerCapture(e.pointerId);
    }, { signal });
    view.addEventListener("pointermove", (e) => {
      if (!drag || (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 4)) return;
      drag.moved = true;
      if (drag.how === "look") { look.pan(e.clientX - drag.x0, e.clientY - drag.y0); drag.x0 = e.clientX; drag.y0 = e.clientY; return; }
      const p = look.at(e);
      const { t, el, start } = drag;
      if (drag.how === "turn") { drag.rot = angleAt(t.x, t.y, p.x, p.y) + 45; if (e.shiftKey) drag.rot = Math.round(drag.rot / 15) * 15; el.style.setProperty("--rot", `${drag.rot}deg`); }
      // It grows from its centre, so both sides move.
      if (drag.how === "size") { drag.w = Math.round(Math.min(THING_W.max, Math.max(THING_W.min, drag.w0 + (p.x - start.x) * 2))); el.style.width = `${drag.w}px`; }
      if (drag.how === "move") { drag.x = Math.min(BOARD_W, Math.max(0, t.x + p.x - start.x)); drag.y = Math.min(BOARD_H, Math.max(0, t.y + p.y - start.y)); el.style.left = `${drag.x}px`; el.style.top = `${drag.y}px`; el.classList.add("is-held"); }
    }, { signal });
    const release = async (e) => {
      const d = drag;
      drag = null;
      if (!d) return;
      d.el?.classList.remove("is-held");
      try {
        if (!d.t || e.type === "pointercancel") return;
        const { id } = d.t;
        if (d.moved && d.how === "size") await change(entry, id, { w: d.w });
        else if (d.moved && d.how === "turn") await edit(entry, { kind: "turn", id, rot: ((d.rot + 540) % 360) - 180 });
        else if (d.moved && d.how === "move") await edit(entry, { kind: "move", id, x: d.x, y: d.y }, { kind: "front", id });
        else if (!d.moved && keep.string && editor) {
          const first = keep.string;
          keep.string = first === "first" ? id : "first";
          if (first === "first") cx.render(); else await edit(entry, { kind: "link", a: first, b: id });
        } else if (!d.moved) await openThing(entry, d.t, pointAt(e));
      } finally { cx.free(); }
    };
    view.addEventListener("pointerup", release, { signal });
    view.addEventListener("pointercancel", release, { signal });
    view.addEventListener("contextmenu", (e) => { const t = find(e.target); e.preventDefault(); if (t) thingMenu(entry, t, pointAt(e)); }, { signal });
    if (!editor) return;
    view.addEventListener("dragover", (e) => e.preventDefault(), { signal });
    view.addEventListener("drop", async (e) => {
      e.preventDefault();
      let data = null;
      try { data = JSON.parse(e.dataTransfer?.getData("text/plain") || "null"); } catch { /* not a document */ }
      const p = look.at(e);
      const doc = ["Item", "JournalEntry"].includes(data?.type) && data.uuid ? await env.foundry.utils.fromUuid(data.uuid) : null;
      if (doc && doc !== entry) add(entry, "drop", null, p)({ kind: kindOf(doc), uuid: doc.uuid });
    }, { signal });
  }

  /** GM side: a player's take, or a player's change to a collaborative board. */
  async function handle(entry, user, payload) {
    const b = now(entry);
    const store = (next) => entry.update({ [`flags.${MODULE_ID}.journal.board`]: next });
    if (payload.action === "save") {
      if (b.edit !== "all") throw new Error("not-allowed");
      await store(mergePlayerEdit(b, payload.board));
      return { ok: true };
    }
    if (payload.action !== "take") throw new Error("not-allowed");
    const t = b.things.find((x) => x.id === payload.id);
    if (!t || t.hidden || t.take !== "take") throw new Error("not-allowed");
    const d = await env.foundry.utils.fromUuid(t.uuid);
    if (!d) throw new Error("gone");
    if (t.kind === "journal" || t.kind === "quest") {
      if (!d.testUserPermission(user, "OBSERVER")) await d.update({ [`ownership.${user.id}`]: 2 });
      return { ok: true };
    }
    const actor = user.character;
    if (!actor) throw new Error("no-character");
    const data = d.toObject();
    delete data._id;
    if (t.kind === "skill") data.flags = { ...(data.flags ?? {}), [MODULE_ID]: { ...(data.flags?.[MODULE_ID] ?? {}), skill: { schemaVersion: 1, source: t.uuid } } };
    await actor.createEmbeddedDocuments("Item", [data], { buxa: { via: "board" } });
    // An item leaves the board; a skill stays for the others to learn too.
    if (t.kind === "item") await store(boardEdit(b, { kind: "remove", id: t.id }));
    return { ok: true };
  }

  return { full: true, draw, wire, handle };
}
