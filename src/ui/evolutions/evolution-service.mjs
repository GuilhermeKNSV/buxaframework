/** The running Evolution Quests service (board 70), set once at start: { progress, resourceLabel, pins } | null. */
let current = null;
export const evolutionService = () => current;
export const setEvolutionService = (svc) => { current = svc; };
