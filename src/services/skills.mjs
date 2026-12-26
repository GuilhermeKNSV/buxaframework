import { MODULE_ID } from "../data/module.mjs";
import { SKILL_VERSION, isSkillKind, readSkillFlag, readyMade, readLoadout, loadoutView, moveSkill, trimLoadout, toggleBranch, slotBonus, capacity, learnBlock } from "../core/skills/skills.mjs";

/**
 * Skills (board 57 A, owner 2026-11-14): a character's skills, its loadout (equipped / passive / not equipped) and
 * learning a skill from an item. Skills are items of kind Skill ("magic"), Passive or Branch; they are not in the
 * inventory grid. A branch's moves are skill items too, marked with the branch they belong to.
 * deps: { gateway, rulesOf(item) → rules | null, limits() → { skill: n|null, passive: n|null },
 *         resolve(uuid) → Promise<Item | null>, docs: { create(actor, data[]) → Item[], remove(actor, ids) } }
 */
export function createSkills({ gateway, rulesOf, limits = () => ({ skill: null, passive: null }), resolve, docs }) {
  const flagOf = (item) => item?._source?.flags?.[MODULE_ID]?.skill;
  const kindOf = (item) => rulesOf(item)?.kind;

  /** The actor's skills: [{ id, kind, branchOf, source, ready, item }] */
  function skillsOf(actor) {
    return [...(actor?.items ?? [])].filter((i) => isSkillKind(kindOf(i))).map((i) => ({ id: i.id, kind: kindOf(i), ...readSkillFlag(flagOf(i)), ready: readyMade(i._source?.flags?.[MODULE_ID]), item: i }));
  }

  /** saved: the loadout flag to read (the gateway's current value inside a write); defaults to the actor's. */
  function view(actor, saved = actor?._source?.flags?.[MODULE_ID]?.skills) {
    const skills = skillsOf(actor);
    const carried = [...(actor?.items ?? [])].filter((i) => !isSkillKind(kindOf(i)) && (i._source?.system?.quantity ?? 1) > 0).map((i) => ({ rules: rulesOf(i) ?? {} }));
    const bonus = slotBonus(carried);
    const lim = limits();
    return { ...loadoutView(skills, readLoadout(saved), { skill: capacity(lim.skill, bonus.skill), passive: capacity(lim.passive, bonus.passive) }), skills };
  }

  /**
   * Equip (to "equipped" / "passive", at an index) or unequip ("none"). The move is worked out inside the write,
   * from the loadout as saved then: two quick moves never undo each other or overfill the slots.
   */
  async function move(actor, id, to, at = null) {
    if (!actor?.isOwner) return { ok: false, reason: "not-allowed" };
    if (!view(actor).skills.some((x) => x.id === id)) return { ok: false, reason: "missing" };
    let refused = null;
    const w = await gateway.updateFlag(actor, "skills", (cur) => {
      const v = view(actor, cur);
      const s = v.skills.find((x) => x.id === id);
      const r = s ? moveSkill(v, s, to, at) : { ok: false, reason: "missing" };
      if (!r.ok) { refused = r; return cur; }
      return r.loadout;
    }, { context: { action: "skill-equip" } });
    return refused ?? w;
  }

  /** Unequips what no longer fits the slots. → { ok, dropped: [id] } */
  async function trim(actor) {
    if (!actor?.isOwner || !trimLoadout(view(actor)).dropped.length) return { ok: true, dropped: [] };
    let dropped = [];
    const w = await gateway.updateFlag(actor, "skills", (cur) => { const t = trimLoadout(view(actor, cur)); dropped = t.dropped; return t.loadout; }, { context: { action: "skill-trim" } });
    return { ...w, dropped };
  }

  async function toggle(actor, branchId) {
    if (!actor?.isOwner) return { ok: false, reason: "not-allowed" };
    return gateway.updateFlag(actor, "skills", (cur) => toggleBranch(view(actor, cur), branchId), { context: { action: "skill-branch" } });
  }

  /** What an item would teach: { uuid, consume, skill: Item, moves: [Item] } | null */
  async function lesson(item) {
    const learn = rulesOf(item)?.learn;
    if (!learn?.uuid) return null;
    const skill = await resolve(learn.uuid);
    if (!skill || !isSkillKind(kindOf(skill))) return { uuid: learn.uuid, consume: learn.consume, skill: null, moves: [] };
    const moves = kindOf(skill) === "branch" ? (await Promise.all((rulesOf(skill)?.moves ?? []).map(resolve))).filter((m) => m && isSkillKind(kindOf(m))) : [];
    return { uuid: learn.uuid, consume: learn.consume, skill, moves };
  }

  const copy = (src, uuid, branchOf = null, extra = null) => {
    const data = src.toObject();
    delete data._id;
    data.flags = { ...(data.flags ?? {}), [MODULE_ID]: { ...(data.flags?.[MODULE_ID] ?? {}), ...(extra ?? {}), skill: { schemaVersion: SKILL_VERSION, source: uuid, ...(branchOf ? { branchOf } : {}) } } };
    return data;
  };

  /** Makes the skill (and a branch's moves) on the actor; nothing half done. */
  async function make(actor, l, { extra = null, branchOf = null } = {}) {
    const why = learnBlock(l.uuid, skillsOf(actor).map((s) => s.source).filter(Boolean));
    if (why) return { ok: false, reason: why };
    const [made] = await docs.create(actor, [copy(l.skill, l.uuid, branchOf, extra)]);
    if (!made) return { ok: false, reason: "failed" };
    const ids = [made.id];
    if (l.moves.length) {
      try {
        const moves = await docs.create(actor, l.moves.map((m) => copy(m, m.uuid, made.id, extra)));
        ids.push(...(moves ?? []).map((m) => m.id));
      } catch {
        await docs.remove(actor, [made.id]).catch(() => {});
        return { ok: false, reason: "failed" };
      }
    }
    return { ok: true, id: made.id, ids };
  }

  /**
   * A skill dropped straight on a sheet (sidebar, compendium): taught as it is, nothing used up.
   * Skill trees (board 59) also teach this way: `extra` flags mark it granted; `intoBranch` (a branch's source uuid)
   * puts it inside the character's branch learned from that source. → { ok, skill, moves, ids }
   */
  function teach(actor, uuid, opts = {}) {
    if (!actor?.isOwner) return Promise.resolve({ ok: false, reason: "not-allowed" });
    return queued(actor.uuid ?? actor.id, () => teachNow(actor, uuid, opts));
  }
  async function teachNow(actor, uuid, { extra = null, intoBranch = null } = {}) {
    const skill = await resolve(uuid);
    if (!skill || !isSkillKind(kindOf(skill))) return { ok: false, reason: "no-skill" };
    const moves = kindOf(skill) === "branch" ? (await Promise.all((rulesOf(skill)?.moves ?? []).map(resolve))).filter((m) => m && isSkillKind(kindOf(m))) : [];
    const src = readSkillFlag(flagOf(skill)).source ?? uuid;
    const branch = intoBranch ? skillsOf(actor).find((s) => s.kind === "branch" && s.source === intoBranch) : null;
    if (intoBranch && !branch) return { ok: false, reason: "no-branch" };
    const made = await make(actor, { uuid: src, skill, moves }, { extra, branchOf: branch?.id ?? null });
    return made.ok ? { ok: true, skill: skill.name, moves: moves.length, ids: made.ids } : made;
  }

  /**
   * Teach the skill an item holds; a branch comes with all its moves (owner default). Nothing half done: if the
   * moves cannot be made, the branch goes again. Then one item is used up when the item says so.
   * → { ok, skill: name, moves: n, consumed } | { ok: false, reason: "no-skill" | "known" | "failed" | "not-allowed" }
   */
  function learn(actor, item) {
    if (!actor?.isOwner) return Promise.resolve({ ok: false, reason: "not-allowed" });
    // One learning at a time per actor: two scrolls of the same skill used at once must not teach it twice.
    return queued(actor.uuid ?? actor.id, () => learnNow(actor, item));
  }
  async function learnNow(actor, item) {
    if (!actor.items?.get?.(item.id) && item.parent === actor) return { ok: false, reason: "no-skill" };
    const l = await lesson(item);
    if (!l?.skill) return { ok: false, reason: "no-skill" };
    // An empty stack has nothing left to use up: it teaches nothing (and is not deleted).
    if (l.consume && !(Number(item._source?.system?.quantity ?? 1) >= 1)) return { ok: false, reason: "failed" };
    const made = await make(actor, l);
    if (!made.ok) return made;
    let consumed = false;
    if (l.consume) {
      // The item must really be used up, or the skill is taken back (else the same scroll teaches everyone).
      const qty = Number(item._source?.system?.quantity ?? 1);
      let used;
      try {
        if (qty > 1) { const r = await gateway.update(item, { "system.quantity": qty - 1 }, { context: { action: "skill-learn" } }); used = r?.ok !== false && !r?.cancelled; }
        else { await docs.remove(actor, [item.id]); used = true; }
      } catch { used = false; }
      if (!used) {
        await docs.remove(actor, made.ids).catch(() => {});
        return { ok: false, reason: "failed" };
      }
      consumed = true;
    }
    return { ok: true, skill: l.skill.name, moves: l.moves.length, consumed };
  }

  const queues = new Map();
  function queued(key, task) {
    const run = (queues.get(key) ?? Promise.resolve()).then(task, task);
    const tail = run.catch(() => {});
    queues.set(key, tail);
    tail.then(() => { if (queues.get(key) === tail) queues.delete(key); });
    return run;
  }

  return { skillsOf, view, move, trim, toggle, lesson, learn, teach, kindOf };
}
