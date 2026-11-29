/**
 * Drag a document onto a picker (owner 2026-11-29): in every Buxa window, a list that picks an item, a skill, a
 * journal, an actor or an effect also takes that document dragged from the sidebar, a sheet or a compendium. If the
 * dropped document is one of the list's choices it is picked (as if chosen by hand); if not, the list flashes and a
 * short notice says it doesn't fit. Lists of other things (resources, styles) ignore drops.
 * deps: { env } → install()
 */
const UUID = /^(?:Compendium\.[^.]+\.[^.]+\.)?(?:Item|Actor|JournalEntry|Scene|Macro|RollTable)\.[A-Za-z0-9]{16}(?:\.|$)/;

/** The option a dropped uuid picks, or null. Options keep full uuids; a compendium copy matches by its id too. */
export function optionFor(values, uuid) {
  if (!uuid) return null;
  if (values.includes(uuid)) return uuid;
  const id = uuid.split(".").pop();
  return values.find((v) => UUID.test(v) && v.split(".").pop() === id) ?? null;
}

/** Whether a list picks documents at all (some of its options are document uuids). */
export const picksDocuments = (values) => values.some((v) => UUID.test(v));

export function createSelectDrops({ env }) {
  const doc = env.document;
  const L = (k) => env.game.i18n.localize(k);
  const target = (e) => { const s = e.target?.closest?.("select"); return s && s.closest(".bxf") && picksDocuments([...s.options].map((o) => o.value)) ? s : null; };
  const flash = (s, cls) => { s.classList.add(cls); setTimeout(() => s.classList.remove(cls), 700); };

  function install() {
    doc.addEventListener("dragover", (e) => {
      const s = target(e);
      if (!s) return;
      e.preventDefault();
      s.classList.add("is-drop-target");
    }, true);
    doc.addEventListener("dragleave", (e) => target(e)?.classList.remove("is-drop-target"), true);
    doc.addEventListener("drop", (e) => {
      const s = target(e);
      if (!s) return;
      e.preventDefault();
      e.stopPropagation();
      s.classList.remove("is-drop-target");
      let data;
      try { data = JSON.parse(e.dataTransfer.getData("text/plain")); } catch { data = null; }
      const pick = optionFor([...s.options].map((o) => o.value), data?.uuid);
      if (!pick) { flash(s, "is-drop-no"); env.ui?.notifications?.warn(L("BUXA.Drop.DoesNotFit")); return; }
      s.value = pick;
      s.dispatchEvent(new Event("change", { bubbles: true }));
      flash(s, "is-drop-ok");
    }, true);
  }

  return { install };
}
