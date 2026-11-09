import { lookStyle } from "../../core/items/display-defaults.mjs";

/**
 * Applies the world rarity look (decision D9, items R81) to the page: classes and variables on <body>,
 * so every open sheet, tooltip and tile follows at once without re-rendering.
 */
export function applyLook(doc, look) {
  const { classes, vars } = lookStyle(look);
  for (const [name, on] of Object.entries(classes)) doc.body.classList.toggle(name, on);
  for (const [name, value] of Object.entries(vars)) doc.body.style.setProperty(name, value);
}
