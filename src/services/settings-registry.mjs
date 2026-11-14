import { deepEqual, deepFreeze, deepClone } from "../core/deep.mjs";
import { readVersioned } from "../core/versioned.mjs";

/**
 * One registry for every Buxa setting.
 * - get(): versioned objects are normalized in memory; legacy/unknown data reads as the default
 *   (ADR 0001); corrupt current-version data puts the module in SAFE MODE (defaults in memory,
 *   nothing written) and logs it. Reads never write.
 * - set(): skips no-op writes; stamps schemaVersion.
 */
export function createSettingsRegistry({ settings, moduleId, definitions, localize = (k) => k, logger, onChange = null }) {
  const problems = new Map();

  function register() {
    for (const [key, def] of Object.entries(definitions)) {
      const fallback = typeof def.default === "function" ? def.default() : def.default;
      settings.register(moduleId, key, {
        name: def.name ? localize(def.name) : undefined,
        hint: def.hint ? localize(def.hint) : undefined,
        scope: def.scope,
        config: def.config ?? false,
        type: def.type,
        default: fallback,
        requiresReload: def.requiresReload ?? false,
        // A fixed list of answers shows as a dropdown in Foundry's settings.
        ...(def.choices ? { choices: Object.fromEntries(Object.entries(def.choices).map(([k, label]) => [k, localize(label)])) } : {}),
        onChange: (value) => onChange?.(key, value)
      });
    }
  }

  function defaultOf(def) {
    return typeof def.default === "function" ? def.default() : def.default;
  }

  function get(key) {
    const def = definitions[key];
    if (!def) throw new Error(`unknown Buxa setting "${key}"`);
    const raw = settings.get(moduleId, key);
    if (!def.versions) return raw;
    const read = readVersioned(raw, def.versions);
    if (!read.ok) {
      if (read.reason !== "missing") logger?.debug(`setting "${key}" ignored (${read.reason}); using default`);
      return deepFreeze(defaultOf(def));
    }
    const { value, errors = [] } = def.normalize(deepClone(read.value)) ?? {};
    if (errors.length || value === undefined) {
      problems.set(key, errors);
      logger?.error(`setting "${key}" is damaged; safe mode uses defaults`, errors);
      return deepFreeze(defaultOf(def));
    }
    problems.delete(key);
    return deepFreeze(value);
  }

  async function set(key, value) {
    const def = definitions[key];
    if (!def) throw new Error(`unknown Buxa setting "${key}"`);
    const next = def.versions ? { ...value, schemaVersion: def.versions.at(-1) } : value;
    if (deepEqual(settings.get(moduleId, key), next)) return { ok: true, changed: false };
    try {
      await settings.set(moduleId, key, next);
      return { ok: true, changed: true };
    } catch (error) {
      logger?.userError(`Could not save the setting "${key}".`, error);
      return { ok: false, error };
    }
  }

  return {
    register,
    get,
    set,
    get safeMode() { return problems.size > 0; },
    problems: () => Object.fromEntries(problems)
  };
}
