import { MODULE_ID } from "../../data/module.mjs";
import { readEconomy, activeCurrencies, currencyOf, readWallet, walletFlag } from "../../core/economy/economy.mjs";
import { questEdit, rewardKindFor, rewardsToGive } from "../../core/journal/quest.mjs";
import { floatMenu } from "../base/float.mjs";
import { openPicker } from "../base/doc-picker.mjs";
import { linkOf } from "../base/links.mjs";
import { notices } from "../base/notices.mjs";

/**
 * What a quest gives (boards 99 to 101): how each reward reads, adding one, and handing them all out.
 * deps: { env, act (journal-actions), menus (journal-menus) }
 */
export function createQuestRewards({ env, act, menus }) {
  const { L, F } = act;
  const economy = () => readEconomy(env.game.settings.get(MODULE_ID, "economy"));
  const docOf = (uuid) => { try { return uuid ? env.foundry.utils.fromUuidSync(uuid) ?? null : null; } catch { return null; } };
  const trees = () => (linkOf("trees")?.list() ?? []).map((t) => ({ id: t.id, name: t.tree.name, img: t.tree.img ?? "" }));

  /** How a reward reads. → { name, img, icon, rarity, uuid } */
  function read(r) {
    if (r.kind === "unknown") return { name: "???", icon: "fa-solid fa-question" };
    if (r.kind === "points" || r.kind === "tree") {
      const t = trees().find((x) => x.id === r.treeId);
      return { name: r.kind === "points" ? F("BUXA.Jr.Q.PointsOf", { n: r.amount, tree: t?.name ?? "?" }) : t?.name ?? "?", img: t?.img, icon: "fa-solid fa-diagram-project" };
    }
    if (r.kind === "coins") {
      // Older quests named a coin item instead of a currency.
      const c = currencyOf(economy(), r.coin) ?? docOf(r.coin);
      return { name: `${r.amount} ${c?.name ?? "?"}`, img: c?.img, icon: "fa-solid fa-coins" };
    }
    const d = docOf(r.uuid);
    return { name: d?.name ?? L("BUXA.Jr.Bd.Missing"), img: d?.img, icon: r.kind === "journal" ? "fa-solid fa-feather" : "fa-solid fa-gift", rarity: d?.flags?.[MODULE_ID]?.item?.rarity ?? "", uuid: d?.uuid };
  }

  /** The reward a document makes, or null when a quest cannot give it (a plain item, an actor). */
  function kindOf(doc) {
    const buxa = doc?.flags?.[MODULE_ID]?.item;
    return doc && (doc.documentName !== "Item" || buxa) ? rewardKindFor(doc.documentName, buxa?.kind) : null;
  }
  const adding = (q, rewardKind, more = {}) => {
    const id = env.foundry.utils.randomID();
    return questEdit(questEdit(q, { kind: "add", list: "rewards", id, rewardKind, uuid: more.uuid }), { kind: "set", list: "rewards", id, patch: more });
  };

  /** "+": what it gives, then which one. change(fn: quest → quest) saves on top of the quest as it is by then. */
  function addMenu(at, change) {
    const amount = (from, title, more, kind) => menus.ask({ at: from, title, value: "1", max: 10, done: (text) => { const n = Math.floor(Number(text)); if (n > 0) change((q) => adding(q, kind, { ...more, amount: n })); else notices.warn(L("BUXA.Jr.Q.BadAmount")); } });
    floatMenu({
      env, at, title: L("BUXA.Jr.Q.AddReward"),
      items: [
        { act: "things", label: L("BUXA.Jr.Q.Things") }, { act: "coins", label: L("BUXA.Jr.Q.RewardKind.coins") }, { act: "journal", label: L("BUXA.Jr.Q.RewardKind.journal") },
        trees().length && { act: "points", label: L("BUXA.Jr.Q.RewardKind.points") }, trees().length && { act: "tree", label: L("BUXA.Jr.Q.RewardKind.tree") },
        "-", { act: "unknown", label: L("BUXA.Jr.Q.RewardKind.unknown") }
      ],
      async pick(what) {
        if (what === "unknown") change((q) => adding(q, "unknown"));
        if (what === "things") {
          const picked = await openPicker({ tab: "items", multi: true }, env);
          const docs = (await Promise.all((picked ?? []).map((p) => env.foundry.utils.fromUuid(p.uuid)))).filter(kindOf);
          if (docs.length) change((q) => docs.reduce((next, d) => adding(next, kindOf(d), { uuid: d.uuid }), q));
        }
        if (what === "coins") {
          const list = activeCurrencies(economy());
          menus.pickFrom({ at, title: L("BUXA.Jr.Q.RewardKind.coins"), items: list.map((c) => ({ id: c.id, name: c.name, img: c.img })), pick: (coin) => amount(at, list.find((c) => c.id === coin).name, { coin }, "coins") });
        }
        if (what === "journal") menus.pickFrom({ at, title: L("BUXA.Jr.Q.RewardKind.journal"), items: act.entries().map((e) => ({ id: e.uuid, name: e.name, img: act.contents(e).thumb })).sort((a, b) => a.name.localeCompare(b.name)), pick: (uuid) => change((q) => adding(q, "journal", { uuid })) });
        if (what === "tree" || what === "points") menus.pickFrom({ at, title: L(`BUXA.Jr.Q.RewardKind.${what}`), items: trees(), pick: (treeId) => (what === "tree" ? change((q) => adding(q, "tree", { treeId })) : amount(at, trees().find((t) => t.id === treeId).name, { treeId }, "points")) });
      }
    });
  }
  /** Something dropped on the quest. */
  async function drop(data, change) {
    const doc = data?.uuid ? await env.foundry.utils.fromUuid(data.uuid) : null;
    const kind = kindOf(doc);
    if (!kind) { notices.warn(L("BUXA.Drop.DoesNotFit")); return; }
    change((q) => adding(q, kind, { uuid: doc.uuid }));
  }

  /** GM: the known rewards go to each player who accepted (their character), coins as one stack of that coin. */
  async function give(entry, q) {
    const users = q.acceptBy === "party" ? env.game.users.filter((u) => !u.isGM && u.character) : q.accepted.map((id) => env.game.users.get(id)).filter((u) => u?.character);
    if (!users.length) { notices.warn(L("BUXA.Jr.Q.NoOneToGive")); return false; }
    const econ = economy();
    for (const u of users) {
      const data = [];
      const add = {};
      const links = linkOf("trees");
      for (const r of rewardsToGive(q)) {
        // Board 101: what skill trees give, through the same services.
        if (r.kind === "effect") { await links?.effect(u.character, r.uuid); continue; }
        if (r.kind === "journal") { await links?.journal(u.character, r.uuid); continue; }
        if (r.kind === "points") { await links?.points(r.treeId, u.character, r.amount); continue; }
        if (r.kind === "tree") { await links?.unlock(r.treeId, u.character); continue; }
        if (r.kind === "dna") { await linkOf("dna")?.grant(u.character, { dna: r.uuid, mode: "give", activate: "empty" }, `quest:${entry.id}`); continue; }
        // A currency: added to the balance (or as its coin item when the world uses coin items only).
        const cur = r.kind === "coins" ? currencyOf(econ, r.uuid) : null;
        if (cur && (econ.mode !== "items" || !cur.item)) { add[cur.id] = (add[cur.id] ?? 0) + r.amount; continue; }
        const src = await env.foundry.utils.fromUuid(cur?.item || r.uuid);
        if (!src) continue;
        const d = src.toObject();
        delete d._id;
        if (r.kind === "coins") d.system = { ...(d.system ?? {}), quantity: r.amount };
        if (r.kind === "skill") d.flags = { ...(d.flags ?? {}), [MODULE_ID]: { ...(d.flags?.[MODULE_ID] ?? {}), skill: { schemaVersion: 1, source: r.uuid } } };
        data.push(d);
      }
      if (data.length) await u.character.createEmbeddedDocuments("Item", data, { buxa: { via: "quest" } });
      if (Object.keys(add).length) {
        const now = readWallet(u.character._source?.flags?.[MODULE_ID]?.wallet);
        for (const [id, n] of Object.entries(add)) now[id] = (now[id] ?? 0) + n;
        await u.character.update({ [`flags.${MODULE_ID}.wallet`]: walletFlag(now) });
      }
    }
    notices.info(F("BUXA.Jr.Q.Given", { name: entry.name, n: users.length }));
    return true;
  }

  return { read, addMenu, drop, give };
}
