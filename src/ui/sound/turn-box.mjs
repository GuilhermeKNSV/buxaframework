import { stillOf } from "../../core/media/still.mjs";
import { esc } from "../../core/html.mjs";
import { otherSongs, readTurn, togglePerson, TURN_FADE, TURN_VERSION } from "../../core/sound/turn-music.mjs";
import { cross, numberOf, seg, step } from "../base/kit.mjs";
import { floatBox } from "../base/float.mjs";
import { patch } from "../base/patch.mjs";

/**
 * "Play on whose turn?" (board 124): links a track to the players' characters, or to any creature. The faces are the
 * characters, whoever is in the fight, the tokens selected on the map (selecting one while this is open adds it) and
 * what is dropped here from the Actors tab. Every change saves at once; a creature has one song, so picking it here
 * takes it from the other track.
 * deps: { env, at, sound, act (playlist-actions), gateway, songs() → [{ uuid, turn }] }
 */
export function openTurnBox({ env, at, sound, act, gateway, songs }) {
  const { L, F } = act;
  const context = { action: "turn-song" };
  const extra = new Map(); // dropped or selected here
  const turn = () => readTurn(act.flagOf(sound, "turn"));

  /** One token of many ("Goblin 3") is meant by itself; a character's token means the character. */
  const ofToken = (t) => (t ? { uuid: t.actorLink || !t.actorId ? t.actor?.uuid ?? t.uuid : t.uuid, name: t.name, img: stillOf(t.texture?.src, t.actor?.img) } : null);
  const ofActor = (a) => ({ uuid: a.uuid, name: a.name, img: stillOf(a.prototypeToken?.texture?.src, a.img) });

  function people() {
    const all = new Map(); // uuid → person
    const add = (p) => { if (p?.uuid && !all.has(p.uuid)) all.set(p.uuid, p); };
    for (const p of turn()?.who ?? []) add(p);
    for (const u of env.game.users) if (u.character) add(ofActor(u.character));
    for (const c of env.game.combat?.combatants ?? []) add(ofToken(c.token) ?? (c.actor ? ofActor(c.actor) : null));
    for (const p of extra.values()) add(p);
    return [...all.values()].slice(0, 24);
  }

  function draw() {
    if (!sound.parent?.sounds?.get(sound.id)) return box.close();
    const cur = turn();
    const on = new Set(cur?.who.map((p) => p.uuid));
    const face = (p) => `<button type="button" class="bxf-turn__face" data-key="${esc(p.uuid)}" data-face="${esc(p.uuid)}" aria-pressed="${on.has(p.uuid)}"><img src="${esc(p.img || "icons/svg/mystery-man.svg")}" alt=""><span>${esc(p.name)}</span></button>`;
    const others = songs();
    const elsewhere = people().filter((p) => !on.has(p.uuid)).map((p) => [p, otherSongs(others, p.uuid, sound.uuid)[0]]).filter(([, t]) => t);
    const line = (label, control) => `<div class="bxf-turn__line"><span>${esc(L(label))}</span>${control}</div>`;
    patch(box.el, `<header><b>${esc(L("BUXA.Turn.Title"))}</b>${cross("close", L("BUXA.BShop.Close"))}</header>
<div class="bxf-turn__faces">${people().map(face).join("")}</div>
<p>${esc(L("BUXA.Turn.Hint"))}</p>
${elsewhere.map(([p, t]) => `<p data-key="else-${esc(p.uuid)}">${esc(F("BUXA.Turn.Has", { name: p.name, song: env.foundry.utils.fromUuidSync(t.uuid)?.name ?? "" }))}</p>`).join("")}
<div class="bxf-turn__set${cur ? "" : " is-off"}" data-key="set"${cur ? "" : " inert"}>
${line("BUXA.Turn.Each", seg("each", ["restart", "resume"].map((x) => [x, L(`BUXA.Turn.EachOpt.${x}`)]), cur?.each ?? "restart", { label: L("BUXA.Turn.Each") }))}
${line("BUXA.Turn.After", seg("after", ["back", "stop"].map((x) => [x, L(`BUXA.Turn.AfterOpt.${x}`)]), cur?.after ?? "back", { label: L("BUXA.Turn.After") }))}
${line("BUXA.Turn.Fade", step("fade", cur?.fade ?? TURN_FADE.initial, { max: TURN_FADE.max, unit: "s", label: L("BUXA.Turn.Fade") }))}</div>`);
  }

  async function toggle(p) {
    const adding = !turn()?.who.some((x) => x.uuid === p.uuid);
    if (adding) {
      for (const t of otherSongs(songs(), p.uuid, sound.uuid)) {
        const other = env.foundry.utils.fromUuidSync(t.uuid);
        if (other) await gateway.updateFlag(other, "turn", (cur) => togglePerson(cur, p), { context });
      }
    }
    await gateway.updateFlag(sound, "turn", (cur) => togglePerson(cur, p), { context });
    draw();
  }
  const set = async (changes) => { await gateway.updateFlag(sound, "turn", (cur) => (cur ? { ...cur, schemaVersion: TURN_VERSION, ...changes } : cur), { context }); draw(); };

  const selected = (token, on) => { if (on === false) return; const p = ofToken(token?.document ?? token); if (p) { extra.set(p.uuid, p); draw(); } };
  const hook = env.Hooks.on("controlToken", selected);
  const box = floatBox({ env, at, label: L("BUXA.Turn.Title"), kind: "bxf-float is-turn", onClose: () => env.Hooks.off("controlToken", hook) });
  for (const t of env.canvas?.tokens?.controlled ?? []) { const p = ofToken(t.document); if (p) extra.set(p.uuid, p); }

  box.el.addEventListener("click", (e) => {
    const f = e.target.closest("[data-face]");
    if (f) { const p = people().find((x) => x.uuid === f.dataset.face); if (p) toggle(p); return; }
    if (e.target.closest('[data-act="close"]')) return box.close();
    const s = e.target.closest("[data-set]");
    if (s) return set({ [s.dataset.set]: s.dataset.value });
    const by = e.target.closest("[data-step]");
    if (by) { const n = numberOf(by.parentElement.querySelector("[data-num]"), Number(by.dataset.by)); if (n !== null) set({ fade: n }); }
  });
  box.el.addEventListener("change", (e) => { if (e.target.matches("[data-num]")) { const n = numberOf(e.target); if (n === null) draw(); else set({ fade: n }); } });
  box.el.addEventListener("dragover", (e) => { e.preventDefault(); box.el.classList.add("is-over"); });
  box.el.addEventListener("dragleave", (e) => { if (!box.el.contains(e.relatedTarget)) box.el.classList.remove("is-over"); });
  box.el.addEventListener("drop", async (e) => {
    e.preventDefault();
    e.stopPropagation();
    box.el.classList.remove("is-over");
    let data = null;
    try { data = JSON.parse(e.dataTransfer?.getData("text/plain") || "null"); } catch { /* not ours */ }
    const doc = data?.uuid && ["Actor", "Token"].includes(data.type) ? await env.fromUuid(data.uuid) : null;
    const p = doc?.documentName === "Token" ? ofToken(doc) : doc?.documentName === "Actor" ? ofActor(doc) : null;
    if (!p) return;
    extra.set(p.uuid, p);
    if (turn()?.who.some((x) => x.uuid === p.uuid)) draw(); else await toggle(p);
  });
  draw();
  box.place();
  return box;
}
