import { createMapIndexClass } from "./map-index.mjs";
import { setupQuietLoading } from "./quiet-loading.mjs";
import { createToolButtonsClass } from "./tool-buttons.mjs";

/** Buxa's maps index and tool buttons take the place of Foundry's, unless the GM keeps those; maps load quietly. Once, in init. */
export function setupTopLeft({ env, runtime }) {
  setupQuietLoading({ env });
  const ui = env.CONFIG.ui, on = (key) => runtime.registry.get(key) !== false;
  if (on("mapIndex")) ui.nav = createMapIndexClass(ui.nav, { env });
  if (on("toolButtons")) ui.controls = createToolButtonsClass(ui.controls, { env });
}
