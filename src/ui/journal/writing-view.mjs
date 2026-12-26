import { linkNames } from "../../core/journal/journal.mjs";
import { esc } from "../../core/html.mjs";
import { floatMenu, pointAt } from "../base/float.mjs";
import { notices } from "../base/notices.mjs";

/**
 * Writing journals (board 126 A): the text, and a tab per page when there are more. The owner clicks the text to write in
 * Foundry's own editor ([[Name]] becomes a link when it is saved) and reveals secret blocks from here.
 * deps: { env, gateway, act (journal-actions), menus (journal-menus) }
 */
export function createWritingView({ env, gateway, act, menus }) {
  const { L, F } = act;
  const drawn = new WeakMap(); // text box → the html in it (it is redrawn by hand, so an open editor is left alone)

  /** The open page: the one picked, else its first text, else its first page. */
  function pageOf(entry, cx) {
    const all = act.pagesOf(entry);
    return all.find((p) => p.id === cx.pages.get(entry.id)) ?? all.find((p) => p.type === "text") ?? all[0] ?? null;
  }
  const enrich = (entry, page) => env.foundry.applications.ux.TextEditor.implementation.enrichHTML(page?.text?.content ?? "", { secrets: entry.isOwner, relativeTo: page ?? entry });
  const headings = (cx) => [...(cx.element?.querySelectorAll(".bxf-cx__text :is(h1, h2, h3)") ?? [])].filter((h) => h.textContent.trim());

  async function draw(entry, cx) {
    const all = act.pagesOf(entry);
    const page = pageOf(entry, cx);
    const own = entry.isOwner;
    const tabs = all.length > 1 ? `<nav class="bxf-cx__tabs" data-key="tabs">${all.map((p) => `<button type="button" data-page="${p.id}" data-key="p-${p.id}" aria-current="${p === page}"${own ? ' draggable="true"' : ""}>${esc(p.name)}</button>`).join("")}${own ? `<button type="button" class="is-add" data-add-page aria-label="${esc(L("BUXA.Jr.NewPage"))}"><i class="fa-solid fa-plus" aria-hidden="true"></i></button>` : ""}</nav>` : "";
    if (page?.type === "image") return `${tabs}<figure class="bxf-cx__figure" data-key="i-${page.id}"><button type="button" data-view><img src="${esc(page.src)}" alt=""></button>${page.image?.caption ? `<figcaption>${esc(page.image.caption)}</figcaption>` : ""}</figure>`;
    if (page && page.type !== "text") return `${tabs}<div class="bxf-cx__other" data-key="o-${page.id}"><button type="button" class="bxf-k-btn" data-sheet>${esc(F("BUXA.Jr.OpenPage", { name: page.name }))}</button></div>`;
    return `${tabs}<div class="bxf-cx__text${own ? " is-own" : ""}" data-own data-key="t-${page?.id ?? "new"}"${page?.text?.content?.trim() ? "" : ` data-empty="${esc(L(own ? "BUXA.Jr.WriteHere" : "BUXA.Jr.EmptyText"))}"`}>${await enrich(entry, page)}</div>`;
  }

  async function saveText(entry, page, html) {
    const byName = (n) => act.entries().find((e) => e.name.toLowerCase() === n.toLowerCase())?.id ?? null;
    const content = linkNames(html, byName);
    if (page) await gateway.update(page, { "text.content": content }, { context: { action: "journal-text" } });
    else await entry.createEmbeddedDocuments("JournalEntryPage", [{ name: entry.name, type: "text", text: { content } }]);
  }

  function write(box, entry, page, cx) {
    const Editor = env.foundry.applications.elements.HTMLProseMirrorElement;
    const el = Editor.create({ name: "text", value: page?.text?.content ?? "", toggled: true });
    const done = () => { drawn.delete(box); if (box.isConnected) { el.remove(); cx.render(); } };
    let saving = null;
    el.addEventListener("change", (e) => { e.stopPropagation(); saving = saveText(entry, page, el.value).catch((error) => notices.error(error.message)); });
    el.addEventListener("close", () => Promise.resolve(saving).then(done));
    el.addEventListener("open", () => el.querySelector(".ProseMirror")?.focus(), { once: true });
    el.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); el.save(); } });
    box.replaceChildren(el);
    el.open = true;
  }

  async function newPage(entry, cx, name) {
    if (!name) return;
    const last = act.pagesOf(entry).at(-1)?.sort ?? 0;
    const [made] = await entry.createEmbeddedDocuments("JournalEntryPage", [{ name, type: "text", sort: last + 100000, text: { content: "" } }]);
    if (made) cx.pages.set(entry.id, made.id);
    cx.render();
  }
  async function removePage(page) {
    const data = page.toObject();
    const entry = page.parent;
    await page.delete();
    notices.undo(F("BUXA.Jr.Deleted", { name: data.name }), () => entry.createEmbeddedDocuments("JournalEntryPage", [data], { keepId: true }), L("BUXA.Jr.Undo"));
  }
  const askPage = (entry, cx, at) => menus.ask({ at, title: L("BUXA.Jr.NewPage"), done: (name) => newPage(entry, cx, name) });
  function pageMenu(page, at) {
    floatMenu({
      env, at, title: page.name,
      items: [{ act: "show", label: L("BUXA.Jr.ShowPlayers") }, { act: "rename", label: L("BUXA.Pl.Menu.Rename") }, page.parent.pages.size > 1 && { act: "remove", label: L("BUXA.Jr.DeletePage"), danger: true }],
      pick(what, from) {
        if (what === "show") menus.showMenu(at, L("BUXA.Jr.ShowPlayers"), (users) => act.show(page, users));
        if (what === "rename") menus.ask({ at: from, title: L("BUXA.Pl.Menu.Rename"), value: page.name, done: (name) => { if (name) page.update({ name }); } });
        if (what === "remove") removePage(page);
      }
    });
  }

  function wire(root, entry, cx) {
    const { signal } = cx;
    const page = pageOf(entry, cx);
    const box = root.querySelector(".bxf-cx__text");
    if (box && !box.querySelector("prose-mirror")) {
      enrich(entry, page).then((html) => {
        if (signal.aborted || box.querySelector("prose-mirror") || drawn.get(box) === html) return;
        if (drawn.has(box) || box.innerHTML !== html) box.innerHTML = html;
        drawn.set(box, html);
      });
    }
    root.addEventListener("click", (e) => {
      const tab = e.target.closest("[data-page]");
      if (tab) { cx.pages.set(entry.id, tab.dataset.page); cx.render(); return; }
      const add = e.target.closest("[data-add-page]");
      if (add) { askPage(entry, cx, add.getBoundingClientRect()); return; }
      if (e.target.closest("[data-view]")) { new env.foundry.applications.apps.ImagePopout({ src: page.src, window: { title: page.name } }).render({ force: true }); return; }
      if (e.target.closest("[data-sheet]")) { page.sheet.render({ force: true }); return; }
      if (!entry.isOwner || !box?.contains(e.target) || e.target.closest("prose-mirror, a, button, img, summary") || !env.getSelection().isCollapsed) return;
      write(box, entry, page, cx);
    }, { signal });
    if (!entry.isOwner) return;
    // A press anywhere else on the page saves the text and puts the editor away.
    root.addEventListener("pointerdown", (e) => { const editor = box?.querySelector("prose-mirror"); if (editor && !box.contains(e.target)) editor.save(); }, { signal });
    // A secret block's own button: shown to everyone who sees the journal, or hidden again.
    box?.addEventListener("click", (e) => {
      const block = e.target.closest("button") && e.target.closest("secret-block");
      if (!block || e.target.closest("prose-mirror")) return;
      e.stopPropagation();
      gateway.update(page, { "text.content": block.toggleRevealed(page.text.content) }, { context: { action: "journal-secret" } });
    }, { signal, capture: true });
    root.addEventListener("contextmenu", (e) => {
      const p = entry.pages.get(e.target.closest("[data-page]")?.dataset.page);
      if (p) { e.preventDefault(); pageMenu(p, pointAt(e)); }
    }, { signal });
    wirePageDrag(root, entry, signal);
  }

  /** Pages drag to another place in the row. */
  function wirePageDrag(root, entry, signal) {
    let from = null;
    const over = (e) => { const t = e.target.closest?.("[data-page]"); return from && t && t.dataset.page !== from.id ? t : null; };
    root.addEventListener("dragstart", (e) => {
      from = entry.pages.get(e.target.closest?.("[data-page]")?.dataset.page) ?? null;
      if (from) e.dataTransfer.setData("text/plain", JSON.stringify(from.toDragData()));
    }, { signal });
    root.addEventListener("dragover", (e) => { if (over(e)) e.preventDefault(); }, { signal });
    root.addEventListener("drop", (e) => {
      const t = over(e);
      if (!t) return;
      e.preventDefault();
      const r = t.getBoundingClientRect();
      const target = entry.pages.get(t.dataset.page);
      from.sortRelative({ target, siblings: act.pagesOf(entry).filter((p) => p !== from), sortBefore: e.clientX < r.left + r.width / 2 });
    }, { signal });
    root.addEventListener("dragend", () => { from = null; }, { signal });
  }

  const menu = (entry, cx) => [
    headings(cx).length > 1 && { act: "headings", label: L("BUXA.Jr.Headings") },
    entry.isOwner && { act: "page", label: L("BUXA.Jr.NewPage") }
  ].filter(Boolean);
  function pick(entry, what, at, cx) {
    if (what === "page") askPage(entry, cx, at);
    if (what === "headings") {
      const list = headings(cx);
      menus.pickFrom({ at, title: L("BUXA.Jr.Headings"), items: list.map((h, i) => ({ id: String(i), name: h.textContent.trim() })), pick: (i) => list[i].scrollIntoView({ block: "start", behavior: env.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }) });
    }
  }

  return { draw, wire, menu, pick };
}
