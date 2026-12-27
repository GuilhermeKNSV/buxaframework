import { lookStyle } from "../../core/items/display-defaults.mjs";
import { installMaterials } from "../rarity/material-element.mjs";
import { installPlates } from "../rarity/plate-element.mjs";
import { installInks } from "../rarity/rarity-inks.mjs";

/**
 * Applies the world rarity look (decision D9, items R81) to the page: classes and variables on <body>,
 * so every open sheet, tooltip and tile follows at once without re-rendering. The painted materials take the same
 * switches: moving or still, strength, brightness, and everywhere or mostly behind the header.
 */
export function applyLook(doc, look) {
  const { classes, vars } = lookStyle(look);
  for (const [name, on] of Object.entries(classes)) doc.body.classList.toggle(name, on);
  for (const [name, value] of Object.entries(vars)) doc.body.style.setProperty(name, value);
  const first = !installed;
  if (first) installPlates(doc.defaultView);
  installed ??= installMaterials(doc.defaultView);
  installed.setLook({ still: classes["bxf-look-still"], strength: Number(vars["--bxf-look-k"]), brightness: ((look?.bgBrightness ?? 100) - 100) / 100, everywhere: classes["bxf-look-full"] });
  if (first) installInks(doc.defaultView, installed.painter);
}
let installed = null;

/**
 * The look now, and again whenever it is saved. The first save of a setting in a world creates it instead of updating
 * it: that one is passed on as an update, so every window that follows a Buxa setting hears it too.
 */
export function followLook(env, moduleId, read) {
  env.Hooks.on("createSetting", (s, options, by) => { if (s.key?.startsWith(`${moduleId}.`)) env.Hooks.callAll("updateSetting", s, {}, options, by); });
  env.Hooks.on("updateSetting", (s) => { if (s.key === `${moduleId}.itemDisplay`) applyLook(env.document, read()); });
  applyLook(env.document, read());
}
