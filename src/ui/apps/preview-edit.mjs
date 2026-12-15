import { enhanceTextBoxes, richHtml } from "../base/text-tools.mjs";
import { openItemMenu } from "../base/item-menu.mjs";
import { inlineEditor } from "./preview-inline.mjs";
import { wirePreviewMoves } from "./preview-moves.mjs";

/**
 * Editing on Configure's live preview (board 118 A; owner 2026-12-12: "edit directly on the preview", "make the
 * formatting always show", "no Shows as: the pen works directly on the preview", "rewrite it in the preview").
 * - The formatting bar always sits under the preview. Pick a colour or font, then drag the pen over words on the card.
 * - Double-click text on the card (name, type, description, a decoration, a ★ power): write right there; the
 *   formatting bar works on what you select. Esc, Done or a click elsewhere finishes. Other parts open their page.
 * - Drag any part of the card (dice, bonuses, powers, charges, description…) or a decoration to move it.
 * - Right-click: edit, copy, delete, move up / down, unbox (place it anywhere), add a divider / text / symbols here.
 * Edits go through hidden boxes with the field's data-path (outside the redrawn parts) or `set(nextDraft)`.
 * o: { scope, get() → draft, set(next), refresh(), openPage(tab), newId(), L(key) → text, doc }
 */
export function wirePreviewEdit(root, { scope, get, set, refresh, openPage, newId, L, doc = globalThis.document }) {
  const cardOf = () => root.querySelector(".bxf-config-preview__card .bxf-card");
  const keyOf = (el) => (["deco", "power", "bonus"].includes(el.dataset.pe) ? `${el.dataset.pe}:${el.dataset.peId}` : el.dataset.pe);
  const elOf = (key) => [...(cardOf()?.querySelectorAll("[data-pe]") ?? [])].find((el) => keyOf(el) === key) ?? null;
  const at = (path) => path.split(".").reduce((o, k) => o?.[k], get());
  const decoIndex = (id) => (get().decorations ?? []).findIndex((d) => d.id === id);
  let picked = null;
  let editing = null;
  let pending = null;
  let dock = null;
  let draftName = () => "";
  const inline = inlineEditor({ doc, scope, onDone: () => close() });

  /** What a piece edits: { path, multi, title } or null (it has no text of its own). */
  function fieldFor(key) {
    if (key === "name") return { path: "name", multi: false, title: L("BUXA.PE.What.name") };
    if (key === "typeLabel") return { path: "typeLabel", multi: false, title: L("BUXA.PE.What.typeLabel") };
    if (key === "desc") return get().description?.mode === "modular" ? null : { path: "description.text", multi: true, title: L("BUXA.PE.What.desc") };
    if (key.startsWith("power:effects.")) return at(key.slice(6)) ? { path: `${key.slice(6)}.text`, multi: true, title: L("BUXA.PE.What.power") } : null;
    if (key.startsWith("deco:")) {
      const i = decoIndex(key.slice(5));
      const d = get().decorations?.[i];
      if (d?.kind === "text") return { path: `decorations.${i}.text`, multi: true, title: L("BUXA.PE.What.deco") };
      if (d?.kind === "symbols") return { path: `decorations.${i}.glyph`, multi: false, title: L("BUXA.PE.What.symbols") };
    }
    return null;
  }
  const valueOf = (path) => (path === "name" ? draftName() : at(path) ?? "");

  /** The bar under the preview: always there while the preview shows. */
  function ensureDock() {
    const aside = root.querySelector(".bxf-config-preview");
    const content = root.querySelector(".window-content") ?? root;
    if (!aside || aside.classList.contains("is-hidden")) { if (dock) close(false); dock?.remove(); dock = null; watch?.disconnect(); watch = null; content.style.removeProperty("--pedit-h"); return null; }
    if (!dock) {
      dock = doc.createElement("div");
      dock.className = "bxf-pedit";
      dock.dataset.pedit = "";
      dock.innerHTML = `<div class="bxf-pedit__head"><b data-pe-title></b><span class="bxf-pedit__hint" data-pe-hint></span><button type="button" class="bxf-btn" data-pedit-done hidden></button></div>
        <textarea data-rich data-wt-nout data-pe-box hidden></textarea><input type="text" data-pe-line hidden><div data-pe-pool hidden></div>`;
      dock.querySelector("[data-pedit-done]").textContent = L("BUXA.PE.Done");
      content.append(dock);
      enhanceTextBoxes(dock);
      showState();
    }
    place(aside, content);
    // Owner 2026-12-12: the bar sometimes sat bottom-left, too narrow. It was measured once, sometimes before the
    // preview column had its size; it now follows the column whenever the window or the column changes size.
    if (!watch && typeof ResizeObserver === "function") {
      watch = new ResizeObserver(() => { const a = root.querySelector(".bxf-config-preview"); if (dock && a) place(a, content); });
      watch.observe(content);
      watch.observe(aside);
      scope.add?.(() => { watch?.disconnect(); watch = null; });
    } else if (watch) watch.observe(aside);
    return dock;
  }
  let watch = null;
  /** The bar spans the preview column exactly (measured on screen, so scrolling and offset parents cannot skew it). */
  function place(aside, content) {
    const a = aside.getBoundingClientRect();
    if (!a.width) { doc.defaultView?.requestAnimationFrame?.(() => { if (dock && aside.isConnected) place(aside, content); }); return; }
    const c = content.getBoundingClientRect();
    dock.style.left = `${a.left - c.left + content.scrollLeft}px`;
    dock.style.width = `${a.width}px`;
    content.style.setProperty("--pedit-h", `${dock.offsetHeight + 12}px`);
  }
  function showState() {
    if (!dock) return;
    const f = editing ? fieldFor(editing) : null;
    dock.querySelector("[data-pe-title]").textContent = f ? L("BUXA.PE.Editing").replace("{what}", f.title) : L("BUXA.PE.Idle");
    dock.querySelector("[data-pe-hint]").textContent = f ? L("BUXA.PE.EditingHint") : L("BUXA.PE.IdleHint");
    dock.querySelector("[data-pedit-done]").hidden = !f;
    dock.classList.toggle("is-editing", Boolean(f));
  }

  /** The card's written pieces become surfaces the pen paints on, each tied to a hidden box holding its text. */
  function surfaces() {
    const card = cardOf();
    const pool = dock?.querySelector("[data-pe-pool]");
    if (!card || !pool) return;
    const paths = [];
    for (const el of card.querySelectorAll("[data-pe='desc'], [data-pe='deco'], [data-pe='power']")) {
      const f = fieldFor(keyOf(el));
      if (!f?.multi) continue;
      const text = String(valueOf(f.path));
      const host = el.dataset.pe === "power" ? el.querySelector(".bxf-power__text") : el;
      if (!host) continue;
      // Drawn already with this text (a click must not redraw it, or a double-click never comes).
      if (el.dataset.wtFor === f.path && host.querySelector(":scope > [data-pe-text]")?.dataset.peSrc === text) { paths.push([f.path, text]); continue; }
      // A power keeps its condition and tag after the words.
      const tail = el.dataset.pe === "power" ? [...host.querySelectorAll(":scope > em, :scope > .bxf-tag")] : [];
      host.innerHTML = `<div class="bxf-rich" data-pe-text>${richHtml(text)}</div>`;
      host.firstElementChild.dataset.peSrc = text;
      host.append(...tail);
      el.dataset.wtOut = "";
      el.dataset.wtFor = f.path;
      paths.push([f.path, text]);
    }
    const keep = new Set(paths.map(([p]) => p));
    for (const b of pool.querySelectorAll("textarea")) if (!keep.has(b.dataset.path)) b.remove();
    for (const [path, text] of paths) {
      let b = [...pool.querySelectorAll("textarea")].find((x) => x.dataset.path === path);
      if (!b) { b = doc.createElement("textarea"); b.dataset.rich = ""; b.dataset.wtBare = ""; b.dataset.path = path; pool.append(b); }
      if (b.value !== text) b.value = text;
    }
  }

  /** After each redraw: the bar, the pen's surfaces, the piece being written, the picked one marked again. */
  function after() {
    if (!ensureDock()) return;
    surfaces();
    mark();
    if (pending && elOf(pending)) { const k = pending; pending = null; open(k); return; }
    if (editing) { const el = elOf(editing); if (el) inline.attach(el); else close(false); }
  }

  function mark() {
    for (const el of cardOf()?.querySelectorAll(".is-pe-sel, .is-pe-edit") ?? []) el.classList.remove("is-pe-sel", "is-pe-edit");
    if (picked) elOf(picked)?.classList.add("is-pe-sel");
    if (editing) elOf(editing)?.classList.add("is-pe-edit");
  }

  function open(key, point = null) {
    const f = fieldFor(key);
    if (!f) return openPage(key.startsWith("power:") || key.startsWith("bonus:") ? "fn-bonuses" : "overview");
    if (!ensureDock()) return undefined;
    close(false);
    editing = key;
    picked = key;
    const proxy = dock.querySelector(f.multi ? "[data-pe-box]" : "[data-pe-line]");
    // The writing box comes before the pen's boxes in the window, so the pen and the window both use it.
    proxy.dataset.path = f.path;
    proxy.value = String(valueOf(f.path));
    proxy.setSelectionRange(proxy.value.length, proxy.value.length);
    showState();
    inline.start(elOf(key), proxy, { rich: f.multi, point });
    return undefined;
  }
  function close(redraw = true) {
    if (!editing) return;
    inline.stop();
    for (const b of dock?.querySelectorAll("[data-pe-box], [data-pe-line]") ?? []) { delete b.dataset.path; b.value = ""; }
    editing = null;
    showState();
    if (redraw) refresh();
  }
  // A click anywhere but the piece, the bar or its panels finishes the writing.
  scope.listen(doc, "pointerdown", (e) => {
    if (!editing || inline.contains(e.target)) return;
    if (e.target.closest?.("[data-pedit], [data-wt-kit], .bxf-wt-float, .bxf-imenu")) return;
    close();
  }, true);

  // Owner 2026-12-13: with the pen, the eraser or an alignment on, the card is for painting: nothing is picked or moved.
  const toolOn = () => Boolean(dock?.querySelector(".bxf-wt__pen.is-on, .bxf-wt__erase.is-on, .bxf-wt__al .is-on"));
  const moves = wirePreviewMoves(root, { scope, get, set, cardOf, dockPen: toolOn, editingHas: (n) => inline.contains(n) });

  // ---- picking, writing, the menu ---------------------------------------------------------------------
  scope.listen(root, "click", (e) => {
    if (e.target.closest?.("[data-pedit-done]")) return close();
    const card = e.target.closest?.(".bxf-config-preview__card");
    if (!card || inline.contains(e.target) || toolOn()) return;
    const el = e.target.closest("[data-pe]");
    picked = el ? keyOf(el) : null;
    mark();
  });
  scope.listen(root, "dblclick", (e) => {
    if (!e.target.closest?.(".bxf-config-preview__card") || inline.contains(e.target)) return;
    const el = e.target.closest("[data-pe]");
    if (el) { e.preventDefault(); doc.getSelection()?.removeAllRanges(); return open(keyOf(el), { x: e.clientX, y: e.clientY }); }
    const page = e.target.closest("[data-pe-page]");
    if (page) openPage(page.dataset.pePage);
    return undefined;
  });

  // Lists the card shows a line of: copy, delete, move up / down.
  const listOf = (key) => {
    if (key.startsWith("deco:")) return { path: "decorations", i: decoIndex(key.slice(5)) };
    const m = /^(power|bonus):(effects|increases)\.(\d+)$/.exec(key);
    return m ? { path: m[2], i: Number(m[3]) } : null;
  };
  const listEdit = (key, fn) => {
    const l = listOf(key);
    const list = [...(get()[l?.path] ?? [])];
    if (!l || l.i < 0 || l.i >= list.length) return;
    fn(list, l.i);
    set({ ...get(), [l.path]: list });
  };
  const copyOf = (x) => ({ ...structuredClone(x), ...(typeof x.id === "string" ? { id: newId() } : {}), ...(x.free ? { free: { x: Math.min(100, x.free.x + 4), y: Math.min(100, x.free.y + 4) } } : {}) });

  scope.listen(root, "contextmenu", async (e) => {
    const card = e.target.closest?.(".bxf-config-preview__card");
    if (!card || inline.contains(e.target)) return;
    e.preventDefault();
    const el = e.target.closest("[data-pe]");
    const blk = e.target.closest("[data-blk]");
    const page = e.target.closest("[data-pe-page]");
    const key = el ? keyOf(el) : null;
    if (key) { picked = key; mark(); }
    const list = key ? listOf(key) : null;
    const n = list ? (get()[list.path] ?? []).length : 0;
    const isDeco = key?.startsWith("deco:");
    const d = isDeco ? get().decorations?.[list.i] : null;
    const free = blk ? Boolean(get().layout?.free?.[blk.dataset.blk]) : false;
    const full = (get().decorations ?? []).length >= 20;
    const entries = [
      key && fieldFor(key) ? { key: "edit", label: L("BUXA.PE.Edit") } : null,
      page && !key ? { key: "page", label: L("BUXA.PE.Open") } : null,
      list ? { key: "copy", label: L("BUXA.PE.Copy") } : key ? { key: "copyText", label: L("BUXA.PE.CopyText") } : null,
      list && !d?.free ? { key: "up", label: L("BUXA.PE.MoveUp"), disabled: list.i === 0 } : null,
      list && !d?.free ? { key: "down", label: L("BUXA.PE.MoveDown"), disabled: list.i >= n - 1 } : null,
      isDeco ? { key: "unbox", label: L(d?.free ? "BUXA.PE.Rebox" : "BUXA.PE.Unbox") } : null,
      list ? { key: "delete", label: L("BUXA.PE.Delete"), danger: true } : null,
      blk ? "-" : null,
      blk && !free ? { key: "partUp", label: L("BUXA.PE.PartUp") } : null,
      blk && !free ? { key: "partDown", label: L("BUXA.PE.PartDown") } : null,
      blk ? { key: "partUnbox", label: L(free ? "BUXA.PE.PartRebox" : "BUXA.PE.PartUnbox") } : null,
      "-",
      ...["divider", "text", "symbols", "spacer"].map((k) => ({ key: `add:${k}`, label: L(`BUXA.PE.Add.${k}`), disabled: full }))
    ].filter(Boolean);
    const k = await openItemMenu({ doc, anchor: el ?? blk ?? card, entries: entries.filter((x, i, a) => x !== "-" || (i > 0 && a[i - 1] !== "-")) });
    if (!k) return undefined;
    if (k === "edit") return open(key);
    if (k === "page") return openPage(page.dataset.pePage);
    if (k === "copyText") return doc.defaultView?.navigator?.clipboard?.writeText?.(el.textContent.trim());
    if (k === "copy") return listEdit(key, (l, i) => l.splice(i + 1, 0, copyOf(l[i])));
    if (k === "up" || k === "down") return listEdit(key, (l, i) => { const j = k === "up" ? i - 1 : i + 1; if (j >= 0 && j < l.length) [l[i], l[j]] = [l[j], l[i]]; });
    if (k === "delete") { if (picked === key) picked = null; return listEdit(key, (l, i) => l.splice(i, 1)); }
    if (k === "unbox") return listEdit(key, (l, i) => { if (l[i].free) { const { free: _f, ...rest } = l[i]; l[i] = rest; } else l[i] = { ...l[i], free: moves.placeOf(el, cardOf()) }; });
    if (k === "partUp" || k === "partDown") return moves.stepBlock(blk.dataset.blk, k === "partUp" ? -1 : 1);
    if (k === "partUnbox") return moves.unboxBlock(blk.dataset.blk, blk);
    if (k.startsWith("add:")) { const id = moves.addDeco(k.slice(4), e.clientY, newId(), L("BUXA.PE.NewText")); if (k === "add:text" && id) pending = `deco:${id}`; }
    return undefined;
  });

  return {
    after,
    /** The window's own name for the item (typed names live outside the draft). */
    useName(fn) { draftName = fn; },
    close: () => close(false)
  };
}
