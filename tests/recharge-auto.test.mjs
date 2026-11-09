import { describe, it, expect } from "vitest";
import { createRechargeAuto } from "../src/integrations/recharge-auto.mjs";
import { defaultItemRules, ITEM_RULES_VERSION } from "../src/core/items/rules.mjs";

const rules = (recharge) => ({ ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION, uses: { max: 3, onExhaust: "disable", recharge } });
const itemWith = (name, r, used) => ({ name, _source: { flags: { buxaframework: { item: r, usage: { schemaVersion: 1, used } } } } });
function world({ isGM = true } = {}) {
  const writes = [];
  const gateway = { updateFlag: async (item, key, produce) => { writes.push([item.name, produce()]); return { ok: true }; } };
  const env = { game: { user: { isActiveGM: isGM } }, Hooks: { on() {} } };
  return { writes, auto: createRechargeAuto({ env, gateway, logger: { debug() {} } }) };
}

describe("recharges that happen by themselves (items R72)", () => {
  it("a long rest recharges short- and long-rest items of the resting actor", async () => {
    const { writes, auto } = world();
    const actor = { isOwner: true, items: { contents: [itemWith("Short", rules({ rest: "short" }), 2), itemWith("Long", rules({ rest: "long", restRestore: 1 }), 2), itemWith("None", rules({}), 2)] } };
    await auto.onRest(actor, { type: "long" });
    expect(writes.map(([n, u]) => [n, u.used])).toEqual([["Short", 0], ["Long", 1]]);
  });
  it("own-turn items count only on their owner's turn; every-turn items on any turn; only the active GM writes", async () => {
    const own = itemWith("Own", rules({ turns: { every: 1, rule: "own" } }), 1);
    const any = itemWith("Any", rules({ turns: { every: 1, rule: "any" } }), 1);
    const a = { uuid: "A", items: { contents: [own] } };
    const b = { uuid: "B", items: { contents: [any] } };
    const combat = { started: true, combatants: { contents: [{ actor: a }, { actor: b }], get: () => ({ actor: b }) } };
    const { writes, auto } = world();
    await auto.onTurn(combat, null, { combatantId: "b" });
    expect(writes.map(([n]) => n)).toEqual(["Any"]);
    const player = world({ isGM: false });
    await player.auto.onTurn(combat, null, { combatantId: "b" });
    expect(player.writes).toEqual([]);
  });
});
