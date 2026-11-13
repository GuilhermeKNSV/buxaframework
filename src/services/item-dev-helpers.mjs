import { defaultItemRules, ITEM_RULES_VERSION, validateItemRules } from "../core/items/rules.mjs";
import { deepClone } from "../core/deep.mjs";

/**
 * GM helpers kept on the public API for testing (M4): make an item stackable, set its shape. Moved out of main.mjs.
 * deps: { gateway, isGM(), randomId(n) }
 */
export function createItemDevHelpers({ gateway, isGM, randomId }) {
  const rulesOf = (item) => deepClone(item._source.flags?.buxaframework?.item ?? { ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION });
  function write(item, rules, action) {
    const errors = validateItemRules(rules);
    if (errors.length) return errors;
    return gateway.updateFlag(item, "item", () => rules, { context: { action } });
  }
  return {
    makeStackable: async (item, max = 99) => {
      if (!isGM()) return null;
      const rules = rulesOf(item);
      rules.stack = { key: rules.stack?.key ?? `stk${randomId(12)}`, max };
      return write(item, rules, "dev-stack");
    },
    setShape: async (item, cells) => {
      if (!isGM()) return null;
      const rules = rulesOf(item);
      rules.shape = cells;
      return write(item, rules, "dev-shape");
    }
  };
}
