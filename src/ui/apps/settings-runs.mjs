/**
 * Buttons on Buxa settings pages that run a job instead of changing a setting (owner 2026-12-13: "a button on the
 * token tab to fix past tokens"). A feature registers its job by key; the page row { kind: "action", key } runs it.
 */
const runs = new Map();

/** fn() → Promise<{ text }> (what to tell the GM when it is done). */
export const registerSettingsRun = (key, fn) => { runs.set(key, fn); };
export const settingsRun = (key) => runs.get(key) ?? null;
