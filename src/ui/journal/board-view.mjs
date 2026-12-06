import { MODULE_ID } from "../../data/module.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { readBoard, boardEdit, boardView, angleAt, mergePlayerEdit, lookOf, BOARD_W, BOARD_H, BOARD_BGS, BOARD_PINS, BOARD_WALLS, THING_LOOKS, THING_W } from "../../core/journal/board.mjs";
import { readQuest, questView } from "../../core/journal/quest.mjs";

/**
 * Board journals in the codex (board 99): a bulletin board. Editors (the GM, or everyone when the board is
 * collaborative) add pictures, notes, journals and quests from the bar, drop items, skills and journals from the
 * sidebar, drag things anywhere, turn them by the corner, string them together, and right-click for the rest.
 * Everyone clicks a thing to open it; right-click → Take when the GM allows it.
 * Players' changes and takes go through the GM ("journal.act" → handle()).
 * deps: { env, gateway, act(entry, payload), open(entryId) } → { context, wire, handle }
 */
/** Removes menu `m` on a press outside it, however many presses land inside first. → close() (also unhooks). */
export function outsideCloser(doc, m, schedule = (f) => setTimeout(f, 0)) {
  let closed = false;
  const away = (ev) => { if (!m.contains(ev.target)) close(); };
  const close = () => { closed = true; doc.removeEventListener("pointerdown", away); m.remove(); };
  // Hooked after the press that opened the menu has finished.
  schedule(() => { if (!closed) doc.addEventListener("pointerdown", away); });
  return close;
}

export function createBoardView({ env, gateway, act, open }) {
  const L = (k) => env.game.i18n.localize(k);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const rawOf = (entry) => entry?._source?.flags?.[MODULE_ID]?.journal?.board;
  const docOf = (uuid) => (uuid ? env.foundry.utils.fromUuidSync?.(uuid) ?? null : null);
  const isEditor = (entry, b) => entry.isOwner === true || b.edit === "all";
  const plain = (html) => String(html ?? "").replace(/<[^>]+>/g, " ").replace(/@UUID\[[^\]]+\]\{([^}]*)\}/g, "$1").replace(/\s+/g, " ").trim();

  /** Board 106: a quest's or journal's words, what it gives, who asks and how far along it is. */
  function paperOf(t, gm, doc, flags) {
    if (t.kind === "quest") {
      const q = questView(readQuest(flags.journal?.quest), gm);
      const rw = q.rewards.length ? q.rewards.map((r) => (r.kind === "unknown" ? "???" : r.kind === "coins" ? `${r.amount} ${docOf(r.coin)?.name ?? ""}` : docOf(r.uuid)?.name ?? "?")).join(" · ") : "";
      return { kick: L("BUXA.Jr.Type.quest"), title: doc?.name ?? "?", text: q.text, reward: rw ? `${L("BUXA.Jr.Q.Rewards")}: ${rw}` : "", giver: q.giver, rarity: q.rarity, status: q.status, img: q.img };
    }
    if (t.kind === "journal") {
      const page = doc?.pages?.contents?.find?.((p) => p.type === "text");
      return { kick: "", title: doc?.name ?? L("BUXA.Jr.Bd.Missing"), text: doc?.visible ? plain(page?.text?.content) : "", rarity: "", img: "" };
    }
    if (t.kind === "poster") return { kick: "", title: t.title || L("BUXA.Jr.Bd.Wanted"), text: t.text, reward: t.price, rarity: "", img: t.src };
    return { kick: "", title: "", text: t.text, rarity: "", img: "" };
  }

  function thingHtml(t, gm) {
    const doc = docOf(t.uuid);
    const flags = doc?._source?.flags?.[MODULE_ID] ?? doc?.flags?.[MODULE_ID] ?? {};
    const look = lookOf(t);
    const cut = (s, n) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);
    let body;
    if (look) {
      const p = paperOf(t, gm, doc, flags);
      const seal = t.seal !== "none" && p.rarity ? `<i class="bxf-bd__seal" style="--s: var(--bxf-rarity-${p.rarity})" aria-hidden="true"></i>` : "";
      const stamp = ["accepted", "done", "failed"].includes(p.status) ? `<span class="bxf-bd__stamp is-${p.status}">${esc(L(`BUXA.Jr.Bd.Stamp.${p.status}`))}</span>` : "";
      if (look === "poster") {
        body = `<h4>${esc(p.title)}</h4>${p.img ? `<img class="bxf-bd__ppic" src="${esc(p.img)}" alt="" draggable="false">` : ""}${p.text ? `<p>${esc(cut(p.text, 140))}</p>` : ""}${p.reward ? `<b class="bxf-bd__price">${esc(p.reward)}</b>` : ""}${seal}${stamp}`;
      } else if (look === "scrap") {
        body = `${p.title ? `<b>${esc(p.title)}</b>` : ""}<p>${esc(cut(p.text || "…", 220))}</p>${stamp}`;
      } else {
        body = `${p.kick ? `<span class="bxf-bd__kick">${esc(p.kick)}</span>` : ""}${p.title ? `<h4>${esc(p.title)}</h4>` : ""}${p.text ? `<p>${esc(cut(p.text, 200))}</p>` : ""}${p.reward ? `<span class="bxf-bd__rw">${esc(p.reward)}</span>` : ""}${p.giver ? `<span class="bxf-bd__sig">— ${esc(p.giver)}</span>` : ""}${seal}${stamp}`;
      }
    } else if (t.kind === "image") {
      body = `<span class="bxf-bd__frame f-${t.frame} fit-${t.fit}"><img src="${esc(t.src)}" alt="" draggable="false"></span>${t.text ? `<em>${esc(t.text)}</em>` : ""}`;
    } else {
      const rarity = flags.item?.rarity ?? "common";
      body = `<span class="bxf-bd__card" style="--r: var(--bxf-rarity-${rarity}-name)">${doc?.img ? `<img src="${esc(doc.img)}" alt="">` : ""}<span><b>${esc(doc?.name ?? L("BUXA.Jr.Bd.Missing"))}</b><small>${esc(L(`BUXA.Rarity.${rarity}`))}${t.take === "take" ? ` · ${esc(L("BUXA.Jr.Bd.CanTake"))}` : ""}</small></span></span>`;
    }
    const w = t.w ? `;width:${t.w}px` : "";
    return `<div class="bxf-bd__t is-${t.kind}${look ? ` look-${look}` : ""}${t.hidden ? " is-hidden" : ""}" data-t="${t.id}" style="left:${t.x}px;top:${t.y}px;--rot:${t.rot}deg${w}">${body}<span class="bxf-bd__pin"></span><span class="bxf-bd__turn" data-turn="${t.id}"></span><span class="bxf-bd__size" data-size="${t.id}"></span></div>`;
  }

  async function context(entry, codex) {
    const gm = entry.isOwner === true;
    const raw = readBoard(rawOf(entry));
    const b = boardView(raw, gm);
    const editor = isEditor(entry, raw);
    const pos = new Map(b.things.map((t) => [t.id, t]));
    const strings = b.strings ? b.links.map((l) => { const a = pos.get(l.a); const c = pos.get(l.b); return a && c ? `<line x1="${a.x}" y1="${a.y - 40}" x2="${c.x}" y2="${c.y - 40}"/>` : ""; }).join("") : "";
    const journals = editor ? (env.game.journal?.contents ?? []).filter((j) => j.id !== entry.id && j.visible).map((j) => ({ uuid: j.uuid, name: j.name, quest: j._source?.flags?.[MODULE_ID]?.journal?.type === "quest" })).sort((x, y) => x.name.localeCompare(y.name)) : [];
    const opt = (v, t) => `<option value="${esc(v)}">${esc(t)}</option>`;
    const seg = (field, list, cur) => `<span class="bxf-bd__seg">${list.map((v) => `<button type="button" class="${String(v) === String(cur) ? "is-on" : ""}" data-bd-set="${field}" data-value="${v}">${esc(L(`BUXA.Jr.Bd.Opt.${field}.${v}`))}</button>`).join("")}</span>`;
    const tools = editor ? `<div class="bxf-bd__tools">
<button type="button" data-bd-add="image">+ ${esc(L("BUXA.Jr.Bd.Picture"))}</button><button type="button" data-bd-add="note">+ ${esc(L("BUXA.Jr.Bd.Note"))}</button><button type="button" data-bd-add="poster">+ ${esc(L("BUXA.Jr.Bd.Poster"))}</button>
<select data-bd-addjournal aria-label="${esc(L("BUXA.Jr.Bd.Journal"))}">${opt("", `+ ${L("BUXA.Jr.Bd.Journal")}`)}${journals.map((j) => opt(j.uuid, `${j.name}${j.quest ? ` (${L("BUXA.Jr.Type.quest")})` : ""}`)).join("")}</select>
<button type="button" class="${codex.boardLinking ? "is-on" : ""}" data-bd-string>${esc(L(codex.boardLinking ? "BUXA.Jr.Bd.StringPick" : "BUXA.Jr.Bd.String"))}</button>
${gm ? `<button type="button" class="${codex.boardSettings ? "is-on" : ""}" data-bd-settings>${esc(L("BUXA.Jr.Bd.Settings"))}</button>` : ""}<span class="bxf-cx__hint">${esc(L("BUXA.Jr.Bd.Hint"))}</span></div>` : "";
    // Board 107: one small panel, a label and its choices per row.
    const row = (label, inner) => `<span class="bxf-bd__cl">${esc(L(label))}</span><span class="bxf-bd__cv">${inner}</span>`;
    const settings = gm && codex.boardSettings ? `<div class="bxf-bd__cfg"><span class="bxf-bd__ct">${esc(L("BUXA.Jr.Bd.Settings"))}</span>
${row("BUXA.Jr.Bd.Bg", `${seg("bg", BOARD_BGS, raw.bg)}${raw.bg === "image" ? `<button type="button" data-bd-bgimg>${esc(L("BUXA.Looks.Browse"))}</button>` : ""}`)}
${row("BUXA.Jr.Bd.Sign", `${seg("sign", [true, false], raw.sign)}${raw.sign ? `<input type="text" class="bxf-bd__signin" maxlength="40" value="${esc(raw.signText)}" placeholder="${esc(entry.name)}" data-bd-signtext aria-label="${esc(L("BUXA.Jr.Bd.Sign"))}">` : ""}`)}
${row("BUXA.Jr.Bd.Wall", seg("wall", BOARD_WALLS, raw.wall))}${row("BUXA.Jr.Bd.Pins", seg("pin", BOARD_PINS, raw.pin))}
${row("BUXA.Jr.Bd.Strings", seg("strings", [true, false], raw.strings))}${row("BUXA.Jr.Bd.Who", seg("edit", ["gm", "all"], raw.edit))}</div>` : "";
    const bgImg = raw.bg === "image" && raw.bgImg ? ` style="--bd-img:url('${esc(raw.bgImg)}')"` : "";
    // Board 106: the board's surface (planks, dark wood…) inside its frame, on a stone wall if asked; the carved sign.
    const sign = raw.sign ? `<div class="bxf-bd__sign">${esc(raw.signText || entry.name)}</div>` : "";
    const html = `<div class="bxf-bd bg-${raw.bg} pin-${raw.pin} wall-${raw.wall}${raw.sign ? " has-sign" : ""}${editor ? " is-editor" : ""}${codex.boardLinking ? " is-linking" : ""}" data-bd>${tools}${settings}
<div class="bxf-bd__view" data-bd-view${bgImg}><div class="bxf-bd__space" data-bd-space style="width:${BOARD_W}px;height:${BOARD_H}px"><div class="bxf-bd__surface"></div>${sign}
<svg class="bxf-bd__strings" viewBox="0 0 ${BOARD_W} ${BOARD_H}" width="${BOARD_W}" height="${BOARD_H}" aria-hidden="true">${strings}</svg>
${b.things.map((t) => thingHtml(t, gm)).join("")}${b.things.length ? "" : `<p class="bxf-bd__empty">${esc(L(editor ? "BUXA.Jr.Bd.EmptyEditor" : "BUXA.Jr.Bd.Empty"))}</p>`}</div></div></div>`;
    return { boardHtml: html };
  }

  async function openThing(t) {
    if (t.kind === "journal" || t.kind === "quest") {
      const d = await env.foundry.utils.fromUuid(t.uuid);
      if (d?.visible) return open(d.id);
      return env.ui.notifications?.info(L("BUXA.Jr.Bd.NotYours"));
    }
    if (t.kind === "image") return new env.foundry.applications.apps.ImagePopout({ src: t.src, window: { title: t.text || "" } }).render({ force: true });
    if (t.kind === "item" || t.kind === "skill") {
      const d = await env.foundry.utils.fromUuid(t.uuid);
      if (!d) return undefined;
      if (d.isOwner || d.testUserPermission?.(env.game.user, "OBSERVER")) return d.sheet.render({ force: true });
      const Cls = env.CONFIG.Item.documentClass;
      return new Cls(d.toObject(), { temporary: true }).sheet?.render({ force: true });
    }
    return undefined;
  }

  function wire(root, entry, codex) {
    const box = root.querySelector("[data-bd]");
    if (!box) return;
    const gm = entry.isOwner === true;
    let b = readBoard(rawOf(entry));
    const editor = isEditor(entry, b);
    const view = box.querySelector("[data-bd-view]");
    const space = box.querySelector("[data-bd-space]");
    let scale = 1;
    const fit = () => { scale = view.clientWidth / BOARD_W; space.style.transform = `scale(${scale})`; view.style.height = `${Math.round(BOARD_H * scale)}px`; };
    fit();
    new env.ResizeObserver(fit).observe(view);
    const at = (e) => { const r = view.getBoundingClientRect(); return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale }; };
    let saveT = null;
    const commit = async (next, { now = true } = {}) => {
      b = next;
      if (gm) await gateway.update(entry, { [`flags.${MODULE_ID}.journal.board`]: next }, { context: { action: "journal-board" } });
      else { clearTimeout(saveT); saveT = setTimeout(() => act(entry, { action: "save", board: next }), now ? 0 : 300); }
      codex.render();
    };
    const find = (id) => b.things.find((t) => t.id === id);
    // Board 107: the settings panel closes with a click anywhere outside it (or Board settings again).
    if (codex.bdOutside) env.document.removeEventListener("pointerdown", codex.bdOutside, true);
    codex.bdOutside = null;
    if (codex.boardSettings) {
      codex.bdOutside = (e) => {
        if (e.target.closest?.(".bxf-bd__cfg, [data-bd-settings]")) return;
        env.document.removeEventListener("pointerdown", codex.bdOutside, true);
        codex.bdOutside = null;
        codex.boardSettings = false;
        codex.render();
      };
      env.document.addEventListener("pointerdown", codex.bdOutside, true);
    }
    const newId = () => env.foundry.utils.randomID();

    box.addEventListener("click", async (e) => {
      const c = (s) => e.target.closest(s);
      if (c("[data-bd-settings]")) { codex.boardSettings = !codex.boardSettings; return codex.render(); }
      if (c("[data-bd-string]")) { codex.boardLinking = codex.boardLinking ? null : "pick"; return codex.render(); }
      const set = c("[data-bd-set]");
      if (set && gm) { const v = set.dataset.value; return commit(boardEdit(b, { kind: "settings", patch: { [set.dataset.bdSet]: v === "true" ? true : v === "false" ? false : v } })); }
      if (c("[data-bd-bgimg]") && gm) {
        return pickImage({ type: "image" }).then((src) => { if (src) ((src) => commit(boardEdit(b, { kind: "settings", patch: { bgImg: src } })))(src); });
      }
      const add = c("[data-bd-add]");
      if (add && editor) {
        const mid = { x: BOARD_W / 2 + (Math.random() * 200 - 100), y: BOARD_H / 2 + (Math.random() * 120 - 60) };
        if (add.dataset.bdAdd === "poster") return commit(boardEdit(b, { kind: "add", random: Math.random(), thing: { id: newId(), kind: "poster", title: L("BUXA.Jr.Bd.Wanted"), text: L("BUXA.Jr.Bd.PosterText"), price: "", ...mid } }));
        if (add.dataset.bdAdd === "note") return commit(boardEdit(b, { kind: "add", random: Math.random(), thing: { id: newId(), kind: "note", text: L("BUXA.Jr.Bd.NewNote"), ...mid } }));
        return pickImage({ type: "image" }).then((src) => { if (src) ((src) => commit(boardEdit(b, { kind: "add", random: Math.random(), thing: { id: newId(), kind: "image", src, ...mid } })))(src); });
      }
      return undefined;
    });
    box.querySelector("[data-bd-signtext]")?.addEventListener("change", (e) => { if (gm) commit(boardEdit(b, { kind: "settings", patch: { signText: e.target.value.trim() } })); });
    box.querySelector("[data-bd-addjournal]")?.addEventListener("change", (e) => {
      const uuid = e.target.value;
      if (!uuid) return;
      const d = env.foundry.utils.fromUuidSync(uuid);
      const kind = d?._source?.flags?.[MODULE_ID]?.journal?.type === "quest" ? "quest" : "journal";
      commit(boardEdit(b, { kind: "add", random: Math.random(), thing: { id: newId(), kind, uuid, x: BOARD_W / 2, y: BOARD_H / 2 } }));
    });

    // Pointer: drag to move, the corner to turn, a plain click to open (or to pick strings).
    let drag = null;
    view.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const el = e.target.closest("[data-t]");
      if (!el) return;
      const t = find(el.dataset.t);
      if (!t) return;
      const turning = Boolean(e.target.closest("[data-turn]")) && editor;
      // Board 106: the bottom corner resizes (the thing grows from its centre, so both sides move).
      const sizing = Boolean(e.target.closest("[data-size]")) && editor;
      drag = { el, t, turning, sizing, moved: false, start: at(e), base: { x: t.x, y: t.y, w: t.w || Math.round(el.offsetWidth) } };
      if (editor) view.setPointerCapture(e.pointerId);
    });
    view.addEventListener("pointermove", (e) => {
      if (!drag || !editor) return;
      const p = at(e);
      if (!drag.moved && Math.hypot(p.x - drag.start.x, p.y - drag.start.y) < 4) return;
      drag.moved = true;
      if (drag.turning) { drag.rot = angleAt(drag.t.x, drag.t.y, p.x, p.y) + 45; drag.el.style.setProperty("--rot", `${drag.rot}deg`); return; }
      if (drag.sizing) { drag.w = Math.round(Math.min(THING_W.max, Math.max(THING_W.min, drag.base.w + (p.x - drag.start.x) * 2))); drag.el.style.width = `${drag.w}px`; return; }
      drag.x = Math.min(BOARD_W, Math.max(0, drag.base.x + p.x - drag.start.x));
      drag.y = Math.min(BOARD_H, Math.max(0, drag.base.y + p.y - drag.start.y));
      drag.el.style.left = `${drag.x}px`;
      drag.el.style.top = `${drag.y}px`;
    });
    view.addEventListener("pointerup", async () => {
      const d = drag;
      drag = null;
      if (!d) return undefined;
      if (d.moved && d.sizing) return commit(boardEdit(b, { kind: "set", id: d.t.id, patch: { w: d.w } }));
      if (d.moved) return commit(boardEdit(boardEdit(b, d.turning ? { kind: "turn", id: d.t.id, rot: d.rot } : { kind: "move", id: d.t.id, x: d.x, y: d.y }), { kind: "front", id: d.t.id }));
      if (codex.boardLinking && editor) {
        if (codex.boardLinking === "pick") { codex.boardLinking = d.t.id; d.el.classList.add("is-picked"); return undefined; }
        const a = codex.boardLinking;
        codex.boardLinking = "pick";
        return commit(boardEdit(b, { kind: "link", a, b: d.t.id }));
      }
      return openThing(d.t);
    });
    // Double-click a note to write on it.
    view.addEventListener("dblclick", (e) => {
      const el = e.target.closest(".bxf-bd__t.is-note");
      if (!el || !editor) return;
      const t = find(el.dataset.t);
      const ta = env.document.createElement("textarea");
      ta.value = t.text;
      ta.className = "bxf-bd__write";
      el.querySelector("p")?.replaceWith(ta);
      ta.focus();
      ta.addEventListener("blur", () => commit(boardEdit(b, { kind: "set", id: t.id, patch: { text: ta.value } })), { once: true });
    });
    // Right-click: the thing's menu.
    view.addEventListener("contextmenu", (e) => {
      const el = e.target.closest("[data-t]");
      if (!el) return;
      e.preventDefault();
      const t = find(el.dataset.t);
      if (t) menu(e, t);
    });
    // Drops from the sidebar: items, skills, journals.
    view.addEventListener("dragover", (e) => { if (editor) e.preventDefault(); });
    view.addEventListener("drop", async (e) => {
      if (!editor) return;
      e.preventDefault();
      let data;
      try { data = JSON.parse(e.dataTransfer.getData("text/plain")); } catch { return; }
      const p = at(e);
      if (data?.type === "Item" && data.uuid) {
        const d = await env.foundry.utils.fromUuid(data.uuid);
        const kind = ["magic", "passive", "branch", "form"].includes(d?.flags?.[MODULE_ID]?.item?.kind) ? "skill" : "item";
        await commit(boardEdit(b, { kind: "add", random: Math.random(), thing: { id: newId(), kind, uuid: data.uuid, ...p } }));
      } else if (data?.type === "JournalEntry" && data.uuid) {
        const d = await env.foundry.utils.fromUuid(data.uuid);
        const kind = d?._source?.flags?.[MODULE_ID]?.journal?.type === "quest" ? "quest" : "journal";
        await commit(boardEdit(b, { kind: "add", random: Math.random(), thing: { id: newId(), kind, uuid: data.uuid, ...p } }));
      }
    });

    function menu(e, t) {
      env.document.querySelector(".bxf-bd__menu")?.remove();
      const m = env.document.createElement("div");
      m.className = "bxf bxf-bd__menu";
      const entries = [["open", L("BUXA.Jr.Bd.Open")]];
      const takable = t.take === "take" && ["journal", "quest", "item", "skill"].includes(t.kind);
      if (!gm && takable) entries.push(["take", L(`BUXA.Jr.Bd.Take.${t.kind}`)]);
      if (t.kind === "image" && editor) entries.push(["caption", L("BUXA.Jr.Bd.Caption")], ["frame", L(t.frame === "none" ? "BUXA.Jr.Bd.FrameOn" : "BUXA.Jr.Bd.FrameOff")], ["fit", L(t.fit === "whole" ? "BUXA.Jr.Bd.FitCover" : "BUXA.Jr.Bd.FitWhole")]);
      // Board 106: how paper things look, their seal, a poster's words and picture.
      const paper = ["journal", "quest", "note", "poster"].includes(t.kind);
      if (paper && editor) for (const lk of THING_LOOKS) if (lk !== lookOf(t)) entries.push([`look:${lk}`, L(`BUXA.Jr.Bd.Look.${lk}`)]);
      if (editor && ["quest", "poster"].includes(t.kind)) entries.push(["seal", L(t.seal === "none" ? "BUXA.Jr.Bd.SealOn" : "BUXA.Jr.Bd.SealOff")]);
      if (editor && t.kind === "poster") entries.push(["ptitle", L("BUXA.Jr.Bd.PTitle")], ["ptext", L("BUXA.Jr.Bd.PText")], ["pprice", L("BUXA.Jr.Bd.PPrice")], ["ppic", L("BUXA.Jr.Bd.PPic")]);
      if (editor && t.w) entries.push(["resize", L("BUXA.Jr.Bd.SizeReset")]);
      if (gm && ["journal", "quest", "item", "skill"].includes(t.kind)) entries.push(["takeable", L(t.take === "take" ? "BUXA.Jr.Bd.MakeLook" : "BUXA.Jr.Bd.MakeTake")]);
      if (gm) entries.push(["hide", L(t.hidden ? "BUXA.Jr.Reveal" : "BUXA.Jr.Hide")]);
      if (editor) entries.push(["front", L("BUXA.Jr.Bd.Front")], ["remove", L("BUXA.Jr.Bd.Remove")]);
      m.innerHTML = entries.map(([k, label]) => `<button type="button" data-k="${k}">${esc(label)}</button>`).join("");
      m.style.left = `${e.clientX + 4}px`;
      m.style.top = `${e.clientY + 4}px`;
      env.document.body.append(m);
      const close = outsideCloser(env.document, m);
      m.addEventListener("click", async (ev) => {
        const k = ev.target.closest("[data-k]")?.dataset.k;
        close();
        if (k === "open") return openThing(t);
        if (k === "take") {
          const r = await act(entry, { action: "take", id: t.id });
          return env.ui.notifications?.[r?.ok ? "info" : "warn"](L(r?.ok ? `BUXA.Jr.Bd.Took.${t.kind}` : "BUXA.Jr.Q.NeedGm"));
        }
        if (k === "caption") {
          const text = env.prompt?.(L("BUXA.Jr.Bd.Caption"), t.text) ?? null;
          return text === null ? undefined : commit(boardEdit(b, { kind: "set", id: t.id, patch: { text } }));
        }
        if (k?.startsWith("look:")) return commit(boardEdit(b, { kind: "set", id: t.id, patch: { look: k.slice(5) } }));
        if (k === "seal") return commit(boardEdit(b, { kind: "set", id: t.id, patch: { seal: t.seal === "none" ? "rarity" : "none" } }));
        if (k === "frame") return commit(boardEdit(b, { kind: "set", id: t.id, patch: { frame: t.frame === "none" ? "wood" : "none" } }));
        if (k === "fit") return commit(boardEdit(b, { kind: "set", id: t.id, patch: { fit: t.fit === "whole" ? "cover" : "whole" } }));
        if (k === "resize") return commit(boardEdit(b, { kind: "set", id: t.id, patch: { w: 0 } }));
        if (k === "ptitle" || k === "ptext" || k === "pprice") {
          const field = { ptitle: "title", ptext: "text", pprice: "price" }[k];
          const v = env.prompt?.(L(`BUXA.Jr.Bd.${k === "ptitle" ? "PTitle" : k === "ptext" ? "PText" : "PPrice"}`), t[field]) ?? null;
          return v === null ? undefined : commit(boardEdit(b, { kind: "set", id: t.id, patch: { [field]: v } }));
        }
        if (k === "ppic") return pickImage({ type: "image", current: t.src }).then((src) => (src ? commit(boardEdit(b, { kind: "set", id: t.id, patch: { src } })) : undefined));
        if (k === "takeable") return commit(boardEdit(b, { kind: "set", id: t.id, patch: { take: t.take === "take" ? "look" : "take" } }));
        if (k === "hide") return commit(boardEdit(b, { kind: "set", id: t.id, patch: { hidden: !t.hidden } }));
        if (k === "front") return commit(boardEdit(b, { kind: "front", id: t.id }));
        if (k === "remove") return commit(boardEdit(b, { kind: "remove", id: t.id }));
        return undefined;
      });
    }
  }

  /** GM side: a player's take, or a player's change to a collaborative board. */
  async function handle(entry, user, payload) {
    const b = readBoard(rawOf(entry));
    const save = (next) => entry.update({ [`flags.${MODULE_ID}.journal.board`]: next });
    if (payload.action === "save") {
      if (b.edit !== "all") throw new Error("not-allowed");
      await save(mergePlayerEdit(b, payload.board));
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
    if (t.kind === "item") await save(boardEdit(b, { kind: "remove", id: t.id }));
    return { ok: true };
  }

  return { context, wire, handle };
}
