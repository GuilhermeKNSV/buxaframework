/**
 * Setting definitions (pure data). Object-valued settings are versioned (ADR 0001) and
 * normalized on read; `normalize` returns { value, errors } and never throws.
 * Labels are i18n keys. Domain configs (progression, inventory, …) are added by their milestones.
 */
import { LOOT_RULES_VERSION, defaultLootRules, normalizeLootRules } from "../core/loot/records.mjs";
import { INVENTORY_CONFIG_VERSION, defaultInventoryConfig, normalizeInventoryConfig } from "../core/inventory/board.mjs";
import { PROGRESSION_CONFIG_VERSION, defaultProgressionConfig, normalizeProgressionConfig } from "../core/progression/config.mjs";

export const JOURNAL_LIMIT = 50;

export const SETTING_DEFINITIONS = {
  debug: {
    scope: "client",
    config: true,
    type: Boolean,
    default: false,
    name: "BUXA.Settings.Debug.Name",
    hint: "BUXA.Settings.Debug.Hint"
  },
  frameItemImages: {
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    name: "BUXA.Settings.FrameItemImages.Name",
    hint: "BUXA.Settings.FrameItemImages.Hint"
  },
  dragGhost: {
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    name: "BUXA.Settings.DragGhost.Name",
    hint: "BUXA.Settings.DragGhost.Hint"
  },
  noticeSeconds: {
    scope: "client",
    config: true,
    type: Number,
    range: { min: 1, max: 10, step: 1 },
    default: 3,
    name: "BUXA.Settings.NoticeSeconds.Name",
    hint: "BUXA.Settings.NoticeSeconds.Hint"
  },
  showDiceRanges: {
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    name: "BUXA.Settings.ShowDiceRanges.Name",
    hint: "BUXA.Settings.ShowDiceRanges.Hint"
  },
  progression: {
    scope: "world",
    config: false,
    type: Object,
    versions: [PROGRESSION_CONFIG_VERSION],
    default: defaultProgressionConfig,
    normalize: normalizeProgressionConfig
  },
  inventory: {
    scope: "world",
    config: false,
    type: Object,
    versions: [INVENTORY_CONFIG_VERSION],
    default: defaultInventoryConfig,
    normalize: normalizeInventoryConfig
  },
  lootRules: {
    scope: "world",
    config: false,
    type: Object,
    versions: [LOOT_RULES_VERSION],
    default: defaultLootRules,
    normalize: normalizeLootRules
  },
  sheetUi: {
    scope: "client",
    config: false,
    type: Object,
    versions: [1],
    default: () => ({ schemaVersion: 1, entries: {} }),
    normalize(value) {
      const ok = value.entries && typeof value.entries === "object" && !Array.isArray(value.entries);
      return { value: { schemaVersion: 1, entries: ok ? value.entries : {} }, errors: [] };
    }
  },
  journal: {
    scope: "world",
    config: false,
    type: Object,
    versions: [1],
    default: () => ({ schemaVersion: 1, entries: [] }),
    normalize(value) {
      const errors = [];
      const entries = Array.isArray(value.entries) ? value.entries : (errors.push("entries is not a list"), []);
      return { value: { schemaVersion: 1, entries: entries.slice(-JOURNAL_LIMIT) }, errors };
    }
  }
};
