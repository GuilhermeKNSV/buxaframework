import { MODULE_ID } from "../data/module.mjs";
import { planStackRepair } from "../core/items/stack-repair.mjs";
import { notices } from "./base/notices.mjs";

/**
 * Owner 2026-12-05: once the world is ready, the active GM gives every world item its own stack key again (see
 * core/items/stack-repair.mjs) so different items stop merging into one stack. Runs on every start; when nothing
 * shares a key it writes nothing. deps: { env, gateway }
 */
export function installStackRepair({ env, gateway }) {
  env.Hooks.once("ready", async () => {
    const g = env.game;
    if (!g.user?.isGM || (g.users?.activeGM && !g.users.activeGM.isSelf)) return;
    const keyOf = (i) => i._source?.flags?.[MODULE_ID]?.item?.stack?.key ?? null;
    const world = (g.items?.contents ?? []).filter(keyOf).map((i) => ({ uuid: i.uuid, key: keyOf(i), created: i._stats?.createdTime ?? 0 }));
    const owned = (g.actors?.contents ?? []).flatMap((a) => [...(a.items ?? [])]).filter(keyOf);
    const plan = planStackRepair(world, owned.map((i) => ({ uuid: i.uuid, key: keyOf(i), origin: i._source?.flags?.[MODULE_ID]?.origin ?? null })), () => `stk${env.foundry.utils.randomID(12)}`);
    const all = [...plan.world, ...plan.copies];
    if (!all.length) return;
    const byUuid = new Map([...(g.items?.contents ?? []), ...owned].map((i) => [i.uuid, i]));
    let done = 0;
    for (const { uuid, key } of all) {
      const item = byUuid.get(uuid);
      if (!item) continue;
      const res = await gateway.updateFlag(item, "item", (cur) => (cur?.stack ? { ...cur, stack: { ...cur.stack, key } } : cur), { context: { action: "stack-key-repair" } });
      if (res?.ok !== false) done += 1;
    }
    if (plan.world.length) notices.info(g.i18n.format("BUXA.Stack.Repaired", { n: plan.world.length }));
    console.info(`${MODULE_ID} | stack keys repaired: ${plan.world.length} world items, ${plan.copies.length} copies (${done} written)`);
  });
}
