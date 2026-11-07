// Wiring only: hooks → registration → services. No logic here (ADR 0004).
import { MODULE_ID } from "./data/module.mjs";
import { registerSheets } from "./services/registration.mjs";
import { createRuntime } from "./services/runtime.mjs";
import { runSelfTest } from "./services/self-test.mjs";
import { createSecrecySpike } from "./services/secrecy-spike.mjs";
import { createDevTools } from "./services/dev-samples.mjs";
import { createBuxaAppMixin } from "./ui/base/buxa-app.mjs";
import { createTabMemory } from "./ui/base/tab-state.mjs";
import { createSheetClasses } from "./ui/sheets/sheet-classes.mjs";
import { createKitPreviewClass } from "./ui/apps/kit-preview.mjs";

let runtime;

Hooks.once("init", () => {
  runtime = createRuntime(globalThis);
  runtime.init();
  const BuxaAppMixin = createBuxaAppMixin({ lifecycle: runtime.lifecycle, events: runtime.events, tabMemory: createTabMemory() });
  const sheets = createSheetClasses(foundry.applications, BuxaAppMixin, globalThis);
  const KitPreview = createKitPreviewClass(foundry.applications, BuxaAppMixin);
  registerSheets({
    DocumentSheetConfig: foundry.applications.apps.DocumentSheetConfig,
    Actor: CONFIG.Actor.documentClass,
    Item: CONFIG.Item.documentClass,
    sheets,
    scope: MODULE_ID,
    label: (key) => game.i18n.localize(key)
  });
  game.modules.get(MODULE_ID).api = {
    selfTest: () => runSelfTest(globalThis, runtime),
    secrecySpike: createSecrecySpike(globalThis),
    openKit: () => new KitPreview().render({ force: true }),
    dev: createDevTools(globalThis),
    get runtime() { return runtime; }
  };
});

Hooks.once("ready", () => runtime.start());
