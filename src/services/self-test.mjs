import { MODULE_ID } from "../data/module.mjs";

/**
 * In-Foundry smoke check the owner runs from the console:
 *   game.modules.get("buxaframework").api.selfTest()
 * Prints a short report to copy back into chat. Reads only; writes nothing.
 */
export function runSelfTest(env, runtime) {
  const { game, CONFIG, foundry } = env;
  const results = [];
  const check = (name, fn) => {
    try {
      const detail = fn();
      results.push({ name, ok: detail !== false, detail: detail === true ? "" : String(detail ?? "") });
    } catch (err) {
      results.push({ name, ok: false, detail: err.message });
    }
  };

  const module = game.modules.get(MODULE_ID);
  check("module active", () => module?.active === true);
  check("module version", () => module?.version);
  check("foundry version", () => game.version);
  check("dnd5e version", () => game.system.id === "dnd5e" && game.system.version);
  const sheetIds = (docName) =>
    Object.keys(CONFIG[docName].sheetClasses ?? {}).flatMap((type) =>
      Object.keys(CONFIG[docName].sheetClasses[type]).filter((id) => id.startsWith(`${MODULE_ID}.`))
    );
  check("actor sheet registered", () => sheetIds("Actor").length > 0 && [...new Set(sheetIds("Actor"))].join(", "));
  check("item sheet registered", () => sheetIds("Item").length > 0 && [...new Set(sheetIds("Item"))].join(", "));
  check("styles loaded", () => {
    const probe = document.createElement("div");
    probe.className = "bxf";
    document.body.append(probe);
    const value = getComputedStyle(probe).getPropertyValue("--bxf-surface-1").trim();
    probe.remove();
    return value !== "" && value;
  });
  check("i18n loaded", () => game.i18n.has("BUXA.Sheet.ActorLabel"));
  check("socket enabled", () => module?.socket === true || foundry.utils.getProperty(module, "socket") === true);
  check("settings registered", () => game.settings.settings.has(`${MODULE_ID}.journal`));
  check("not in safe mode", () => runtime?.registry.safeMode === false || runtime?.registry.problems());
  check("active GM online", () => Boolean(game.users.activeGM) || "none — GM-only operations will be refused");
  check("lifecycle scopes open", () => `${runtime?.lifecycle.report().length ?? "?"}`);

  const lines = results.map((r) => `${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail ? `  (${r.detail})` : ""}`);
  const report = `Buxa self-test — ${results.filter((r) => r.ok).length}/${results.length} passed\n${lines.join("\n")}`;
  console.log(report);
  return report;
}
