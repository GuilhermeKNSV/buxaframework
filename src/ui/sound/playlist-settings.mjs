import { esc } from "../../core/html.mjs";
import { percentOf, toGain } from "../../core/sound/channels.mjs";
import { readList } from "../../core/sound/library.mjs";
import { floatBox } from "../base/float.mjs";
import { cross, flip, numberOf, step } from "../base/kit.mjs";
import { patch } from "../base/patch.mjs";
import { slider } from "./playlist-view.mjs";

/**
 * A playlist's settings, in a small box beside it (board 125 A): what you set once stays off the page.
 * deps: { env, at, list, act (playlist-actions) }
 */
export function openListSettings({ env, at, list, act }) {
  const { L } = act;
  const M = env.CONST.PLAYLIST_MODES;
  const box = floatBox({ env, at, label: L("BUXA.Pl.Settings"), kind: "bxf-float is-list", onClose: () => { env.Hooks.off("updatePlaylist", hook); } });
  let sliding = false;
  const line = (label, control) => `<div class="bxf-mu__line"><span>${esc(label)}</span>${control}</div>`;
  function draw() {
    if (sliding) return;
    const set = readList(act.flagOf(list, "list"));
    const fade = Math.round((list.fade ?? 0) / 100) / 10;
    patch(box.el, `<header><b>${esc(list.name)}</b>${cross("close", L("BUXA.BShop.Close"))}</header>
${line(L("BUXA.Pl.ListVolume"), slider("gain", percentOf(set.gain), L("BUXA.Pl.ListVolume")))}
${line(L("BUXA.Pl.Fade"), step("fade", fade, { max: 20, unit: "s", label: L("BUXA.Pl.Fade") }))}
${flip("combat", set.combat, L("BUXA.Pl.InCombat"))}
${flip("ambience", (list.channel || "music") !== "music", L("BUXA.Pl.Ambience"))}
${flip("effects", act.isEffects(list), L("BUXA.Pl.Effects"))}`);
  }
  const hook = env.Hooks.on("updatePlaylist", (p) => { if (p === list) draw(); });
  const setFade = (input, by) => { const n = numberOf(input, by); if (n === null) return draw(); input.value = n; return list.update({ fade: n > 0 ? Math.round(n * 1000) : null }); };
  const flips = {
    // One playlist goes with the fight.
    async combat(on) {
      if (on) for (const p of act.lists()) if (p !== list && act.flagOf(p, "list")?.combat) await act.setList(p, { combat: false });
      await act.setList(list, { combat: on });
    },
    ambience: (on) => list.update({ channel: on ? "environment" : "music" }),
    async effects(on) {
      await act.setList(list, { effects: on });
      await list.update({ mode: on ? M.DISABLED : M.SEQUENTIAL });
    }
  };
  const setGain = env.foundry.utils.debounce((v) => act.setList(list, { gain: toGain(v / 100) }), 100);
  box.el.addEventListener("click", (e) => {
    if (e.target.closest('[data-act="close"]')) return box.close();
    const f = e.target.closest("[data-flip]");
    if (f) return flips[f.dataset.flip](f.getAttribute("aria-checked") !== "true");
    const by = e.target.closest("[data-step]");
    return by ? setFade(by.parentElement.querySelector("[data-num]"), Number(by.dataset.by)) : undefined;
  });
  box.el.addEventListener("input", (e) => { if (e.target.matches("[data-range]")) { sliding = true; e.target.style.setProperty("--p", `${e.target.value}%`); setGain(Number(e.target.value)); } });
  box.el.addEventListener("change", (e) => { if (e.target.matches("[data-range]")) sliding = false; if (e.target.matches("[data-num]")) setFade(e.target); });
  draw();
  box.place();
  return box;
}
