// Wiring only: hooks → registration → services. No logic here (ADR 0004).
import { MODULE_ID } from "./data/module.mjs";
import { registerSheets } from "./services/registration.mjs";
import { createRuntime } from "./services/runtime.mjs";
import { runSelfTest } from "./services/self-test.mjs";
import { createSecrecySpike } from "./services/secrecy-spike.mjs";
import { createSheetClasses } from "./ui/sheets/sheet-classes.mjs";

let runtime;

Hooks.once("init", () => {
  runtime = createRuntime(globalThis);
  runtime.init();
  const sheets = createSheetClasses(foundry.applications);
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
    get runtime() { return runtime; }
  };
});

Hooks.once("ready", () => runtime.start());
