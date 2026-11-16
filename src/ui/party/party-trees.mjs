/**
 * The Party Sheet's Skill trees tab (board 64). deps: { env, party, trees }
 */
export function createPartyTrees({ party }) {
  return { context: () => ({ empty: true, name: party.read().name }) };
}
