/**
 * Setting definitions (pure data). Object-valued settings are versioned (ADR 0001) and
 * normalized on read; `normalize` returns { value, errors } and never throws.
 * Labels are i18n keys. Domain configs (progression, inventory, …) are added by their milestones.
 */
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
  showDiceRanges: {
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    name: "BUXA.Settings.ShowDiceRanges.Name",
    hint: "BUXA.Settings.ShowDiceRanges.Hint"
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
