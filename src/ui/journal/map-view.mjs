import { MODULE_ID } from "../../data/module.mjs";
import { readMap, mapView, mapEdit, fogToggle, fogPaint, fogSize } from "../../core/journal/map.mjs";

/**
 * Map journals in the codex (board 97). A picture with landmarks (click: open their journal), notes written on it,
 * fog painted on and off with a brush, and the party marker. The GM edits; players see what is revealed.
 * Tools (GM): move · landmark · text · reveal · hide · party. The fog brush saves when the mouse is released.
 * deps: { env, gateway } → { context(entry, codex), wire(root, entry, codex) }
 */
export function createMapView({ env, gateway }) {
  const L = (k) => env.game.i18n.localize(k);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const rawOf = (entry) => entry?._source?.flags?.[MODULE_ID]?.journal?.map;
  const save = (entry, map) => gateway.update(entry, { [`flags.${MODULE_ID}.journal.map`]: map }, { context: { action: "journal-map" } });
  const TOOLS = ["move", "pin", "text", "reveal", "hide", "party"];
  const pct = (v) => `${(v * 100).toFixed(3)}%`;

  async function context(entry, codex) {
    const gm = entry.isOwner === true;
    const map = mapView(readMap(rawOf(entry)), gm);
    const tool = codex.mapTool ?? "move";
    const journals = gm ? (env.game.journal?.contents ?? []).filter((j) => j.id !== entry.id).map((j) => ({ uuid: j.uuid, name: j.name })).sort((a, b) => a.name.localeCompare(b.name)) : [];
    const box = (p, list) => {
      if (!gm || codex.mapOpen !== p.id) return "";
      const hid = `<button type="button" data-mj-set="${list}" data-id="${p.id}" data-hidden="${!p.hidden}">${esc(L(p.hidden ? "BUXA.Jr.Reveal" : "BUXA.Jr.Hide"))}</button>`;
      const rm = `<button type="button" data-mj-remove="${list}" data-id="${p.id}">${esc(L("BUXA.Jr.Map.Remove"))}</button>`;
      if (list === "notes") return `<div class="bxf-mapj__box"><textarea data-mj-text="${p.id}" rows="2" aria-label="${esc(L("BUXA.Jr.Map.Note"))}">${esc(p.text)}</textarea><span>${hid}${rm}</span></div>`;
      const opts = [`<option value="">${esc(L("BUXA.Jr.Map.NoLink"))}</option>`, ...journals.map((j) => `<option value="${esc(j.uuid)}"${j.uuid === p.journal ? " selected" : ""}>${esc(j.name)}</option>`)].join("");
      return `<div class="bxf-mapj__box"><input type="text" data-mj-label="${p.id}" value="${esc(p.label)}" placeholder="${esc(L("BUXA.Jr.Map.Name"))}" aria-label="${esc(L("BUXA.Jr.Map.Name"))}"><select data-mj-journal="${p.id}" aria-label="${esc(L("BUXA.Jr.Map.Opens"))}">${opts}</select><span>${hid}${rm}</span></div>`;
    };
    const pins = map.pins.map((p, i) => `<div class="bxf-mapj__pin${p.hidden ? " is-hidden" : ""}" style="left:${pct(p.x)};top:${pct(p.y)}"><button type="button" data-mj-pin="${p.id}"${p.journal ? ` data-journal="${esc(p.journal)}"` : ""}><i><b>${i + 1}</b></i><span>${esc(p.label || L("BUXA.Jr.Map.Landmark"))}</span></button>${box(p, "pins")}</div>`).join("");
    const notes = map.notes.map((n) => `<div class="bxf-mapj__note${n.hidden ? " is-hidden" : ""}" style="left:${pct(n.x)};top:${pct(n.y)}"><button type="button" data-mj-note="${n.id}">${esc(n.text || "…")}</button>${box(n, "notes")}</div>`).join("");
    const party = map.party ? `<span class="bxf-mapj__party" style="left:${pct(map.party.x)};top:${pct(map.party.y)}" aria-label="${esc(L("BUXA.Jr.Map.Party"))}"></span>` : "";
    const tools = gm ? `<div class="bxf-mapj__tools">${TOOLS.map((t) => `<button type="button" class="${t === tool ? "is-on" : ""}" data-mj-tool="${t}">${esc(L(`BUXA.Jr.Map.Tool.${t}`))}</button>`).join("")}
<label class="bxf-mapj__fogsw"><input type="checkbox" data-mj-fog ${map.fog.on ? "checked" : ""}> ${esc(L("BUXA.Jr.Map.Fog"))}</label><button type="button" data-mj-src>${esc(L(map.src ? "BUXA.Jr.Map.Change" : "BUXA.Jr.Map.Pick"))}</button></div>
<p class="bxf-cx__hint">${esc(L(`BUXA.Jr.Map.Hint.${tool}`))}</p>` : "";
    const stage = map.src ? `<div class="bxf-mapj__stage is-${tool}${gm ? " is-gm" : ""}" data-mj-stage><img src="${esc(map.src)}" alt="" draggable="false"><canvas class="bxf-mapj__fog" data-mj-canvas></canvas>${notes}${pins}${party}</div>`
      : `<p class="bxf-cx__none">${esc(L(gm ? "BUXA.Jr.Map.NoPictureGm" : "BUXA.Jr.Map.NoPicture"))}</p>`;
    return { mapHtml: `<div class="bxf-mapj">${tools}${stage}</div>` };
  }

  function drawFog(canvas, fog, gm) {
    const img = canvas.parentElement.querySelector("img");
    const w = img.clientWidth;
    const h = img.clientHeight;
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext("2d");
    g.clearRect(0, 0, w, h);
    if (!fog.on) return;
    // Solid cells, the whole layer see-through for the GM (no seams where cells meet).
    g.fillStyle = "rgb(5, 7, 12)";
    canvas.style.opacity = gm ? "0.6" : "1";
    const cw = w / fog.cols;
    const ch = h / fog.rows;
    for (let j = 0; j < fog.rows; j++) for (let i = 0; i < fog.cols; i++) if (fog.open[j * fog.cols + i] !== "1") g.fillRect(Math.floor(i * cw), Math.floor(j * ch), Math.ceil(cw), Math.ceil(ch));
  }

  function wire(root, entry, codex) {
    const gm = entry.isOwner === true;
    const stage = root.querySelector("[data-mj-stage]");
    const canvas = root.querySelector("[data-mj-canvas]");
    let map = readMap(rawOf(entry));
    const randomID = () => env.foundry.utils.randomID();
    const commit = async (next) => { map = next; await save(entry, next); };
    const at = (e) => { const r = stage.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
    const img = stage?.querySelector("img");
    const paintFog = () => canvas && drawFog(canvas, map.fog, gm);
    if (img?.complete) paintFog(); else img?.addEventListener("load", paintFog, { once: true });

    root.querySelector(".bxf-mapj")?.addEventListener("click", async (e) => {
      const t = e.target.closest("[data-mj-tool]");
      if (t) { codex.mapTool = t.dataset.mjTool; return codex.render(); }
      if (e.target.closest("[data-mj-src]")) {
        const FP = env.foundry.applications.apps.FilePicker.implementation;
        return new FP({ type: "image", callback: (src) => commit({ ...map, src }).then(() => codex.render()) }).render(true);
      }
      const set = e.target.closest("[data-mj-set]");
      if (set) { await commit(mapEdit(map, { kind: "set", list: set.dataset.mjSet, id: set.dataset.id, hidden: set.dataset.hidden === "true" })); return codex.render(); }
      const rm = e.target.closest("[data-mj-remove]");
      if (rm) { codex.mapOpen = null; await commit(mapEdit(map, { kind: "remove", list: rm.dataset.mjRemove, id: rm.dataset.id })); return codex.render(); }
      // The click that ends a drag is not a click on the landmark.
      if (stage?.dataset.dragged) { delete stage.dataset.dragged; return undefined; }
      const pin = e.target.closest("[data-mj-pin]");
      if (pin) {
        if (gm && (codex.mapTool ?? "move") === "move") { codex.mapOpen = codex.mapOpen === pin.dataset.mjPin ? null : pin.dataset.mjPin; return codex.render(); }
        // A landmark opens its journal (players: when they may see it).
        const target = pin.dataset.journal ? await env.foundry.utils.fromUuid(pin.dataset.journal) : null;
        if (target?.visible) { codex.current = target.id; return codex.render(); }
        return undefined;
      }
      const note = e.target.closest("[data-mj-note]");
      if (note && gm) { codex.mapOpen = codex.mapOpen === note.dataset.mjNote ? null : note.dataset.mjNote; return codex.render(); }
      return undefined;
    });
    root.querySelector("[data-mj-fog]")?.addEventListener("change", async (e) => {
      await commit(fogToggle(map, e.target.checked, fogSize(img?.naturalWidth ?? 16, img?.naturalHeight ?? 10)));
      codex.render();
    });
    root.querySelector(".bxf-mapj")?.addEventListener("change", async (e) => {
      const lab = e.target.closest("[data-mj-label]");
      if (lab) await commit(mapEdit(map, { kind: "set", list: "pins", id: lab.dataset.mjLabel, label: lab.value }));
      const jr = e.target.closest("[data-mj-journal]");
      if (jr) await commit(mapEdit(map, { kind: "set", list: "pins", id: jr.dataset.mjJournal, journal: jr.value }));
      const tx = e.target.closest("[data-mj-text]");
      if (tx) await commit(mapEdit(map, { kind: "set", list: "notes", id: tx.dataset.mjText, text: tx.value }));
    });
    if (!stage || !gm) return;

    // GM on the picture: place, paint, drag.
    let painting = null;
    let dragging = null;
    stage.addEventListener("pointerdown", async (e) => {
      if (e.button !== 0) return;
      const tool = codex.mapTool ?? "move";
      const p = at(e);
      if (tool === "reveal" || tool === "hide") {
        if (!map.fog.on) return;
        painting = tool === "reveal";
        map = { ...map, fog: fogPaint(map.fog, p.x, p.y, 2, painting) };
        stage.setPointerCapture(e.pointerId);
        return paintFog();
      }
      const pin = e.target.closest("[data-mj-pin], [data-mj-note]");
      if (tool === "move" && pin && !e.target.closest(".bxf-mapj__box")) { dragging = { el: pin.parentElement, id: pin.dataset.mjPin ?? pin.dataset.mjNote, list: pin.dataset.mjPin ? "pins" : "notes", moved: false }; stage.setPointerCapture(e.pointerId); return undefined; }
      if (e.target.closest(".bxf-mapj__pin, .bxf-mapj__note")) return undefined;
      if (tool === "pin") { const id = randomID(); codex.mapOpen = id; await commit(mapEdit(map, { kind: "add", list: "pins", id, x: p.x, y: p.y })); return codex.render(); }
      if (tool === "text") { const id = randomID(); codex.mapOpen = id; await commit(mapEdit(map, { kind: "add", list: "notes", id, x: p.x, y: p.y, text: "" })); return codex.render(); }
      if (tool === "party") { await commit(mapEdit(map, { kind: "party", x: p.x, y: p.y })); return codex.render(); }
      return undefined;
    });
    stage.addEventListener("pointermove", (e) => {
      const p = at(e);
      if (painting !== null) { map = { ...map, fog: fogPaint(map.fog, p.x, p.y, 2, painting) }; paintFog(); return; }
      if (dragging) { dragging.moved = true; dragging.el.style.left = `${(p.x * 100).toFixed(3)}%`; dragging.el.style.top = `${(p.y * 100).toFixed(3)}%`; }
    });
    stage.addEventListener("pointerup", async (e) => {
      if (painting !== null) { painting = null; await save(entry, map); return; }
      if (dragging?.moved) { stage.dataset.dragged = "1"; const p = at(e); const d = dragging; dragging = null; await commit(mapEdit(map, { kind: "move", list: d.list, id: d.id, x: p.x, y: p.y })); codex.render(); return; }
      dragging = null;
    });
  }

  return { context, wire };
}
