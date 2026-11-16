import { MODULE_ID } from "../data/module.mjs";
import { PARTY_VERSION, defaultParty, readParty, partyInventoryConfig } from "../core/party/party.mjs";

/**
 * The world's one shared party (board 64, owner 2026-11-16). It lives on a hidden dnd5e "group" actor marked with the
 * flag `party`; every player owns it, so the party storage and equipment work like any inventory (moves, stacks, the
 * "how many?" prompt), while the Party Sheet's GM controls change its settings.
 * deps: { gateway, docs: { find() → actor | null, create(data) → actor }, isGM(), getConfig() (world inventory settings) }
 */
export function createParty({ gateway, docs, isGM = () => false, getConfig = () => ({}) }) {
  const isParty = (actor) => actor?._source?.flags?.[MODULE_ID]?.party !== undefined && actor?._source?.flags?.[MODULE_ID]?.party !== null;
  const actor = () => docs.find();
  const read = (a = actor()) => readParty(a?._source?.flags?.[MODULE_ID]?.party) ?? defaultParty();

  /** The GM makes the party actor the first time (one per world). */
  let making = null;
  async function ensure() {
    const found = actor();
    if (found || !isGM()) return found ?? null;
    making ??= docs.create({
      name: defaultParty().name, type: "group", img: "icons/svg/combat.svg",
      ownership: { default: 3 },
      flags: { [MODULE_ID]: { party: defaultParty() } }
    }).finally(() => { making = null; });
    return making;
  }

  /** Change the party's settings (GM). produce(party) → party */
  async function edit(produce, action = "party-edit") {
    const a = actor();
    if (!a || !isGM()) return { ok: false, reason: "not-allowed" };
    return gateway.updateFlag(a, "party", (cur) => ({ ...produce(readParty(cur) ?? defaultParty()), schemaVersion: PARTY_VERSION }), { context: { action } });
  }

  /** The inventory settings an actor uses: the party's own size for the party actor, the world's for everyone else. */
  const inventoryConfig = (a, cfg) => (isParty(a) ? partyInventoryConfig(cfg ?? getConfig(), read(a)) : cfg);

  return { actor, read, ensure, edit, isParty, inventoryConfig };
}
