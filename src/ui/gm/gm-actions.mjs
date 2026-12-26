import { notices } from "../base/notices.mjs";
import { readEconomy, activeCurrencies, readWallet, walletFlag } from "../../core/economy/economy.mjs";

/** A number field's value; a blank field is NaN (Number("") is 0, which would be saved as a real value). */
const num = (v) => (String(v ?? "").trim() === "" ? Number.NaN : Number(v));

/**
 * What the GM drawer's Party and World pages do. act(key, input): everything for characters acts on `input.actors`, or on
 * the selected tokens' characters (each character once), and says what happened.
 * deps: { env, progression, effectRuntime (apply, list, remove), registry, open: { settings, effects, layout } }
 */
export function createGmActions({ env, vision = null, progression, effectRuntime, registry, open }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);

  /** The selected tokens' characters, each once. */
  function selection() {
    const seen = new Map();
    for (const t of env.canvas?.tokens?.controlled ?? []) if (t.actor && !seen.has(t.actor.uuid)) seen.set(t.actor.uuid, t.actor);
    return [...seen.values()];
  }

  const signed = (v) => (v > 0 ? `+${v}` : `−${-v}`);
  const report = (key, data) => { notices.info(F(`BUXA.Gm.Did.${key}`, data)); return true; };
  /** Runs one action per character; one that fails (or cannot be read) does not stop the others. → characters done */
  async function each(actors, task) {
    let ok = 0;
    for (const a of actors) {
      try { const r = await task(a); if (r?.ok !== false) ok += 1; } catch (error) { console.error(`Buxa | GM action failed for ${a.name}`, error); }
    }
    if (ok < actors.length) notices.warn(F("BUXA.Gm.SomeFailed", { n: actors.length - ok }));
    return ok;
  }
  const refuse = (why) => { notices.warn(L(`BUXA.Gm.Why.${why}`)); return false; };

  async function act(key, input) {
    if (key === "settings") return open.settings();
    if (key === "effects") return open.effects();
    if (key === "layout") return open.layout();
    if (key === "looting") {
      const r = registry.get("lootRules");
      await registry.set("lootRules", { ...r, looting: !r.looting });
      return report("looting", { state: L(!r.looting ? "BUXA.Gm.On" : "BUXA.Gm.Off").toLowerCase() });
    }
    if (key === "distance") {
      const d = num(input.d);
      if (!Number.isFinite(d) || d < 0 || d > 10000) return refuse("bad-amount");
      await registry.set("lootRules", { ...registry.get("lootRules"), lootDistance: d });
      return report("distance", { d });
    }
    if (key === "vision") {
      const r = await vision?.setAll(input.kind, input.range, input.angle);
      if (!r) return refuse("bad-amount");
      return report("vision", { who: L(`BUXA.Vision.Kind.${input.kind}`), actors: r.actors, tokens: r.tokens });
    }
    const actors = input?.actors ?? selection();
    if (!actors.length) return refuse("no-selection");
    const n = actors.length;
    const who = (done) => (done === 1 && n === 1 ? actors[0].name : F("BUXA.Gmd.Party.Picked", { n: done }));
    if (key === "award") {
      const amount = num(input.amount);
      if (!Number.isInteger(amount) || amount === 0) return refuse("bad-amount");
      const done = await each(actors, (a) => progression.award(a, { pool: input.pool, amount, note: input.note ?? "" }));
      return done ? report("award", { who: who(done), amount: signed(amount) }) : false;
    }
    if (key === "money") {
      const amount = num(input.amount);
      if (!Number.isInteger(amount) || amount === 0 || !input.cur) return refuse("bad-amount");
      const done = await each(actors, (a) => { const w = readWallet(a._source?.flags?.buxaframework?.wallet); return a.update({ "flags.buxaframework.wallet": walletFlag({ ...w, [input.cur]: Math.max(0, (w[input.cur] ?? 0) + amount) }) }); });
      const name = readEconomy(registry.get("economy")).currencies.find((c) => c.id === input.cur)?.name ?? input.cur;
      return done ? report("money", { who: who(done), amount: signed(amount), name }) : false;
    }
    if (key === "attr") {
      const amount = num(input.amount);
      if (!Number.isInteger(amount) || (input.mode === "give" && amount === 0)) return refuse("bad-amount");
      const done = await each(actors, (a) => progression.gmAttribute(a, { attrId: input.attr, mode: input.mode, amount }));
      const label = registry.get("progression")?.attributes?.find((x) => x.id === input.attr)?.label ?? input.attr;
      return done ? report(input.mode === "set" ? "attrSet" : "attrGive", { who: who(done), amount: input.mode === "set" ? amount : signed(amount), attr: label }) : false;
    }
    if (key === "powerUp" || key === "powerDown" || key === "powerSet") {
      const amount = num(input?.amount);
      if (key === "powerSet" && !(Number.isInteger(amount) && amount >= 0)) return refuse("bad-amount");
      const done = await each(actors, (a) => {
        const p = progression.state(a).power?.value ?? 0;
        return progression.setPower(a, key === "powerSet" ? amount : p + (key === "powerUp" ? 1 : -1));
      });
      const label = registry.get("progression")?.level?.custom?.label ?? "";
      return done ? report(key, { who: who(done), name: label, amount }) : false;
    }
    if (key === "levelUp" || key === "levelDown") {
      const done = await each(actors, (a) => progression.setLevel(a, progression.state(a).level + (key === "levelUp" ? 1 : -1)));
      return done ? report(key, { who: who(done) }) : false;
    }
    if (key === "refill") {
      const done = await each(actors, async (a) => {
        for (const r of progression.state(a).resources) {
          if (r.value >= r.max) continue;
          const w = await progression.editResource(a, r.id, "value", r.max);
          if (w?.ok === false) return w;
        }
        return { ok: true };
      });
      return done ? report("refill", { who: who(done) }) : false;
    }
    if (key === "shortRest" || key === "longRest") {
      // dnd5e's own rest (its recharge rules and Buxa's rest recharge both run), without its dialog.
      for (const a of actors) await (key === "shortRest" ? a.shortRest?.({ dialog: false }) : a.longRest?.({ dialog: false }));
      return report(key, { who: who(n) });
    }
    if (key === "applyFx") {
      if (!input.uuid) return refuse("no-effect");
      const name = env.foundry.utils.fromUuidSync?.(input.uuid)?.name ?? "";
      const done = await each(actors, (a) => effectRuntime.apply(a, input.uuid, { by: env.game.user.id }));
      return done ? report("applyFx", { who: who(done), effect: name }) : false;
    }
    if (key === "clearFx") {
      let k = 0;
      for (const a of actors) for (const { id, instance } of effectRuntime.list(a)) if (instance.effect?.nature === "harmful") { await effectRuntime.remove(a, id, { reason: "gm", force: true }); k++; }
      return report("clearFx", { k });
    }
    return null;
  }

  /**
   * What this world's rules let the GM give (ADR 0018: levels, a GM-set custom progression, or neither).
   * → { pools: [[id, label]], attributes: [[id, label]], level: "level" | "power" | null, power (label), currencies }
   */
  function offers() {
    const cfg = registry.get("progression") ?? {};
    const custom = cfg.level?.custom?.enabled ? cfg.level.custom : null;
    const econ = readEconomy(registry.get("economy"));
    return {
      pools: [["attribute", cfg.attributePoints?.label ?? L("BUXA.Gmd.Party.AttrPoints")], ["proficiency", cfg.proficiencies?.points?.label ?? L("BUXA.Gmd.Party.ProfPoints")]],
      attributes: (cfg.attributes ?? []).map((a) => [a.id, a.label]),
      level: custom ? (custom.source === "gm" ? "power" : null) : cfg.level?.enabled === false ? null : "level",
      power: custom?.label ?? "", currencies: econ.mode === "items" ? [] : activeCurrencies(econ)
    };
  }

  return { act, selection, offers };
}
