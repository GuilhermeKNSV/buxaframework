import { MODULE_ID } from "../../data/module.mjs";
import { fogSize, fogStroke, fogToggle, mapEdit, mapView, readMap } from "../../core/journal/map.mjs";
import { esc } from "../../core/html.mjs";
import { floatMenu, pointAt } from "../base/float.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { TYPE_ICON } from "./journal-actions.mjs";
import { panZoom } from "./pan-zoom.mjs";

/**
 * Map journals (board 126 A): the picture fills the page. Wheel to zoom, drag to look around. A landmark opens its
 * journal. The GM's tools stand at the left: look, landmark, words, the party, fog and its two brushes; a journal dropped
 * on the map becomes its landmark. Players see what is shown and not under fog.
 * deps: { env, gateway, act (journal-actions), menus, open(id) }
 */
export function createMapPage({ env, gateway, act, menus, open }) {
  const { L } = act;
  const now = (entry) => readMap(act.rawOf(entry)?.map);
  const save = (entry, map) => gateway.update(entry, { [`flags.${MODULE_ID}.journal.map`]: map }, { context: { action: "journal-map" } });
  const edit = (entry, op) => save(entry, mapEdit(now(entry), op));
  const pct = (v) => `${(v * 100).toFixed(3)}%`;
  const uuidDoc = (uuid) => { try { return uuid ? env.foundry.utils.fromUuidSync(uuid) : null; } catch { return null; } };
  const TOOL_ICON = { move: "hand", pin: "location-dot", text: "font", party: "users", fog: "smog", reveal: "eye", hide: "eye-slash" };

  function draw(entry, cx) {
    const gm = entry.isOwner;
    const map = mapView(now(entry), gm);
    const keep = cx.of(entry);
    if (!map.fog.on && ["reveal", "hide"].includes(keep.tool)) keep.tool = "move";
    const tool = gm ? keep.tool ?? "move" : "move";
    if (!map.src) return `<div class="bxf-mp is-empty">${gm ? `<button type="button" class="bxf-k-btn is-go" data-src>${esc(L("BUXA.Jr.Map.Pick"))}</button>` : `<p class="bxf-cx__none">${esc(L("BUXA.Jr.Map.NoPicture"))}</p>`}</div>`;
    const button = (t) => `<button type="button" class="bxf-cx__ico" data-key="${t}" data-tool="${t}" aria-pressed="${t === "fog" ? map.fog.on : t === tool}" aria-label="${esc(L(`BUXA.Jr.Map.Tool.${t}`))}"><i class="fa-solid fa-${TOOL_ICON[t]}" aria-hidden="true"></i></button>`;
    const size = ["reveal", "hide"].includes(tool) ? `<span class="bxf-mp__brush" data-key="brush"><button type="button" class="bxf-cx__ico" data-brush="-1" aria-label="−"><i class="fa-solid fa-minus" aria-hidden="true"></i></button><button type="button" class="bxf-cx__ico" data-brush="1" aria-label="+"><i class="fa-solid fa-plus" aria-hidden="true"></i></button></span>` : "";
    const tools = gm ? `<div class="bxf-cx__tools" data-key="tools">${["move", "pin", "text", "party"].map(button).join("")}<hr>${button("fog")}${map.fog.on ? button("reveal") + button("hide") + size : ""}</div>` : "";
    const pins = map.pins.map((p) => {
      const doc = uuidDoc(p.journal);
      const icon = doc?.documentName === "JournalEntry" ? TYPE_ICON[act.flagOf(doc).type] : "fa-solid fa-location-dot";
      return `<button type="button" class="bxf-mp__pin${p.hidden ? " is-hidden" : ""}" data-key="p-${p.id}" data-pin="${p.id}" style="left:${pct(p.x)};top:${pct(p.y)}"${doc?.visible ? ` data-peek="${esc(p.journal)}"` : ""}><i class="${icon}" aria-hidden="true"></i>${p.label ? `<span>${esc(p.label)}</span>` : ""}</button>`;
    }).join("");
    const notes = map.notes.map((n) => `<button type="button" class="bxf-mp__note${n.hidden ? " is-hidden" : ""}" data-key="n-${n.id}" data-note="${n.id}" style="left:${pct(n.x)};top:${pct(n.y)}">${esc(n.text)}</button>`).join("");
    const party = map.party ? `<span class="bxf-mp__party" data-key="party" role="img" aria-label="${esc(L("BUXA.Jr.Map.Party"))}" style="left:${pct(map.party.x)};top:${pct(map.party.y)}"><i class="fa-solid fa-users" aria-hidden="true"></i></span>` : "";
    return `<div class="bxf-mp is-${tool}${gm ? " is-gm" : ""}">${tools}<div class="bxf-mp__view" data-key="view"><div class="bxf-mp__stage"><img src="${esc(map.src)}" alt="" draggable="false"><canvas class="bxf-mp__fog"></canvas>${notes}${pins}${party}</div><i class="bxf-mp__ring" aria-hidden="true"></i></div></div>`;
  }

  /** One dot per cell, stretched over the picture: its edges come out soft. The GM sees through it. */
  function paintFog(canvas, fog, gm) {
    canvas.hidden = !fog.on;
    if (!fog.on) return;
    canvas.width = fog.cols;
    canvas.height = fog.rows;
    canvas.style.opacity = gm ? "0.6" : "1";
    const g = canvas.getContext("2d");
    const dots = g.createImageData(fog.cols, fog.rows);
    for (let i = 0; i < fog.open.length; i++) if (fog.open[i] !== "1") dots.data.set([5, 7, 12, 255], i * 4);
    g.putImageData(dots, 0, 0);
  }

  const askPin = (entry, at, p, journal = "", label = "") => menus.ask({ at, title: L("BUXA.Jr.Map.Landmark"), value: label, max: 60, done(name) {
    if (!name && !journal) return;
    const id = env.foundry.utils.randomID();
    // A landmark named like a journal opens it.
    const link = journal || (act.entries().find((e) => e !== entry && e.name.toLowerCase() === name.toLowerCase())?.uuid ?? "");
    save(entry, mapEdit(mapEdit(now(entry), { kind: "add", list: "pins", id, x: p.x, y: p.y, label: name }), { kind: "set", list: "pins", id, journal: link }));
  } });
  const askNote = (entry, at, p, note = null) => menus.ask({ at, title: L("BUXA.Jr.Map.Note"), value: note?.text ?? "", max: 200, long: true, done(text) {
    if (note) edit(entry, text ? { kind: "set", list: "notes", id: note.id, text } : { kind: "remove", list: "notes", id: note.id });
    else if (text) edit(entry, { kind: "add", list: "notes", id: env.foundry.utils.randomID(), x: p.x, y: p.y, text });
  } });

  function thingMenu(entry, list, id, at) {
    const p = now(entry)[list].find((x) => x.id === id);
    if (!p) return;
    const pin = list === "pins";
    const doc = uuidDoc(p.journal);
    floatMenu({
      env, at, title: p.label || p.text || L("BUXA.Jr.Map.Landmark"),
      items: [
        doc && { act: "open", label: L("BUXA.Jr.Open") }, { act: "name", label: L(pin ? "BUXA.Pl.Menu.Rename" : "BUXA.Jr.Q.Edit") },
        pin && { act: "link", label: L("BUXA.Jr.Map.Opens"), value: doc?.name ?? "" },
        { act: "eye", label: L(p.hidden ? "BUXA.Jr.RevealPlayers" : "BUXA.Jr.HidePlayers") }, "-", { act: "remove", label: L("BUXA.Jr.Map.Remove"), danger: true }
      ],
      pick(what, from) {
        if (what === "open") open(doc.id);
        if (what === "name" && pin) menus.ask({ at: from, title: L("BUXA.Pl.Menu.Rename"), value: p.label, max: 60, done: (label) => edit(entry, { kind: "set", list, id, label }) });
        if (what === "name" && !pin) askNote(entry, from, null, p);
        if (what === "link") menus.pickFrom({ at, title: L("BUXA.Jr.Map.Opens"), items: [{ id: "", name: L("BUXA.Jr.Map.NoLink") }, ...act.entries().filter((e) => e !== entry).map((e) => ({ id: e.uuid, name: e.name, img: act.contents(e).thumb, icon: TYPE_ICON[act.flagOf(e).type] })).sort((a, b) => a.name.localeCompare(b.name))], pick: (journal) => edit(entry, { kind: "set", list, id, journal }) });
        if (what === "eye") edit(entry, { kind: "set", list, id, hidden: !p.hidden });
        if (what === "remove") edit(entry, { kind: "remove", list, id });
      }
    });
  }

  async function pickSrc(entry) {
    const src = await pickImage({ type: "image", current: now(entry).src });
    if (src) await save(entry, { ...now(entry), src });
  }
  /** A click on a landmark or words: the GM's words open to write; a landmark opens its journal, or its menu while it has none. */
  async function press(entry, b, at) {
    const gm = entry.isOwner;
    if (b.dataset.note) { if (gm) askNote(entry, at, null, now(entry).notes.find((n) => n.id === b.dataset.note)); return; }
    const pin = now(entry).pins.find((p) => p.id === b.dataset.pin);
    const doc = pin?.journal ? await env.foundry.utils.fromUuid(pin.journal) : null;
    if (doc?.visible) open(doc.id); else if (gm) thingMenu(entry, "pins", pin.id, at);
  }

  function wire(root, entry, cx) {
    const { signal } = cx;
    const gm = entry.isOwner;
    const keep = cx.of(entry);
    const view = root.querySelector(".bxf-mp__view");
    const stage = root.querySelector(".bxf-mp__stage");
    root.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if ("src" in b.dataset) pickSrc(entry);
      if (b.dataset.brush) { keep.brush = Math.min(8, Math.max(1, (keep.brush ?? 2) + Number(b.dataset.brush))); }
      if (b.dataset.tool === "fog") { const img = stage.querySelector("img"); const on = !now(entry).fog.on; if (on) keep.tool = "reveal"; save(entry, fogToggle(now(entry), on, fogSize(img.naturalWidth || 16, img.naturalHeight || 10))); } else if (b.dataset.tool) { keep.tool = b.dataset.tool; cx.render(); }
      // From the keyboard; a press of the mouse is handled where it is let go.
      if ((b.dataset.pin || b.dataset.note) && e.detail === 0) press(entry, b, b.getBoundingClientRect());
    }, { signal });
    if (!view) return;

    const img = stage.querySelector("img");
    const canvas = stage.querySelector("canvas");
    let { fog } = now(entry);
    paintFog(canvas, fog, gm);
    let look = null;
    const start = () => { if (!signal.aborted && img.naturalWidth) look = panZoom({ env, view, size: { w: img.naturalWidth, h: img.naturalHeight }, keep, signal, apply: ({ s, x, y }) => { Object.assign(stage.style, { width: `${img.naturalWidth * s}px`, height: `${img.naturalHeight * s}px`, transform: `translate(${x}px, ${y}px)` }); } }); };
    if (img.complete) start(); else img.addEventListener("load", start, { once: true, signal });
    const at = (e) => { const p = look.at(e); return { x: p.x / img.naturalWidth, y: p.y / img.naturalHeight }; };
    const inside = (p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;

    // One press at a time: painting, carrying something, or looking around.
    let press1 = null;
    const ring = root.querySelector(".bxf-mp__ring");
    const brush = () => keep.brush ?? 2;
    const paint = (e) => { const p = at(e); fog = fogStroke(fog, press1.last ?? p, p, brush(), press1.open); press1.last = p; paintFog(canvas, fog, gm); };
    view.addEventListener("pointerdown", (e) => {
      if (!look || (e.button !== 0 && e.button !== 1)) return;
      const tool = gm && e.button === 0 ? keep.tool ?? "move" : "move";
      const thing = e.button === 0 ? e.target.closest("[data-pin], [data-note]") : null;
      const open1 = tool === "reveal";
      press1 = open1 || tool === "hide" ? { kind: "paint", open: open1 } : { kind: thing ? "thing" : "look", thing, tool, moved: false };
      Object.assign(press1, { x: e.clientX, y: e.clientY });
      cx.busy = true;
      view.setPointerCapture(e.pointerId);
      if (press1.kind === "paint") paint(e);
    }, { signal });
    view.addEventListener("pointermove", (e) => {
      if (look && ["reveal", "hide"].includes(keep.tool)) { const r = view.getBoundingClientRect(); const d = (brush() * 2 * stage.clientWidth) / Math.max(1, fog.cols); Object.assign(ring.style, { width: `${d}px`, height: `${d}px`, transform: `translate(${e.clientX - r.left - d / 2}px, ${e.clientY - r.top - d / 2}px)` }); }
      if (!press1) return;
      if (press1.kind === "paint") { paint(e); return; }
      if (!press1.moved && Math.hypot(e.clientX - press1.x, e.clientY - press1.y) < 4) return;
      press1.moved = true;
      if (press1.kind === "thing" && gm) { const p = at(e); press1.thing.style.left = pct(p.x); press1.thing.style.top = pct(p.y); return; }
      look.pan(e.clientX - press1.x, e.clientY - press1.y);
      Object.assign(press1, { x: e.clientX, y: e.clientY });
    }, { signal });
    const release = async (e) => {
      const d = press1;
      press1 = null;
      if (!d) return;
      const p = at(e);
      const { thing } = d;
      try {
        if (e.type === "pointercancel") return;
        if (d.kind === "paint") await save(entry, { ...now(entry), fog });
        else if (d.moved && thing && gm) await edit(entry, { kind: "move", list: thing.dataset.pin ? "pins" : "notes", id: thing.dataset.pin ?? thing.dataset.note, x: p.x, y: p.y });
        else if (!d.moved && thing) await press(entry, thing, pointAt(e));
        else if (!d.moved && inside(p)) {
          if (d.tool === "pin") askPin(entry, pointAt(e), p);
          if (d.tool === "text") askNote(entry, pointAt(e), p);
          if (d.tool === "party") await edit(entry, { kind: "party", x: p.x, y: p.y });
        }
      } finally { cx.free(); }
    };
    view.addEventListener("pointerup", release, { signal });
    view.addEventListener("pointercancel", release, { signal });
    if (!gm) return;
    view.addEventListener("contextmenu", (e) => {
      const b = e.target.closest("[data-pin], [data-note]");
      e.preventDefault();
      if (b) thingMenu(entry, b.dataset.pin ? "pins" : "notes", b.dataset.pin ?? b.dataset.note, pointAt(e));
    }, { signal });
    view.addEventListener("dragover", (e) => e.preventDefault(), { signal });
    view.addEventListener("drop", async (e) => {
      e.preventDefault();
      let data = null;
      try { data = JSON.parse(e.dataTransfer?.getData("text/plain") || "null"); } catch { /* not a document */ }
      if (data?.type !== "JournalEntry" || !look) return;
      const [p, spot] = [at(e), pointAt(e)];
      const doc = await env.foundry.utils.fromUuid(data.uuid);
      if (doc && doc !== entry) askPin(entry, spot, p, doc.uuid, doc.name);
    }, { signal });
  }

  const menu = (entry) => {
    const map = now(entry);
    return !entry.isOwner ? [] : [
      { act: "src", label: L("BUXA.Jr.Map.Change") },
      map.fog.on && { act: "clear", label: L("BUXA.Jr.Map.RevealAll") }, map.fog.on && { act: "cover-all", label: L("BUXA.Jr.Map.HideAll") },
      map.party && { act: "noparty", label: L("BUXA.Jr.Map.NoParty") }
    ].filter(Boolean);
  };
  function pick(entry, what) {
    const map = now(entry);
    if (what === "src") pickSrc(entry);
    if (what === "clear" || what === "cover-all") save(entry, { ...map, fog: { ...map.fog, open: (what === "clear" ? "1" : "0").repeat(map.fog.cols * map.fog.rows) } });
    if (what === "noparty") edit(entry, { kind: "party", x: null });
  }

  return { full: true, draw, wire, menu, pick };
}
