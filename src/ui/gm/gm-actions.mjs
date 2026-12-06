import { notices } from "../base/notices.mjs";
import { openItemMenu } from "../base/item-menu.mjs";
import { diagnoseLoot } from "../../core/loot/diagnose.mjs";
import { VISION_KINDS, VISION_LIMITS } from "../../core/scene/vision.mjs";
import { readEconomy, activeCurrencies, readWallet, walletFlag } from "../../core/economy/economy.mjs";

/** A number field's value; a blank field is NaN (Number("") is 0, which would be saved as a real value). */
const num = (v) => (String(v ?? "").trim() === "" ? Number.NaN : Number(v));
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * What the GM drawer's Characters, Effects, Scene and More tabs do (board 35). Everything acts on the selected
 * tokens' characters (each character once) and says what happened.
 * deps: { env, progression, effects (list), effectRuntime (apply, list, remove), registry, open: { settings, effects, layout } }
 */
export function createGmActions({ env, vision = null, progression, effects, effectRuntime, registry, open }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);

  /** The selected tokens' characters, each once. */
  function selection() {
    const seen = new Map();
    for (const t of env.canvas?.tokens?.controlled ?? []) if (t.actor && !seen.has(t.actor.uuid)) seen.set(t.actor.uuid, t.actor);
    return [...seen.values()];
  }

  /** The small forms under a tool. */
  function form(key) {
    if (key === "award") {
      const cfg = registry.get("progression") ?? null;
      const pools = [["attribute", cfg?.attributePoints?.label ?? L("BUXA.Gm.Pool")], ["proficiency", cfg?.proficiencies?.points?.label ?? "Proficiency"]];
      return { html: `<label>${L("BUXA.Gm.Pool")}<select class="bxf-select" name="pool">${pools.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join("")}</select></label>
        <label>${L("BUXA.Gm.Amount")}<input class="bxf-input" name="amount" type="number" value="1" step="1"></label>
        <label>${L("BUXA.Gm.Note")}<input class="bxf-input" name="note" type="text" maxlength="80"></label>` };
    }
    if (key === "money") {
      // Board 100: GM rewards in any currency (a negative amount takes it away, never below 0).
      const cur = activeCurrencies(readEconomy(registry.get("economy")));
      return { html: `<label>${L("BUXA.Gm.Currency")}<select class="bxf-select" name="cur">${cur.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}</select></label>
        <label>${L("BUXA.Gm.Amount")}<input class="bxf-input" name="amount" type="number" value="10" step="1"></label>` };
    }
    if (key === "attr") {
      // ADR 0018: give an attribute points, or set its value (the player's points to spend do not change).
      const cfg = registry.get("progression");
      return { html: `<label>${L("BUXA.Gm.Attribute")}<select class="bxf-select" name="attr">${(cfg?.attributes ?? []).map((a) => `<option value="${esc(a.id)}">${esc(a.label)}</option>`).join("")}</select></label>
        <label>${L("BUXA.Gm.How")}<select class="bxf-select" name="mode"><option value="give">${L("BUXA.Gm.AttrMode.give")}</option><option value="set">${L("BUXA.Gm.AttrMode.set")}</option></select></label>
        <label>${L("BUXA.Gm.Amount")}<input class="bxf-input" name="amount" type="number" value="1" step="1"></label>` };
    }
    if (key === "powerSet") {
      const label = registry.get("progression")?.level?.custom?.label ?? "";
      return { html: `<label>${esc(label)}<input class="bxf-input" name="amount" type="number" min="0" value="1" step="1"></label>` };
    }
    if (key === "applyFx") {
      const list = effects?.list?.() ?? [];
      if (!list.length) return { html: `<p class="bxf-gmd__soon">${L("BUXA.Gm.NoEffects")}</p>` };
      return { html: `<label>${L("BUXA.Gm.Effect")}<select class="bxf-select" name="uuid">${list.map((e) => `<option value="${esc(e.uuid)}">${esc(e.name)}</option>`).join("")}</select></label>` };
    }
    if (key === "vision") {
      // Owner 2026-11-30: one range and/or angle for every actor of a kind and their tokens here. Blank keeps theirs.
      const who = ["all", ...VISION_KINDS].map((k) => `<option value="${k}">${L(`BUXA.Vision.Kind.${k}`)}</option>`).join("");
      return { html: `<label>${L("BUXA.Vision.Who")}<select class="bxf-select" name="kind">${who}</select></label>
        <label>${L("BUXA.Vision.Range")}<input class="bxf-input" name="range" type="number" min="${VISION_LIMITS.range[0]}" max="${VISION_LIMITS.range[1]}" step="1" placeholder="${L("BUXA.Vision.Keep")}"></label>
        <label>${L("BUXA.Vision.Angle")}<input class="bxf-input" name="angle" type="number" min="${VISION_LIMITS.angle[0]}" max="${VISION_LIMITS.angle[1]}" step="1" placeholder="${L("BUXA.Vision.Keep")}"></label>` };
    }
    if (key === "distance") {
      return { html: `<label>${L("BUXA.Gm.Distance")}<input class="bxf-input" name="d" type="number" min="0" max="10000" value="${registry.get("lootRules").lootDistance}"></label>` };
    }
    return null;
  }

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
    if (key === "checkScene") {
      // R59: what is wrong with this scene's ground items; picking one pans the map to it.
      const scene = env.canvas?.scene;
      if (!scene) return refuse("no-scene");
      const r = diagnoseLoot(scene._source.flags?.buxaframework?.loot, scene.dimensions?.sceneRect, scene.grid?.size ?? 100);
      if (!r.problems.length) return report("checkScene", { n: r.total });
      const items = scene._source.flags.buxaframework?.loot?.items ?? {};
      const pick = await openItemMenu({
        doc: env.document, anchor: input.anchor ?? { left: 310, right: 310, top: 200, bottom: 200 },
        title: L("BUXA.Gm.Tool.checkScene"), subtitle: F("BUXA.Gm.Found", { n: r.problems.length, total: r.total }),
        entries: r.problems.slice(0, 30).map((p, i) => ({ key: String(i), label: p.name || L("BUXA.Gm.Kind.damaged"), detail: L(`BUXA.Gm.Kind.${p.kind}`), icon: "open" }))
      });
      const hit = pick !== null ? r.problems[Number(pick)] : null;
      const rec = hit?.id ? items[hit.id] : null;
      if (rec) env.canvas.animatePan({ x: rec.x + rec.size / 2, y: rec.y + rec.size / 2, scale: Math.max(env.canvas.stage.scale.x, 1) });
      return false;
    }
    if (key === "vision") {
      const r = await vision?.setAll(input.kind, input.range, input.angle);
      if (!r) return refuse("bad-amount");
      return report("vision", { who: L(`BUXA.Vision.Kind.${input.kind}`), actors: r.actors, tokens: r.tokens });
    }
    const actors = selection();
    if (!actors.length) return refuse("no-selection");
    const n = actors.length;
    if (key === "award") {
      const amount = num(input.amount);
      if (!Number.isInteger(amount) || amount === 0) return refuse("bad-amount");
      const done = await each(actors, (a) => progression.award(a, { pool: input.pool, amount, note: input.note ?? "" }));
      return done ? report("award", { n: done, amount }) : false;
    }
    if (key === "money") {
      const amount = num(input.amount);
      if (!Number.isInteger(amount) || amount === 0 || !input.cur) return refuse("bad-amount");
      const done = await each(actors, (a) => { const w = readWallet(a._source?.flags?.buxaframework?.wallet); return a.update({ "flags.buxaframework.wallet": walletFlag({ ...w, [input.cur]: Math.max(0, (w[input.cur] ?? 0) + amount) }) }); });
      const name = readEconomy(registry.get("economy")).currencies.find((c) => c.id === input.cur)?.name ?? input.cur;
      return done ? report("money", { n: done, amount, name }) : false;
    }
    if (key === "attr") {
      const amount = num(input.amount);
      if (!Number.isInteger(amount) || (input.mode === "give" && amount === 0)) return refuse("bad-amount");
      const done = await each(actors, (a) => progression.gmAttribute(a, { attrId: input.attr, mode: input.mode, amount }));
      const label = registry.get("progression")?.attributes?.find((x) => x.id === input.attr)?.label ?? input.attr;
      return done ? report(input.mode === "set" ? "attrSet" : "attrGive", { n: done, amount, attr: label }) : false;
    }
    if (key === "powerUp" || key === "powerDown" || key === "powerSet") {
      const amount = num(input?.amount);
      if (key === "powerSet" && !(Number.isInteger(amount) && amount >= 0)) return refuse("bad-amount");
      const done = await each(actors, (a) => {
        const p = progression.state(a).power?.value ?? 0;
        return progression.setPower(a, key === "powerSet" ? amount : p + (key === "powerUp" ? 1 : -1));
      });
      const label = registry.get("progression")?.level?.custom?.label ?? "";
      return done ? report(key, { n: done, name: label, amount }) : false;
    }
    if (key === "levelUp" || key === "levelDown") {
      const done = await each(actors, (a) => progression.setLevel(a, progression.state(a).level + (key === "levelUp" ? 1 : -1)));
      return done ? report(key, { n: done }) : false;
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
      return done ? report("refill", { n: done }) : false;
    }
    if (key === "shortRest" || key === "longRest") {
      // dnd5e's own rest (its recharge rules and Buxa's rest recharge both run), without its dialog.
      for (const a of actors) await (key === "shortRest" ? a.shortRest?.({ dialog: false }) : a.longRest?.({ dialog: false }));
      return report(key, { n });
    }
    if (key === "applyFx") {
      if (!input.uuid) return refuse("no-effect");
      const name = env.foundry.utils.fromUuidSync?.(input.uuid)?.name ?? "";
      const done = await each(actors, (a) => effectRuntime.apply(a, input.uuid, { by: env.game.user.id }));
      return done ? report("applyFx", { n: done, effect: name }) : false;
    }
    if (key === "clearFx") {
      let k = 0;
      for (const a of actors) for (const { id, instance } of effectRuntime.list(a)) if (instance.effect?.nature === "harmful") { await effectRuntime.remove(a, id, { reason: "gm", force: true }); k++; }
      return report("clearFx", { k });
    }
    return null;
  }

  /** ADR 0018: the Characters tools for this world's progression (levels, a GM-set custom progression, or neither). */
  function charTools() {
    const cfg = registry.get("progression");
    const custom = cfg?.level?.custom?.enabled ? cfg.level.custom : null;
    const levels = custom ? (custom.source === "gm" ? ["powerUp", "powerDown", "powerSet"] : []) : cfg?.level?.enabled === false ? [] : ["levelUp", "levelDown"];
    const econ = readEconomy(registry.get("economy"));
    const money = econ.mode !== "items" && activeCurrencies(econ).length ? ["money"] : [];
    return ["award", ...money, "attr", ...levels, "refill", "shortRest", "longRest"];
  }

  return { act, form, selection, charTools, sceneState: () => ({ looting: registry.get("lootRules").looting === true }) };
}
