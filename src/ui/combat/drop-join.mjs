/**
 * "Drop to join" (owner 2026-12-12): while the GM has it on, every token they place on the map (an actor dragged in
 * from the sidebar) joins the combat on that scene; with none yet, an encounter is made first. Actors and actor folders
 * dropped on the combat pane join too. The switch is this GM's own and lasts for the browser session.
 * deps: { env, encounter (services/encounter), word() (the "Combat" name word) }
 */
export const DROP_JOIN_KEY = "bxf-drop-join";

export function createDropJoin({ env, encounter, word }) {
  const store = env.sessionStorage ?? null;
  let on = store?.getItem?.(DROP_JOIN_KEY) === "1";
  const listeners = new Set();
  // One at a time: dropping several tokens at once must make one encounter, not one each.
  let chain = Promise.resolve();
  const queued = (task) => (chain = chain.then(task, task));

  /** The encounter on this scene to join: the one shown, else an active one there. */
  function existing(scene) {
    const shown = env.game.combats?.viewed;
    if (shown && (!shown.scene || shown.scene.id === scene?.id)) return shown;
    return env.game.combats?.contents.find((c) => c.scene?.id === scene?.id) ?? null;
  }
  async function combatFor(scene) {
    return existing(scene) ?? encounter.create(scene, env.game.combats.contents.map((c) => c.name), word());
  }

  function set(value) {
    on = Boolean(value);
    store?.setItem?.(DROP_JOIN_KEY, on ? "1" : "0");
    for (const fn of listeners) fn(on);
  }

  // Tokens the GM places while it is on. Tokens an encounter placed itself are already in it.
  // A token created with its old id was not placed: it came through a teleport door, or an undo put it back.
  env.Hooks.on("createToken", (doc, options, userId) => {
    if (!on || userId !== env.game.user.id || !env.game.user.isGM || !doc.actor) return;
    if (doc.flags?.buxaframework?.spawnedBy || options?.keepId || options?.bxfJoins) return;
    // A summon joins a fight that is on; calling one never starts an encounter.
    const summoned = Boolean(doc.flags?.buxaframework?.summoned);
    queued(async () => {
      try {
        const combat = summoned ? existing(doc.parent) : await combatFor(doc.parent);
        if (combat && !combat.combatants.some((c) => c.tokenId === doc.id)) await encounter.addTokens(combat, [doc]);
      } catch (error) { console.error("Buxa | the dropped token could not join the combat", error); }
    });
  });

  /** Actors from a pane drop (an actor, or every actor of a folder and its subfolders). */
  async function actorsOf(data) {
    if (data?.type === "Actor" && data.uuid) { const a = await env.foundry.utils.fromUuid(data.uuid); return a?.documentName === "Actor" ? [a] : []; }
    if (data?.type === "Folder" && data.uuid) {
      const f = await env.foundry.utils.fromUuid(data.uuid);
      if (f?.type !== "Actor") return [];
      const all = [...(f.contents ?? [])];
      for (const sub of f.getSubfolders?.(true) ?? []) all.push(...(sub.contents ?? []));
      return all;
    }
    return [];
  }

  return {
    get on() { return on; },
    toggle: () => set(!on),
    onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    combatFor: (scene) => queued(() => combatFor(scene)),
    actorsOf
  };
}
