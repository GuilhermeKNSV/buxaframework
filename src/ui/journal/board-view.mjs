import { MODULE_ID } from "../../data/module.mjs";
import { readBoard, boardEdit, boardView, angleAt, mergePlayerEdit, BOARD_W, BOARD_H, BOARD_BGS, BOARD_PINS } from "../../core/journal/board.mjs";
import { readQuest, questView } from "../../core/journal/quest.mjs";

/**
 * Board journals in the codex (board 99): a bulletin board. Editors (the GM, or everyone when the board is
 * collaborative) add pictures, notes, journals and quests from the bar, drop items, skills and journals from the
 * sidebar, drag things anywhere, turn them by the corner, string them together, and right-click for the rest.
 * Everyone clicks a thing to open it; right-click → Take when the GM allows it.
 * Players' changes and takes go through the GM ("journal.act" → handle()).
 * deps: { env, gateway, act(entry, payload), open(entryId) } → { context, wire, handle }
 */
export function createBoardView({ env, gateway, act, open }) {
  const L = (k) => env.game.i18n.localize(k);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const rawOf = (entry) => entry?._source?.flags?.[MODULE_ID]?.journal?.board;
  const docOf = (uuid) => (uuid ? env.foundry.utils.fromUuidSync?.(uuid) ?? null : null);
  const isEditor = (entry, b) => entry.isOwner === true || b.edit === "all";
  const plain = (html) => String(html ?? "").replace(/<[^>]+>/g, " ").replace(/@UUID\[[^\]]+\]\{([^}]*)\}/g, "$1").replace(/\s+/g, " ").trim();

  function thingHtml(t, gm) {
    const doc = docOf(t.uuid);
    const flags = doc?._source?.flags?.[MODULE_ID] ?? doc?.flags?.[MODULE_ID] ?? {};
    let body;
    if (t.kind === "note") body = `<p>${esc(t.text) || "…"}</p>`;
    else if (t.kind === "image") body = `<span class="bxf-bd__photo" style="background-image:url('${esc(t.src)}')"></span>${t.text ? `<em>${esc(t.text)}</em>` : ""}`;
    else if (t.kind === "journal") {
      const page = doc?.pages?.contents?.find?.((p) => p.type === "text");
      const excerpt = doc?.visible ? plain(page?.text?.content).slice(0, 150) : "";
      body = `<b>${esc(doc?.name ?? L("BUXA.Jr.Bd.Missing"))}</b>${excerpt ? `<p>${esc(excerpt)}${excerpt.length >= 150 ? "…" : ""}</p>` : ""}`;
    } else if (t.kind === "quest") {
      const q = questView(readQuest(flags.journal?.quest), gm);
      const rw = q.rewards.length ? `${L("BUXA.Jr.Q.Rewards")}: ${q.rewards.map((r) => (r.kind === "unknown" ? "???" : r.kind === "coins" ? `${r.amount} ${docOf(r.coin)?.name ?? ""}` : docOf(r.uuid)?.name ?? "?")).join(" · ")}` : "";
      body = `<span class="bxf-bd__qmeta" style="--q: var(--bxf-rarity-${q.rarity}-name)">${esc(L(`BUXA.Rarity.${q.rarity}`))}${q.level ? ` · ${esc(L("BUXA.Jr.Q.Level"))} ${q.level}` : ""}</span><b>${esc(doc?.name ?? "?")}</b>${q.text ? `<p>${esc(q.text.slice(0, 110))}${q.text.length > 110 ? "…" : ""}</p>` : ""}${rw ? `<span class="bxf-bd__qrw">${esc(rw)}</span>` : ""}`;
    } else {
      const rarity = flags.item?.rarity ?? "common";
      body = `<span class="bxf-bd__card" style="--r: var(--bxf-rarity-${rarity}-name)">${doc?.img ? `<img src="${esc(doc.img)}" alt="">` : ""}<span><b>${esc(doc?.name ?? L("BUXA.Jr.Bd.Missing"))}</b><small>${esc(L(`BUXA.Rarity.${rarity}`))}${t.take === "take" ? ` · ${esc(L("BUXA.Jr.Bd.CanTake"))}` : ""}</small></span></span>`;
    }
    return `<div class="bxf-bd__t is-${t.kind}${t.hidden ? " is-hidden" : ""}" data-t="${t.id}" style="left:${t.x}px;top:${t.y}px;--rot:${t.rot}deg">${body}<span class="bxf-bd__pin"></span><span class="bxf-bd__turn" data-turn="${t.id}"></span></div>`;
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
<button type="button" data-bd-add="image">+ ${esc(L("BUXA.Jr.Bd.Picture"))}</button><button type="button" data-bd-add="note">+ ${esc(L("BUXA.Jr.Bd.Note"))}</button>
<select data-bd-addjournal aria-label="${esc(L("BUXA.Jr.Bd.Journal"))}">${opt("", `+ ${L("BUXA.Jr.Bd.Journal")}`)}${journals.map((j) => opt(j.uuid, `${j.name}${j.quest ? ` (${L("BUXA.Jr.Type.quest")})` : ""}`)).join("")}</select>
<button type="button" class="${codex.boardLinking ? "is-on" : ""}" data-bd-string>${esc(L(codex.boardLinking ? "BUXA.Jr.Bd.StringPick" : "BUXA.Jr.Bd.String"))}</button>
${gm ? `<button type="button" class="${codex.boardSettings ? "is-on" : ""}" data-bd-settings>${esc(L("BUXA.Jr.Bd.Settings"))}</button>` : ""}<span class="bxf-cx__hint">${esc(L("BUXA.Jr.Bd.Hint"))}</span></div>` : "";
    const settings = gm && codex.boardSettings ? `<div class="bxf-bd__cfg">
<span>${esc(L("BUXA.Jr.Bd.Who"))}</span>${seg("edit", ["gm", "all"], raw.edit)}<span>${esc(L("BUXA.Jr.Bd.Bg"))}</span>${seg("bg", BOARD_BGS, raw.bg)}${raw.bg === "image" ? `<button type="button" data-bd-bgimg>${esc(L("BUXA.Looks.Browse"))}</button>` : ""}
<span>${esc(L("BUXA.Jr.Bd.Pins"))}</span>${seg("pin", BOARD_PINS, raw.pin)}<span>${esc(L("BUXA.Jr.Bd.Strings"))}</span>${seg("strings", [true, false], raw.strings)}</div>` : "";
    const bgImg = raw.bg === "image" && raw.bgImg ? ` style="--bd-img:url('${esc(raw.bgImg)}')"` : "";
    const html = `<div class="bxf-bd bg-${raw.bg} pin-${raw.pin}${editor ? " is-editor" : ""}${codex.boardLinking ? " is-linking" : ""}" data-bd>${tools}${settings}
<div class="bxf-bd__view" data-bd-view${bgImg}><div class="bxf-bd__space" data-bd-space style="width:${BOARD_W}px;height:${BOARD_H}px">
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
    const newId = () => env.foundry.utils.randomID();

    box.addEventListener("click", async (e) => {
      const c = (s) => e.target.closest(s);
      if (c("[data-bd-settings]")) { codex.boardSettings = !codex.boardSettings; return codex.render(); }
      if (c("[data-bd-string]")) { codex.boardLinking = codex.boardLinking ? null : "pick"; return codex.render(); }
      const set = c("[data-bd-set]");
      if (set && gm) { const v = set.dataset.value; return commit(boardEdit(b, { kind: "settings", patch: { [set.dataset.bdSet]: v === "true" ? true : v === "false" ? false : v } })); }
      if (c("[data-bd-bgimg]") && gm) {
        const FP = env.foundry.applications.apps.FilePicker.implementation;
        return new FP({ type: "image", callback: (src) => commit(boardEdit(b, { kind: "settings", patch: { bgImg: src } })) }).render(true);
      }
      const add = c("[data-bd-add]");
      if (add && editor) {
        const mid = { x: BOARD_W / 2 + (Math.random() * 200 - 100), y: BOARD_H / 2 + (Math.random() * 120 - 60) };
        if (add.dataset.bdAdd === "note") return commit(boardEdit(b, { kind: "add", random: Math.random(), thing: { id: newId(), kind: "note", text: L("BUXA.Jr.Bd.NewNote"), ...mid } }));
        const FP = env.foundry.applications.apps.FilePicker.implementation;
        return new FP({ type: "image", callback: (src) => commit(boardEdit(b, { kind: "add", random: Math.random(), thing: { id: newId(), kind: "image", src, ...mid } })) }).render(true);
      }
      return undefined;
    });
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
      drag = { el, t, turning, moved: false, start: at(e), base: { x: t.x, y: t.y } };
      if (editor) view.setPointerCapture(e.pointerId);
    });
    view.addEventListener("pointermove", (e) => {
      if (!drag || !editor) return;
      const p = at(e);
      if (!drag.moved && Math.hypot(p.x - drag.start.x, p.y - drag.start.y) < 4) return;
      drag.moved = true;
      if (drag.turning) { drag.rot = angleAt(drag.t.x, drag.t.y, p.x, p.y) - 45; drag.el.style.setProperty("--rot", `${drag.rot}deg`); return; }
      drag.x = Math.min(BOARD_W, Math.max(0, drag.base.x + p.x - drag.start.x));
      drag.y = Math.min(BOARD_H, Math.max(0, drag.base.y + p.y - drag.start.y));
      drag.el.style.left = `${drag.x}px`;
      drag.el.style.top = `${drag.y}px`;
    });
    view.addEventListener("pointerup", async () => {
      const d = drag;
      drag = null;
      if (!d) return undefined;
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
      if (t.kind === "image" && editor) entries.push(["caption", L("BUXA.Jr.Bd.Caption")]);
      if (gm && ["journal", "quest", "item", "skill"].includes(t.kind)) entries.push(["takeable", L(t.take === "take" ? "BUXA.Jr.Bd.MakeLook" : "BUXA.Jr.Bd.MakeTake")]);
      if (gm) entries.push(["hide", L(t.hidden ? "BUXA.Jr.Reveal" : "BUXA.Jr.Hide")]);
      if (editor) entries.push(["front", L("BUXA.Jr.Bd.Front")], ["remove", L("BUXA.Jr.Bd.Remove")]);
      m.innerHTML = entries.map(([k, label]) => `<button type="button" data-k="${k}">${esc(label)}</button>`).join("");
      m.style.left = `${e.clientX + 4}px`;
      m.style.top = `${e.clientY + 4}px`;
      env.document.body.append(m);
      const close = () => m.remove();
      setTimeout(() => env.document.addEventListener("pointerdown", (ev) => { if (!m.contains(ev.target)) close(); }, { once: true }), 0);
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
