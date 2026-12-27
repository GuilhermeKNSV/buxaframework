import { createMapImport } from "../../services/map-import.mjs";
import { createMapTraps } from "../../services/map-traps.mjs";
import { createMapPictures } from "../../services/map-pictures.mjs";
import { readMapFlag, readMaps } from "../../core/mapping/build.mjs";
import { notices } from "../base/notices.mjs";
import { createMapStartClass } from "./start-window.mjs";
import { createMapClear } from "../../services/map-clear.mjs";
import { createMapClearClass } from "./clear-window.mjs";
import { floatAsk } from "../base/float-ask.mjs";
import { createMapAtlas } from "../../services/map-atlas.mjs";
import { createMapEdit } from "../../services/map-edit.mjs";
import { createMapEditor } from "./editor.mjs";

let clearWindow = null, editor = null, makeAtlas = null;
/** Scenes list, right-click: open the editor, clear the picked scenes. group(doc) → every picked one. */
export const sceneEntries = (env) => (docOf, group) => [{
  label: "BUXA.Mapping.Edit.Menu", icon: "fa-solid fa-compass-drafting", visible: () => env.game.user.isGM && Boolean(editor),
  onClick: (_e, li) => { const d = docOf(li?.[0] ?? li); if (d) editor.open(d); }
}, {
  label: "BUXA.Mapping.Atlas.Menu", icon: "fa-solid fa-layer-group", visible: (li) => { const d = docOf(li?.[0] ?? li); return env.game.user.isGM && Boolean(makeAtlas && d) && group(d).length > 1; },
  onClick: (e, li) => { const d = docOf(li?.[0] ?? li); if (d) makeAtlas(group(d), e); }
}, {
  label: "BUXA.Mapping.Clear.Menu", icon: "fa-solid fa-broom", visible: () => env.game.user.isGM && Boolean(clearWindow),
  onClick: (_e, li) => { const d = docOf(li?.[0] ?? li); if (d) clearWindow(group(d)); }
}];

/**
 * Puts Buxa Mapping together (docs/BUXA_MAPPING_PLAN.md): the import service, its window, the Scenes button and the two
 * levels of a map that cannot be deleted. Called once in init.
 */
export function setupMapping({ env, runtime, applications, BuxaAppMixin, board, zones, trapdoors, loot }) {
  const pictures = createMapPictures({ env }), edit = createMapEdit({ env, gateway: runtime.gateway, loot }), traps = createMapTraps({ env, pictures, edit }), atlas = createMapAtlas({ env, gateway: runtime.gateway, edit });
  trapdoors.mount(traps);
  traps.watch();
  const importer = createMapImport({ env, gateway: runtime.gateway, transaction: runtime.transaction, pictures, refit: traps.refit, prepare: atlas.prepare });
  const MapClear = createMapClearClass(applications, BuxaAppMixin, { env, clearer: createMapClear({ env }) });
  clearWindow = (scenes) => MapClear.open(scenes);
  const MapStart = createMapStartClass(applications, BuxaAppMixin, { env, importer, openClear: clearWindow, openEditor: (scene, then) => editor.open(scene, then) });
  editor = createMapEditor({ env, edit, atlas, start: (o) => MapStart.open(o), traps, board, zones });
  const L = (k) => env.game.i18n.localize(k);
  // Several scenes picked in the Scenes list → one new scene with a copy of each.
  makeAtlas = (scenes, e) => floatAsk({
    env, at: { left: e?.clientX ?? 200, right: e?.clientX ?? 200, top: e?.clientY ?? 200, bottom: e?.clientY ?? 200 }, title: L("BUXA.Mapping.Atlas.Menu"), value: L("BUXA.Mapping.Atlas.Name"), save: L("BUXA.Mapping.Create"), close: L("BUXA.Mapping.Edit.Close"), max: 80,
    done: async (name) => {
      try { editor.open(await atlas.create(name || L("BUXA.Mapping.Atlas.Name"), scenes)); }
      catch (error) { console.error("Buxa | atlas", error); notices.warn(L("BUXA.Mapping.Atlas.Failed")); }
    }
  });

  // At the bottom of the Scenes list, added on every redraw like other modules' footer buttons (directory-class clears them).
  env.Hooks.on("renderSceneDirectory", (_app, element) => {
    const foot = (element?.querySelector ? element : element?.[0])?.querySelector(".directory-footer");
    if (!foot || !env.game.user?.isGM || foot.querySelector("[data-bxf-mapping]")) return;
    const b = env.document.createElement("button");
    b.type = "button";
    b.dataset.bxfMapping = "";
    b.innerHTML = '<i class="fa-solid fa-compass-drafting" inert></i><span></span>';
    b.querySelector("span").textContent = L("BUXA.Mapping.Title");
    b.addEventListener("click", () => MapStart.open());
    foot.append(b);
  });

  env.Hooks.on("preDeleteLevel", (level, options) => {
    const f = readMapFlag(level._source);
    if (options?.buxaMapping || !f || (f.role !== "ground" && f.role !== "ceiling")) return true;
    if (!readMaps(level.parent?._source).some((m) => m.ground === level.id || m.ceiling === level.id)) return true;
    notices.warn(env.game.i18n.format("BUXA.Mapping.LevelStays", { name: level.name }));
    return false;
  });
  return { importer, editor, atlas, open: () => MapStart.open() };
}
