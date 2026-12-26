import { esc } from "../../core/html.mjs";
import { fmtTime } from "../../core/sound/tracks.mjs";
import { pctOf } from "../../core/sound/wave.mjs";
import { btn, flip, step } from "../base/kit.mjs";
import { slider } from "./playlist-view.mjs";

/**
 * The music window's HTML (board 124 A, sources from board 58 A): what to play on the left when choosing, the trim
 * editor on the right. Pure: state in, a string for `patch` out.
 */
const icon = (name) => `<i class="fa-solid fa-${name}" aria-hidden="true"></i>`;

/** The bars as one shape: drawn twice, once dim and once lit inside the cut. */
export function wavePath(peaks) {
  return peaks.map((v, i) => { const h = Math.max(2, v * 96); return `M${i + 0.15} ${(50 - h / 2).toFixed(1)}h.7v${h.toFixed(1)}h-.7z`; }).join("");
}

export function createMusicView({ L, F }) {
  function sources(m) {
    const tab = (id) => `<button type="button" role="tab" class="bxf-mp__tab" aria-selected="${m.tab === id}" data-act="tab" data-tab="${id}">${esc(L(`BUXA.Mp.Tab.${id}`))}</button>`;
    const row = (act, attrs, name, on, ic, note = "") => `<button type="button" class="bxf-mp__it" data-act="${act}" ${attrs}${on ? ' aria-current="true"' : ""}>${icon(ic)}<span>${esc(name)}</span>${note ? `<small>${esc(note)}</small>` : ""}</button>`;
    const body = {
      files: () => `<div class="bxf-mp__folder"><button type="button" class="bxf-mu__ico is-box" data-act="up" aria-label="${esc(L("BUXA.Mp.Up"))}"${m.folder ? "" : " disabled"}>${icon("arrow-up")}</button><span>${esc(m.folder || "/")}</span><button type="button" class="bxf-mu__ico is-box" data-act="browse" aria-label="${esc(L("BUXA.Mp.Browse"))}">${icon("folder-open")}</button></div>
<div class="bxf-mp__items" data-key="files">${m.dirs.map((d) => row("dir", `data-path="${esc(d.path)}"`, d.name, false, "folder")).join("")}${m.files.map((f) => row("file", `data-path="${esc(f.path)}"`, f.name, f.on, "music")).join("")}${m.dirs.length + m.files.length ? "" : `<p class="bxf-mp__none">${esc(L("BUXA.Mp.NoFiles"))}</p>`}</div>`,
      youtube: () => `<div class="bxf-mp__link"><input type="text" class="bxf-k-in" data-link placeholder="${esc(L("BUXA.Mp.PasteLink"))}" aria-label="${esc(L("BUXA.Mp.PasteLink"))}"><p>${esc(L("BUXA.Mp.YtWarn"))}</p></div>`,
      playlists: () => `<div class="bxf-mp__items" data-key="lists">${m.tracks.map((t) => row("track", `data-sound="${esc(t.uuid)}"`, t.name, t.on, t.yt ? "play" : "music", t.list)).join("") || `<p class="bxf-mp__none">${esc(L("BUXA.Pl.Empty"))}</p>`}</div>`
    };
    return `<aside class="bxf-mp__src" data-key="src"><nav role="tablist">${["files", "youtube", "playlists"].map(tab).join("")}</nav>${body[m.tab]()}</aside>`;
  }

  function wave(m) {
    const { dur, trim } = m;
    if (!dur) return `<p class="bxf-mp__wait" data-key="wait">${esc(L(m.failed ? "BUXA.Mp.NoWave" : m.sel.yt ? "BUXA.Mp.LoadingVideo" : "BUXA.Mp.Loading"))}</p>`;
    const end = trim.end ?? dur;
    const shape = `<svg viewBox="0 0 ${m.peaks.length} 100" preserveAspectRatio="none" aria-hidden="true"><path d="${m.path}"/></svg>`;
    const edge = (id, sec, label) => `<div class="bxf-mp__edge is-${id}" data-edge="${id}" role="slider" tabindex="0" aria-label="${esc(L(label))}" aria-valuemin="0" aria-valuemax="${dur}" aria-valuenow="${sec}" aria-valuetext="${fmtTime(sec, true)}"><i></i></div>`;
    const tag = (id, sec, label) => `<input type="text" class="bxf-mp__tag is-${id}" data-time="${id}" value="${fmtTime(sec, true)}" aria-label="${esc(L(label))}" spellcheck="false">`;
    return `<div class="bxf-mp__line" data-key="line" data-line style="--a:${pctOf(trim.start, dur)}%;--b:${pctOf(end, dur)}%;--fi:${pctOf(trim.fadeIn, dur)}%;--fo:${pctOf(trim.fadeOut, dur)}%">
<div class="bxf-mp__tags">${tag("start", trim.start, "BUXA.Mp.Start")}${tag("end", end, "BUXA.Mp.End")}</div>
<div class="bxf-mp__wave" data-wave>${shape}<div class="bxf-mp__lit">${shape}</div><i class="bxf-mp__ramp is-in"></i><i class="bxf-mp__ramp is-out"></i>${edge("start", trim.start, "BUXA.Mp.Start")}${edge("end", end, "BUXA.Mp.End")}<i class="bxf-mp__head" data-own data-head></i></div>
<div class="bxf-mp__ruler" aria-hidden="true">${[0, 1, 2, 3, 4, 5, 6].map((i) => `<span>${fmtTime((dur * i) / 6, dur < 60)}</span>`).join("")}</div></div>`;
  }

  function editor(m) {
    const { sel, trim, dur } = m;
    const whole = trim.start === 0 && trim.end === null;
    const line = (label, control) => `<div class="bxf-mp__set"><span>${esc(label)}</span>${control}</div>`;
    return `<header class="bxf-mp__top">${sel.yt ? '<div class="bxf-mp__video" data-key="video" data-own data-video></div>' : ""}<div><input type="text" class="bxf-mu__name" data-name value="${esc(sel.name)}" maxlength="80" placeholder="${esc(L("BUXA.Pl.Name"))}" aria-label="${esc(L("BUXA.Pl.Name"))}"><p>${esc(m.sub)}</p></div>${btn("whole", L("BUXA.Mp.Whole"), { disabled: whole })}</header>
${wave(m)}
<div class="bxf-mp__keys"><button type="button" class="bxf-mp__play" data-act="play" aria-label="${esc(L(m.playing ? "BUXA.Pl.Pause" : "BUXA.Pl.Play"))}"${dur ? "" : " disabled"}>${icon(m.playing ? "pause" : "play")}</button>${btn("start-here", L("BUXA.Mp.StartHere"), { disabled: !dur })}${btn("end-here", L("BUXA.Mp.EndHere"), { disabled: !dur })}${btn("tail", L("BUXA.Mp.HearEnd"), { disabled: !dur })}<p><b data-own data-now>${fmtTime(m.at, true)}</b><span>${esc(L("BUXA.Mp.Hint"))}</span></p></div>
<div class="bxf-mp__sets">${line(L("BUXA.Mp.FadeIn"), step("fadeIn", trim.fadeIn, { max: 30, unit: "s", label: L("BUXA.Mp.FadeIn") }))}${line(L("BUXA.Mp.FadeOut"), step("fadeOut", trim.fadeOut, { max: 30, unit: "s", label: L("BUXA.Mp.FadeOut") }))}
<div class="bxf-mp__set is-vol"><span>${esc(L("BUXA.Pl.TrackVolume"))}</span>${slider("volume", m.volume, L("BUXA.Pl.TrackVolume"))}<b>${m.volume}%</b>${m.canEven ? btn("even", L("BUXA.Mp.EvenOut")) : ""}</div>${flip("loop", m.repeat, L("BUXA.Mp.Loop"))}</div>`;
  }

  return (m) => `<div class="bxf-mp${m.pick ? "" : " is-edit"}">${m.pick ? sources(m) : ""}<section class="bxf-mp__ed" data-key="ed-${esc(m.sel?.key ?? "none")}">${m.sel ? editor(m) : `<div class="bxf-mu__none"><b>${esc(L("BUXA.Mp.Title"))}</b><p>${esc(L("BUXA.Mp.Choose"))}</p></div>`}</section>
<footer class="bxf-mp__foot" data-key="foot"><span>${m.sel && m.dur ? esc(F("BUXA.Mp.Plays", { from: fmtTime(m.trim.start, true), to: fmtTime(m.trim.end ?? m.dur, true), len: fmtTime((m.trim.end ?? m.dur) - m.trim.start, true) })) : ""}</span>${btn("cancel", L("BUXA.Common.Cancel"), { kind: "is-quiet" })}${btn("save", L(m.pick ? "BUXA.Mp.Use" : "BUXA.Mp.Save"), { kind: "is-go", disabled: !m.sel })}</footer></div>`;
}
