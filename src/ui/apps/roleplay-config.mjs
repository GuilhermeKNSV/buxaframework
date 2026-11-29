import { newRoleplayImage, RP_FIT, RP_SIZE, RP_TITLE, RP_TITLE_MAX, RP_SRC_MAX, safeImageSrc } from "../../core/items/roleplay.mjs";

/**
 * Configure → Roleplay (board 73 A): the Image card. Fields go through the config's own data-path / data-seg-path
 * edits; this file builds the view, turns the card on and off, and opens the picture picker.
 */
export function buildRoleplayView(draft, { L, errors = {}, journals = [] }) {
  const img = draft.roleplay?.image ?? null;
  const jr = draft.roleplay?.journal ?? "";
  const seg = (path, list, current, key, type) => list.map((value) => ({ path, value: String(value), type, label: L(`BUXA.Rp.${key}.${value}`), selected: current === value }));
  const err = (k) => errors[`roleplay.image.${k}`] ?? "";
  return {
    on: Boolean(img),
    src: img?.src ?? "",
    thumb: img && safeImageSrc(img.src) ? img.src : "",
    srcMax: RP_SRC_MAX,
    titleMax: RP_TITLE_MAX,
    shown: seg("roleplay.image.zoom", [false, true], img?.zoom === true, "Shown", "bool"),
    fit: seg("roleplay.image.fit", RP_FIT, img?.fit, "Fit", "text"),
    size: seg("roleplay.image.size", RP_SIZE, img?.size, "Size", "text"),
    title: seg("roleplay.image.title", RP_TITLE, img?.title, "Title", "text"),
    custom: img?.title === "custom",
    titleText: img?.titleText ?? "",
    card: img?.card === true,
    table: img?.table === true,
    err: { src: err("src"), titleText: err("titleText") },
    // Board 96: the journal this item opens (replaces the picture; an item that already has a picture keeps it).
    journal: { on: Boolean(jr), opts: [{ value: "", label: L("BUXA.Rp.NoJournal"), selected: !jr }, ...journals.map((j) => ({ value: j.uuid, label: `${j.name} · ${j.typeLabel}`, selected: j.uuid === jr }))] },
    legacy: Boolean(img),
    count: (img ? 1 : 0) + (jr ? 1 : 0)
  };
}

/** The on/off switch: on starts a new image card, off removes it. Returns the next draft, or null when not ours. */
export function roleplayEdit(draft, path, raw) {
  if (path !== "roleplay.image.on") return null;
  const roleplay = { ...(draft.roleplay ?? {}), image: raw ? (draft.roleplay?.image ?? newRoleplayImage()) : null };
  return { ...draft, roleplay };
}

export function wireRoleplayConfig(root, { scope, get, set, pickImage }) {
  scope.listen(root, "click", async (event) => {
    if (!event.target.closest?.("[data-rp-browse]")) return;
    const draft = get();
    const path = await pickImage(draft.roleplay?.image?.src || undefined);
    if (typeof path !== "string" || !path) return;
    const now = get();
    if (!now.roleplay?.image) return;
    set({ ...now, roleplay: { ...now.roleplay, image: { ...now.roleplay.image, src: path } } });
  });
}
