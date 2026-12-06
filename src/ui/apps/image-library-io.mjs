import { MODULE_ID } from "../../data/module.mjs";
import { IMAGE_EXTENSIONS, usedImages } from "../../core/media/library.mjs";

/**
 * Foundry side of the Image Library: folder listings (cached), upload, images in use.
 * Listing goes through FilePicker.browse (the server's file API), the same one Foundry's own browser uses.
 */
// Board 66: folder tiles read every subfolder for its peek, so the cache holds many folders (each is small).
const CACHE_MAX = 2000;
const cache = new Map();

export function createLibraryIo(env) {
  const FP = () => env.foundry.applications.apps.FilePicker.implementation;
  const extensions = IMAGE_EXTENSIONS.map((e) => `.${e}`);

  /** { dirs, files } of a folder; served from the cache unless fresh. */
  async function list(source, target, { fresh = false } = {}) {
    const k = `${source}:${target}`;
    // A folder read again moves to the newest end, so the one you are in is never the one dropped (it would stay "Loading").
    if (!fresh && cache.has(k)) { const v = cache.get(k); cache.delete(k); cache.set(k, v); return v; }
    const res = await FP().browse(source, target, { extensions });
    const value = { dirs: [...(res.dirs ?? [])].sort(byName), files: [...(res.files ?? [])].sort(byName) };
    cache.set(k, value);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
    return value;
  }

  function forget(source, target) {
    cache.delete(`${source}:${target}`);
  }

  /** Owner 2026-11-28: pictures added on disk must show without F5, so each opening starts from the server. */
  function clear() {
    cache.clear();
  }

  function cached(source) {
    const out = new Map();
    for (const [k, v] of cache) if (k.startsWith(`${source}:`)) out.set(k, v);
    return out;
  }

  /** Foundry's own rule (FilePicker#canCreateFolder): user data only, not its root or package roots, not other packages. */
  function canUpload(source, rawTarget) {
    // Paths are relative to user data: "/modules/x" or "worlds/" name the same folders as "modules/x" and "worlds".
    const target = String(rawTarget ?? "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    if (source !== "data" || !target) return false;
    if (env.game.user?.can?.("FILES_UPLOAD") === false) return false;
    const [top, id] = target.split("/");
    if (["worlds", "systems", "modules"].includes(target)) return false;
    if (top === "worlds" && id !== env.game.world?.id) return false;
    if (top === "systems" || top === "modules") return false;
    return true;
  }

  async function upload(source, target, file) {
    const res = await FP().upload(source, target, file, {}, { notify: false });
    forget(source, target);
    return res?.path ?? null;
  }

  /** Every picture this world uses: items, actors and their items, tokens, scenes, Buxa looks. */
  function inUse() {
    const g = env.game;
    const owners = [];
    const itemPaths = (i) => {
      const r = i._source?.flags?.[MODULE_ID]?.item;
      return [i.img, r?.scene?.img, ...(Array.isArray(r?.stackArt) ? r.stackArt.map((t) => t?.img) : [])];
    };
    for (const i of g.items?.contents ?? []) owners.push({ label: i.name, paths: itemPaths(i) });
    for (const a of g.actors?.contents ?? []) {
      owners.push({ label: a.name, paths: [a.img, a.prototypeToken?.texture?.src] });
      for (const i of a.items?.contents ?? []) owners.push({ label: i.name, paths: itemPaths(i) });
    }
    for (const sc of g.scenes?.contents ?? []) {
      // V14 scenes have levels, each with its own background (sc.background is deprecated and reads the first only).
      const levels = sc.levels?.contents ?? [];
      owners.push({ label: sc.name, paths: levels.length ? levels.map((lv) => lv.background?.src) : [sc._source?.background?.src] });
      for (const t of sc.tokens?.contents ?? []) owners.push({ label: t.name, paths: [t.texture?.src] });
    }
    return usedImages(owners);
  }

  /** A new folder (FilePicker.createDirectory, the server's file API; same rule as uploading). */
  async function makeFolder(source, target) {
    await FP().createDirectory(source, target, {});
  }

  return { list, forget, clear, cached, canUpload, upload, makeFolder, inUse };
}

function byName(a, b) {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}
