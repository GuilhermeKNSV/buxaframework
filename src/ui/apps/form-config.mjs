import { formOf, FORM_LIMITS, isFormKind } from "../../core/forms/forms.mjs";
import { ANIMS, readLooks } from "../../core/looks/looks.mjs";
import { THEME_IN, readSongs } from "../../core/looks/worn.mjs";
import { openSongBox } from "../looks/song-box.mjs";
import { tracksOf } from "../sound/tracks.mjs";
import { tagsOf } from "../../core/categories/categories.mjs";

/**
 * Board 95 A: Configure → Form (a form skill only). Pure.
 * o: { L, F, resources: [{ id, label }], cats: [{ id, name, color }], choices: { skills, things, effects } ([{ value: uuid, label }]),
 *      nameOf(uuid) → name, errors }
 */
export function formConfigView(draft, o) {
  if (!isFormKind(draft.kind)) return null;
  const { L, F } = o;
  const f = formOf(draft);
  const opt = (value, label, on) => ({ value, label, selected: on });
  const resOpts = (cur, none) => [opt("", none, !cur), ...o.resources.map((r) => opt(r.id, r.label, r.id === cur))];
  const list = (key, choices) => ({
    picked: f[key].map((u) => ({ uuid: u, name: o.nameOf(u) ?? "?" })),
    add: [opt("", L("BUXA.Form.Cfg.addPick"), true), ...choices.filter((c) => !f[key].includes(c.value)).map((c) => opt(c.value, c.label, false))],
    full: f[key].length >= FORM_LIMITS.list
  });
  // Owner 2026-12-12: the form's own "while on" effects and DNA, edited here (they are its attached effects
  // "while equipped" and its DNA grants "while the form is on"; the form counts as equipped only while it is on).
  const fxOn = formEffects(draft);
  const dnaOn = formDna(draft);
  const side = (key, uuids, choices) => ({
    path: `form.${key}`, picked: uuids.map((u) => ({ uuid: u, name: o.nameOf(u) ?? "?" })),
    add: [opt("", L("BUXA.Form.Cfg.addPick"), true), ...(choices ?? []).filter((c) => !uuids.includes(c.value)).map((c) => opt(c.value, c.label, false))],
    full: uuids.length >= FORM_LIMITS.list
  });
  const err = (p) => o.errors?.[p] ?? "";
  return {
    lasts: ["ended", "turns"].map((v) => ({ value: v, label: L(`BUXA.Form.Cfg.lasts.${v}`), selected: f.lasts === v })),
    timed: f.lasts === "turns", turns: f.turns,
    upkeep: { on: Boolean(f.upkeep), amount: f.upkeep?.amount ?? 1, res: resOpts(f.upkeep?.resource ?? "", L("BUXA.Form.Cfg.noCost")) },
    below: { on: Boolean(f.below), pct: f.below?.pct ?? 25, res: resOpts(f.below?.resource ?? "", L("BUXA.Form.Cfg.noBelow")) },
    stacks: f.stacks === true, fight: f.fight === true, locked: f.locked === true,
    look: { ...lookView(f, o, L), token: f.look?.token ?? "", art: f.look?.art ?? "", anims: ANIMS.map((a) => opt(a, L(`BUXA.Lk.Anims.${a}.Name`), (f.look?.anim || "flash") === a)) },
    // Skills it lends, items and skills (or whole categories) it turns off, effects after it ends.
    lists: [
      { path: "form.on", label: L("BUXA.Form.Cfg.on"), ...list("on", o.choices.skills) },
      { path: "form.off", label: L("BUXA.Form.Cfg.off"), ...list("off", o.choices.things), cats: o.cats.filter((c) => f.offCats.includes(c.id)),
        catAdd: o.cats.length ? [opt("", L("BUXA.Form.Cfg.addCat"), true), ...o.cats.filter((c) => !f.offCats.includes(c.id) && !tagsOf(draft).includes(c.id)).map((c) => opt(c.id, c.name, false))] : null },
      { label: L("BUXA.Form.Cfg.fx"), ...side("fx", fxOn, o.choices.effects) },
      { label: L("BUXA.Form.Cfg.dna"), ...side("dna", dnaOn, o.choices.dna) },
      { path: "form.after", label: L("BUXA.Form.Cfg.after"), ...list("after", o.choices.effects) }
    ],
    summary: [f.lasts === "turns" ? F("BUXA.Form.Cfg.sumTurns", { n: f.turns }) : L("BUXA.Form.Cfg.lasts.ended"), f.upkeep ? F("BUXA.Form.Bar.upkeep", { n: f.upkeep.amount, res: o.resources.find((r) => r.id === f.upkeep.resource)?.label ?? f.upkeep.resource }) : ""].filter(Boolean).join(" · "),
    err: err("form.turns") || err("form.upkeep.amount") || err("form.below.pct") || err("form.on") || err("form.off") || err("form.after")
  };
}

/** Which look of the character it puts on (by name), and the music it brings (owner 2026-12-27). */
function lookView(f, o, L) {
  const songs = readSongs(f.look);
  const known = o.choices.looks ?? [], card = f.look?.card ?? "";
  return {
    card, known, isCard: Boolean(card),
    songs: ["turn", "theme"].map((key) => ({ key, label: L(`BUXA.Lk.Music.${key}`), on: Boolean(songs[key]), ...(o.choices.song?.(songs[key]) ?? { title: L("BUXA.Lk.Music.none"), list: "" }) })),
    when: songs.theme ? THEME_IN.map((v) => ({ value: v, label: L(`BUXA.Lk.Music.in.${v}`), selected: songs.in === v })) : null
  };
}

const int = (raw, lo, hi, dflt) => { const n = Number.parseInt(String(raw), 10); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };

/** One edit of the Form page. → next draft, or null when the path is not one of these. */
export function formEdit(draft, path, raw) {
  if (!path.startsWith("form.") || !isFormKind(draft.kind)) return null;
  const f = formOf(draft);
  const put = (patch) => ({ ...draft, form: { ...f, ...patch } });
  const v = String(raw ?? "");
  switch (path) {
    case "form.lasts": return put({ lasts: v === "turns" ? "turns" : "ended" });
    case "form.turns": return put({ turns: int(raw, 1, FORM_LIMITS.turns, f.turns) });
    case "form.stacks": case "form.fight": case "form.locked": return put({ [path.slice(5)]: raw === true || raw === "true" });
    case "form.upkeep.resource": return put({ upkeep: v ? { resource: v, amount: f.upkeep?.amount ?? 1 } : null });
    case "form.upkeep.amount": return f.upkeep ? put({ upkeep: { ...f.upkeep, amount: int(raw, 1, FORM_LIMITS.amount, f.upkeep.amount) } }) : draft;
    case "form.below.resource": return put({ below: v ? { resource: v, pct: f.below?.pct ?? 25 } : null });
    case "form.below.pct": return f.below ? put({ below: { ...f.below, pct: int(raw, 1, 100, f.below.pct) } }) : draft;
    case "form.look.token": case "form.look.art": case "form.look.anim": case "form.look.card": case "form.look.turn": case "form.look.theme": case "form.look.in": return put({ look: { ...f.look, [path.slice(10)]: v.trim() } });
    default: break;
  }
  // Effects / DNA while on live in the item's attached effects and DNA grants.
  const s = /^form\.(fx|dna)\.(add|remove)$/.exec(path);
  if (s) {
    const [, key, op] = s;
    const id = () => `f${Math.random().toString(36).slice(2, 10)}`;
    if (key === "fx") {
      const list = Array.isArray(draft.attached) ? draft.attached : [];
      if (op === "remove") return { ...draft, attached: list.filter((a) => !(a.when === "equipped" && a.uuid === v)) };
      return v && !formEffects(draft).includes(v) && formEffects(draft).length < FORM_LIMITS.list ? { ...draft, attached: [...list, { id: id(), uuid: v, when: "equipped", target: "self" }] } : draft;
    }
    const list = Array.isArray(draft.dnaGrants) ? draft.dnaGrants : [];
    if (op === "remove") return { ...draft, dnaGrants: list.filter((g) => !(g.lasts === "form" && g.dna === v)) };
    // It takes the DNA's field while the form is on; what was there comes back when the form ends.
    return v && !formDna(draft).includes(v) && list.length < 12 ? { ...draft, dnaGrants: [...list, { id: id(), dna: v, mode: "give", lasts: "form", activate: "replace", field: "" }] } : draft;
  }
  const m = /^form\.(on|off|after|offCats)\.(add|remove)$/.exec(path);
  if (!m) return null;
  const [, key, op] = m;
  if (op === "add") return v && !f[key].includes(v) && f[key].length < FORM_LIMITS.list ? put({ [key]: [...f[key], v] }) : draft;
  return put({ [key]: f[key].filter((x) => x !== v) });
}

/** The effects a form gives while it is on (its attached effects "while equipped"). */
export const formEffects = (draft) => (Array.isArray(draft.attached) ? draft.attached : []).filter((a) => a.when === "equipped" && a.uuid).map((a) => a.uuid);
/** The DNA a form lends while it is on (its DNA grants "while the form is on"). */
export const formDna = (draft) => (Array.isArray(draft.dnaGrants) ? draft.dnaGrants : []).filter((g) => g.mode === "give" && g.lasts === "form" && g.dna).map((g) => g.dna);

/** The Form page's picture buttons (data-form-pick="token" | "art") and its music. pickImage(current) → Promise<path | null> */
export function wireFormConfig(root, { scope, env, get, set, pickImage }) {
  scope.listen(root, "click", async (event) => {
    const song = event.target.closest?.("[data-form-song]"), off = event.target.closest?.("[data-form-song-off]");
    if (off && root.contains(off)) return void set(formEdit(get(), `form.look.${off.dataset.formSongOff}`, ""));
    if (song && root.contains(song)) {
      const key = song.dataset.formSong, tracks = tracksOf(env);
      return void openSongBox({ env, L: (k) => env.game.i18n.localize(k), at: song.getBoundingClientRect(), value: readSongs(formOf(get()).look)[key], listen: (uuid) => { if (uuid) tracks?.listen(uuid); else tracks?.hush(); return uuid; }, onPick: (uuid) => set(formEdit(get(), `form.look.${key}`, uuid)) });
    }
    const b = event.target.closest?.("[data-form-pick]");
    if (!b || !root.contains(b)) return;
    const key = b.dataset.formPick;
    const picked = await pickImage(formOf(get()).look?.[key] ?? "");
    if (picked) set(formEdit(get(), `form.look.${key}`, picked));
  });
}

/** The world's picks for the Form page: skills to lend, items and skills to turn off, effects for after it ends. */
export function formChoices(env, self, effects) {
  const flag = (i) => i.flags?.buxaframework?.item;
  const byName = (a, b) => a.label.localeCompare(b.label);
  const world = (env.game.items?.contents ?? []).filter((i) => i.uuid !== self?.uuid && flag(i));
  const skillKinds = ["magic", "passive", "branch", "form"];
  return {
    skills: world.filter((i) => skillKinds.includes(flag(i).kind)).map((i) => ({ value: i.uuid, label: i.name })).sort(byName),
    things: world.filter((i) => !["effect", "dna"].includes(flag(i).kind)).map((i) => ({ value: i.uuid, label: i.name })).sort(byName),
    effects: (effects?.list?.() ?? []).map((r) => ({ value: r.uuid, label: r.name })).sort(byName),
    looks: self?.actor ? readLooks(self.actor.flags?.buxaframework?.looks).cards.map((c) => c.name) : [],
    song: (uuid) => tracksOf(env)?.info(uuid) ?? null,
    dna: world.filter((i) => flag(i).kind === "dna").map((i) => ({ value: i.uuid, label: i.name })).sort(byName)
  };
}
