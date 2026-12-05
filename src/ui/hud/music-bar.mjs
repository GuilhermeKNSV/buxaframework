import { musicPlaying, toggleMute } from "../../core/sound/music-bar.mjs";
import { toGain, toInput, percentOf } from "../../core/sound/channels.mjs";

const KEY = "buxaframework.musicUnmute";
const HOOKS = ["updatePlaylist", "updatePlaylistSound", "createPlaylistSound", "deletePlaylistSound", "deletePlaylist"];

/**
 * The music bar (owner 2026-12-05): beside the My settings button while music plays, a mute and a volume slider.
 * Both change only this player's music volume (Foundry's client setting core.globalPlaylistVolume, applied live),
 * so the same value shows in the playlist sidebar and in Equalize sound. The volume before a mute is kept in this
 * browser so unmuting brings it back.
 * deps: { env, anchor: () => the My settings button, labels: { mute, unmute, volume } } → { place }
 */
export function installMusicBar({ env, anchor, labels }) {
  const doc = env.document;
  const get = () => Number(env.game?.settings?.get("core", "globalPlaylistVolume")) || 0;
  const set = (g) => env.game.settings.set("core", "globalPlaylistVolume", g);
  const store = env.localStorage;

  const bar = doc.createElement("div");
  bar.className = "bxf bxf-music-bar";
  bar.hidden = true;
  bar.innerHTML = `<button type="button" class="bxf-music-bar__mute"><i class="fa-solid fa-volume-high" inert></i></button>`
    + `<input type="range" class="bxf-music-bar__vol" min="0" max="100" step="1"><span class="bxf-music-bar__pct"></span>`;
  const mute = bar.querySelector("button");
  const icon = mute.querySelector("i");
  const range = bar.querySelector("input");
  const pct = bar.querySelector("span");
  range.setAttribute("aria-label", labels.volume);
  doc.body.append(bar);

  function show() {
    const g = get();
    const muted = g <= 0;
    icon.className = `fa-solid ${muted ? "fa-volume-xmark" : g < toGain(0.5) ? "fa-volume-low" : "fa-volume-high"}`;
    mute.setAttribute("aria-label", muted ? labels.unmute : labels.mute);
    mute.setAttribute("aria-pressed", String(muted));
    bar.classList.toggle("is-muted", muted);
    if (doc.activeElement !== range) range.value = String(Math.round(toInput(g) * 100));
    pct.textContent = `${percentOf(g)}%`;
  }

  function place() {
    const btn = anchor?.();
    const playing = musicPlaying(env.game?.playlists ?? []);
    if (!btn || btn.hidden || !playing) { bar.hidden = true; return; }
    const r = btn.getBoundingClientRect();
    bar.hidden = !r.width;
    bar.style.left = `${Math.round(r.right + 6)}px`;
    bar.style.top = `${Math.round(r.top)}px`;
    show();
  }

  mute.addEventListener("click", () => {
    const { gain, remember } = toggleMute(get(), Number(store?.getItem(KEY)));
    if (remember === null) store?.removeItem(KEY); else store?.setItem(KEY, String(remember));
    set(gain);
  });
  range.addEventListener("input", () => { set(toGain(Number(range.value) / 100)); pct.textContent = `${range.value}%`; });
  range.addEventListener("change", () => show());

  const later = () => env.requestAnimationFrame(place);
  for (const h of HOOKS) env.Hooks.on(h, later);
  env.Hooks.on("globalPlaylistVolumeChanged", () => { if (!bar.hidden) show(); });
  later();
  return { place, element: bar };
}
