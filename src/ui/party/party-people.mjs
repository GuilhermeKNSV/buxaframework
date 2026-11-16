/**
 * The Party Sheet's People tab (board 64). deps: { env, party, authority, itemUse }
 */
export function createPartyPeople({ env, party }) {
  return { context: () => ({ name: party.read().name, empty: true, L: env }) };
}
