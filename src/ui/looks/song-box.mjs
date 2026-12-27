import { esc } from "../../core/html.mjs";
import { floatBox } from "../base/float.mjs";
import { find } from "../base/kit.mjs";

/**
 * Picks one of the tracks already in the Playlists tab (owner 2026-12-27): search, listen, click to use. Each playlist is
 * a group; music lists come first.
 * deps: { env, L, at (rect), value (PlaylistSound uuid or ""), listen(uuid) → playing uuid or "", onPick(uuid) }
 */
export function openSongBox({ env, L, at, value, listen, onPick }) {
  const box = floatBox({ env, at, label: L("BUXA.Lk.Music.pick"), kind: "bxf-float is-songs", onClose: () => listen("") });
  let query = "", playing = "";
  const lists = [...env.game.playlists].filter((p) => p.sounds.size).sort((a, b) => Number((a.channel || "music") !== "music") - Number((b.channel || "music") !== "music") || a.name.localeCompare(b.name));
  box.el.innerHTML = `${find("", L("BUXA.Lk.Music.search"))}<div class="bxf-songs"></div>`;
  const list = box.el.querySelector(".bxf-songs");
  const draw = () => {
    const q = query.trim().toLowerCase();
    const html = lists.map((p) => {
      const rows = [...p.sounds].filter((s) => !q || s.name.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
      return rows.length ? `<b class="bxf-songs__list">${esc(p.name)}</b>${rows.map((s) => `<div class="bxf-songs__row${s.uuid === value ? " is-on" : ""}"><button type="button" data-use="${esc(s.uuid)}" title="${esc(s.name)}">${esc(s.name)}</button><button type="button" class="bxf-songs__try" data-try="${esc(s.uuid)}">${esc(L(s.uuid === playing ? "BUXA.Lk.Music.stop" : "BUXA.Lk.Music.listen"))}</button></div>`).join("")}` : "";
    }).join("");
    list.innerHTML = html || `<p class="bxf-songs__none">${esc(L(lists.length ? "BUXA.Lk.Music.noMatch" : "BUXA.Lk.Music.noTracks"))}</p>`;
  };
  box.el.addEventListener("input", (e) => { if (e.target.matches("[data-find]")) { query = e.target.value; draw(); box.place(); } });
  box.el.addEventListener("click", (e) => {
    const use = e.target.closest("[data-use]"), hear = e.target.closest("[data-try]");
    if (hear) { playing = listen(hear.dataset.try === playing ? "" : hear.dataset.try); draw(); }
    if (use) { onPick(use.dataset.use); box.close(); }
  });
  draw();
  box.place();
  box.el.querySelector("[data-find]")?.focus({ preventScroll: true });
  return box;
}
