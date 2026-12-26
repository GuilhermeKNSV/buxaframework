import { imageEdit, visibleImages } from "../../core/journal/journal.mjs";
import { esc } from "../../core/html.mjs";
import { floatMenu, pointAt } from "../base/float.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { notices } from "../base/notices.mjs";

/**
 * Picture journals (board 126 A): a wall of pictures. A new one starts hidden; its eye shows it to the players who see the
 * journal, and "Show" opens it on their screens. The owner writes captions in place and drags pictures into order.
 * deps: { env, act (journal-actions), menus (journal-menus) }
 */
export function createImageView({ env, act, menus }) {
  const { L } = act;
  const shown = (entry) => visibleImages(act.flagOf(entry).images, entry.isOwner);
  const save = (entry, images) => act.setFlag(entry, { images });

  function draw(entry) {
    const own = entry.isOwner;
    const pics = shown(entry).map((i) => `<figure class="bxf-cx__shot${i.hidden ? " is-hidden" : ""}" data-key="i-${i.id}" data-pic="${i.id}"${own ? ' draggable="true"' : ""}><button type="button" class="bxf-cx__shotimg" data-pic-act="view" aria-label="${esc(i.caption || L("BUXA.Jr.Type.image"))}"><img src="${esc(i.src)}" alt="" loading="lazy" draggable="false"></button>
${own ? `<button type="button" class="bxf-cx__eye" data-pic-act="eye" aria-pressed="${!i.hidden}" aria-label="${esc(L(i.hidden ? "BUXA.Jr.Reveal" : "BUXA.Jr.Hide"))}"><i class="fa-solid ${i.hidden ? "fa-eye-slash" : "fa-eye"}" aria-hidden="true"></i></button><input type="text" maxlength="120" data-caption="${i.id}" value="${esc(i.caption)}" placeholder="${esc(L("BUXA.Jr.Caption"))}" aria-label="${esc(L("BUXA.Jr.Caption"))}">` : i.caption ? `<figcaption>${esc(i.caption)}</figcaption>` : ""}</figure>`).join("");
    if (!pics && !own) return `<p class="bxf-cx__none">${esc(L("BUXA.Jr.NoImages"))}</p>`;
    return `<div class="bxf-cx__wall">${pics}${own ? `<button type="button" class="bxf-cx__addpic" data-key="add" data-pic-act="add"><i class="fa-solid fa-plus" aria-hidden="true"></i>${esc(L("BUXA.Jr.AddImage"))}</button>` : ""}</div>`;
  }

  async function add(entry) {
    const picked = await pickImage({ type: "image", multi: 30 });
    let { images } = act.flagOf(entry);
    for (const src of (Array.isArray(picked) ? picked : [picked]).filter(Boolean)) images = imageEdit(images, { kind: "add", id: env.foundry.utils.randomID(), src });
    if (picked) await save(entry, images);
  }
  const popout = (entry, i) => new env.foundry.applications.apps.ImagePopout({ src: i.src, window: { title: i.caption || entry.name } });
  async function removePic(entry, i) {
    const { images } = act.flagOf(entry);
    const at = images.findIndex((x) => x.id === i.id);
    await save(entry, imageEdit(images, { kind: "remove", id: i.id }));
    notices.undo(L("BUXA.Jr.PicRemoved"), () => { const now = act.flagOf(entry).images; return save(entry, [...now.slice(0, at), i, ...now.slice(at)]); }, L("BUXA.Jr.Undo"));
  }

  function wire(root, entry, cx) {
    const { signal } = cx;
    const own = entry.isOwner;
    const of = (el) => shown(entry).find((i) => i.id === el?.closest?.("[data-pic]")?.dataset.pic) ?? null;
    root.addEventListener("click", (e) => {
      const what = e.target.closest("[data-pic-act]")?.dataset.picAct;
      const i = of(e.target);
      if (what === "view" && i) popout(entry, i).render({ force: true });
      if (what === "eye" && own) save(entry, imageEdit(act.flagOf(entry).images, { kind: "toggle", id: i.id }));
      if (what === "add" && own) add(entry);
    }, { signal });
    if (!own) return;
    root.addEventListener("change", (e) => { if (e.target.dataset.caption) save(entry, imageEdit(act.flagOf(entry).images, { kind: "caption", id: e.target.dataset.caption, text: e.target.value })); }, { signal });
    root.addEventListener("contextmenu", (e) => {
      const i = of(e.target);
      if (!i || e.target.matches("input")) return;
      e.preventDefault();
      const at = pointAt(e);
      floatMenu({
        env, at, title: i.caption || entry.name,
        items: [{ act: "show", label: L("BUXA.Jr.ShowPlayers") }, { act: "cover", label: L("BUXA.Jr.UseCover") }, "-", { act: "remove", label: L("BUXA.Jr.RemoveImg"), danger: true }],
        pick(what) {
          if (what === "show") menus.showMenu(at, L("BUXA.Jr.ShowPlayers"), (users) => popout(entry, i).shareImage(users ? { users } : {}));
          if (what === "cover") act.setFlag(entry, { cover: i.src });
          if (what === "remove") removePic(entry, i);
        }
      });
    }, { signal });
    let from = null;
    const over = (e) => { const t = e.target.closest?.("[data-pic]"); return from && t && t.dataset.pic !== from ? t : null; };
    root.addEventListener("dragstart", (e) => { from = e.target.closest?.("[data-pic]")?.dataset.pic ?? null; if (from) e.dataTransfer.setData("text/plain", JSON.stringify({ type: "Tile", texture: { src: of(e.target).src } })); }, { signal });
    root.addEventListener("dragover", (e) => { if (over(e)) e.preventDefault(); }, { signal });
    root.addEventListener("drop", (e) => {
      const t = over(e);
      if (!t) return;
      e.preventDefault();
      const { images } = act.flagOf(entry);
      const at = (id) => images.findIndex((i) => i.id === id);
      save(entry, imageEdit(images, { kind: "move", id: from, by: at(t.dataset.pic) - at(from) }));
    }, { signal });
    root.addEventListener("dragend", () => { from = null; }, { signal });
  }

  return { draw, wire };
}
