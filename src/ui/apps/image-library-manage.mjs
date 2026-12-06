import { openPopover } from "../base/popover.mjs";
import { notices } from "../base/notices.mjs";
import { fileName, folderName, decodeName, rarityFolderNames } from "../../core/media/library.mjs";
import { RARITIES } from "../../core/rarity.mjs";
import {
  readAlbums, albumById, addAlbum, renameAlbum, colorAlbum, moveAlbum, deleteAlbum, addImages, removeImages, moveTargets, ALBUM_COLORS
} from "../../core/media/albums.mjs";

/**
 * Image library: managing folders and albums (board 66 C + E, owner 2026-11-21).
 * Real folders only where Foundry's file server allows it (new folders, uploads, copies; it cannot rename, move or
 * delete); albums are Buxa folders kept in the world setting "imageAlbums" (GM edits, everyone sees).
 * ctx: { s (library state), io, env, registry, root() → window element, scope() → listener scope,
 *        render(parts), afterFolderChange(source, path), newId() }
 */
export function createLibraryManage(ctx) {
  const { io, env, registry } = ctx;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const isGM = () => env.game.user?.isGM === true;

  /** A one-field popover form. → the text, or null when closed. */
  function askText(anchor, { title, value = "", ok }) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (v) => { if (!done) { done = true; resolve(v); } };
      const html = `<form class="bxf-lib__ask"><span class="bxf-lib__cap">${esc(title)}</span><input type="text" name="v" value="${esc(value)}" maxlength="80" autocomplete="off" spellcheck="false" aria-label="${esc(title)}"><button type="submit" class="bxf-btn bxf-btn--primary">${esc(ok)}</button></form>`;
      openPopover(ctx.root(), anchor, html, { scope: ctx.scope(), className: "bxf-pop--ask", onSubmit: (form, close) => { const v = form.elements.v.value; close(); finish(v); } });
      const pop = ctx.root().querySelector(".bxf-pop--ask");
      const input = pop?.querySelector("input");
      input?.focus();
      input?.select();
      // Closing without OK resolves null.
      const obs = new MutationObserver(() => { if (!pop?.isConnected) { obs.disconnect(); finish(null); } });
      if (pop?.parentElement) obs.observe(pop.parentElement, { childList: true });
    });
  }

  /** A menu of rows: [{ key, label, detail?, danger?, color? }] → the key, or null. */
  async function askMenu(anchor, entries) {
    const html = await env.foundry.applications.handlebars.renderTemplate(`${ctx.templateRoot}/actor/inv-menu.hbs`, { entries });
    return new Promise((resolve) => {
      let done = false;
      openPopover(ctx.root(), anchor, html, { scope: ctx.scope(), className: "bxf-pop--menu", onClick: (b, close) => { done = true; close(); resolve(b.dataset.pop); } });
      const pop = ctx.root().querySelector(".bxf-pop--menu");
      const obs = new MutationObserver(() => { if (!pop?.isConnected) { obs.disconnect(); if (!done) resolve(null); } });
      if (pop?.parentElement) obs.observe(pop.parentElement, { childList: true });
    });
  }

  // ---------- real folders

  async function newFolder(anchor, source, parent) {
    if (!io.canUpload(source, parent)) return notices.warn(L("BUXA.Lib.CannotWriteHere"));
    const raw = await askText(anchor, { title: L("BUXA.Lib.NewFolderTitle"), ok: L("BUXA.Lib.Create") });
    if (raw === null) return;
    const name = folderName(raw);
    if (!name) return notices.warn(L("BUXA.Lib.BadFolderName"));
    const have = (await io.list(source, parent, { fresh: true }).catch(() => null))?.dirs ?? [];
    if (have.some((d) => decodeName(d.split("/").pop()).toLowerCase() === name.toLowerCase())) return notices.warn(L("BUXA.Lib.FolderExists"));
    try { await io.makeFolder(source, parent ? `${parent}/${name}` : name); } catch (err) { return notices.error(F("BUXA.Lib.FolderFailed", { error: String(err?.message ?? err) })); }
    await ctx.afterFolderChange(source, parent);
    notices.info(F("BUXA.Lib.FolderMade", { name }));
  }

  /** Pictures from the computer into a folder. → the last uploaded path, or null. */
  async function uploadTo(files, source, target) {
    const images = files.filter((f) => /\.(apng|avif|bmp|gif|jpe?g|png|svg|tiff|webp)$/i.test(f.name));
    if (!images.length) { notices.warn(L("BUXA.Lib.UploadNotImage")); return null; }
    if (!io.canUpload(source, target)) { notices.warn(L("BUXA.Lib.CannotWriteHere")); return null; }
    let last = null;
    let ok = 0;
    for (const f of images) {
      let path;
      try { path = await io.upload(source, target, f); } catch { path = null; }
      if (path) { ok += 1; last = path; } else notices.error(F("BUXA.Lib.UploadFailed", { name: f.name }));
    }
    if (ok) notices.info(F("BUXA.Lib.Uploaded", { n: ok }));
    await ctx.afterFolderChange(source, target);
    return last;
  }

  /** Pictures already in the library copied into another folder (Foundry cannot move files: the originals stay). */
  async function copyInto(paths, source, target) {
    if (!io.canUpload(source, target)) return notices.warn(L("BUXA.Lib.CannotWriteHere"));
    const here = new Set((await io.list(source, target, { fresh: true }).catch(() => null))?.files?.map((f) => fileName(f)) ?? []);
    let ok = 0;
    for (const p of paths) {
      const name = fileName(p);
      if (here.has(name)) continue;
      try {
        const res = await fetch(p);
        if (!res.ok) throw new Error(res.statusText);
        const blob = await res.blob();
        if (await io.upload(source, target, new File([blob], name, { type: blob.type }))) ok += 1;
      } catch { notices.error(F("BUXA.Lib.CopyFailed", { name })); }
    }
    if (ok) notices.info(F("BUXA.Lib.Copied", { n: ok, folder: decodeName(target.split("/").pop() || target) }));
    else if (paths.length) notices.info(L("BUXA.Lib.CopyNothing"));
    await ctx.afterFolderChange(source, target);
  }

  /** One folder per rarity (its shown name) inside this one; folders already there are kept. */
  async function rarityFolders(source, path) {
    const have = new Set(((await io.list(source, path, { fresh: true }).catch(() => null))?.dirs ?? []).map((d) => decodeName(d.split("/").pop()).toLowerCase()));
    const names = rarityFolderNames(RARITIES.map((r) => L(`BUXA.Rarity.${r}`)), have);
    if (!names.length) return notices.info(L("BUXA.Lib.RaritiesNone"));
    let made = 0;
    let error = null;
    for (const n of names) {
      try { await io.makeFolder(source, path ? `${path}/${n}` : n); made++; } catch (err) { error ??= String(err?.message ?? err); }
    }
    await ctx.afterFolderChange(source, path);
    if (error) notices.warn(F("BUXA.Lib.RaritiesFailed", { error }));
    if (made) notices.info(F("BUXA.Lib.RaritiesMade", { n: made }));
  }

  /** The computer's file picker (pictures only); then(files). */
  function pickFiles(then) {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.multiple = true;
    input.addEventListener("change", () => then([...input.files]), { once: true });
    input.click();
  }

  // ---------- albums

  const albums = () => readAlbums(registry.get("imageAlbums"));
  async function save(next) {
    if (!isGM()) return false;
    const res = await registry.set("imageAlbums", next);
    if (!res?.ok) { notices.error(L("BUXA.Lib.AlbumFailed")); return false; }
    ctx.render(["tree", "grid", "foot"]);
    return true;
  }

  async function newAlbum(anchor, parent = null) {
    if (!isGM()) return null;
    const name = await askText(anchor, { title: L(parent ? "BUXA.Lib.NewAlbumInside" : "BUXA.Lib.NewAlbum"), ok: L("BUXA.Lib.Create") });
    if (!name?.trim()) return null;
    const id = ctx.newId();
    return (await save(addAlbum(albums(), { id, name, parent }))) ? id : null;
  }

  async function addToAlbum(id, paths) {
    if (!isGM()) return;
    const { data, added } = addImages(albums(), id, paths);
    if (!added) return notices.info(L("BUXA.Lib.AlbumHasThem"));
    if (await save(data)) notices.info(F("BUXA.Lib.AlbumAdded", { n: added, album: albumById(data, id)?.name ?? "" }));
  }

  async function removeFromAlbum(id, paths) {
    if (isGM()) await save(removeImages(albums(), id, paths));
  }

  /** Right-click an album (GM): rename, colour, move into…, new album inside, delete. */
  async function albumMenu(anchor, id) {
    if (!isGM()) return;
    const a = albumById(albums(), id);
    if (!a) return;
    const key = await askMenu(anchor, [
      { key: "rename", label: L("BUXA.Lib.Album.Rename") },
      { key: "color", label: L("BUXA.Lib.Album.Color") },
      { key: "move", label: L("BUXA.Lib.Album.Move") },
      { key: "inside", label: L("BUXA.Lib.NewAlbumInside") },
      { key: "delete", label: L("BUXA.Lib.Album.Delete"), detail: L("BUXA.Lib.Album.DeleteDetail"), danger: true }
    ]);
    if (key === "rename") {
      const name = await askText(anchor, { title: L("BUXA.Lib.Album.Rename"), value: a.name, ok: L("BUXA.Lib.Save") });
      if (name?.trim()) await save(renameAlbum(albums(), id, name));
    } else if (key === "color") {
      const c = await askMenu(anchor, ALBUM_COLORS.map((color, i) => ({ key: color, swatch: color, label: L(`BUXA.Lib.Album.Colors.${i}`) })));
      if (c) await save(colorAlbum(albums(), id, c));
    } else if (key === "move") {
      const targets = [{ key: "@top", label: L("BUXA.Lib.Album.Top") }, ...moveTargets(albums(), id).map((t) => ({ key: t.id, label: `${"· ".repeat(t.depth)}${t.name}` }))];
      const to = await askMenu(anchor, targets);
      if (to) await save(moveAlbum(albums(), id, to === "@top" ? null : to));
    } else if (key === "inside") {
      await newAlbum(anchor, id);
    } else if (key === "delete") {
      await save(deleteAlbum(albums(), id));
      if (ctx.s.album === id) ctx.s.album = null;
    }
  }

  /** Right-click a picture: add to an album (GM), remove from the open album (GM). */
  async function pictureMenu(anchor, paths) {
    if (!isGM()) return;
    const data = albums();
    const inAlbum = ctx.s.album ? albumById(data, ctx.s.album) : null;
    const entries = [
      ...(inAlbum ? [{ key: "@remove", label: L("BUXA.Lib.Album.RemovePic"), detail: L("BUXA.Lib.Album.RemovePicDetail") }] : []),
      ...data.albums.filter((a) => a.id !== inAlbum?.id).map((a) => ({ key: a.id, label: F("BUXA.Lib.Album.AddTo", { album: a.name }) })),
      { key: "@new", label: L("BUXA.Lib.Album.AddToNew") }
    ];
    const key = await askMenu(anchor, entries);
    if (!key) return;
    if (key === "@remove") return removeFromAlbum(inAlbum.id, paths);
    if (key === "@new") { const id = await newAlbum(anchor); if (id) await addToAlbum(id, paths); return; }
    await addToAlbum(key, paths);
  }

  return { askText, askMenu, newFolder, uploadTo, copyInto, rarityFolders, pickFiles, albums, newAlbum, addToAlbum, removeFromAlbum, albumMenu, pictureMenu };
}
