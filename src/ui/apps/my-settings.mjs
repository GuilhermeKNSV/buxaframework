import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { mySettingsView } from "./my-settings-view.mjs";
import { MY_KEYS, bindingFromEvent, bindingLabel, sameBindings } from "../../core/prefs/keys.mjs";

/**
 * My settings (board 46, owner 2026-11-14): each player's own settings. Display rows (world default unless changed;
 * "changed ↺" puts one back), and keys changed right here (click a key, press the new one; Escape cancels).
 * "Reset all to defaults" puts every row and key back. Foundry's Controls window stays for every other key.
 * Verified: ClientKeybindings#get / #set (undefined → back to the registered default) / actions.get(id).editable;
 * KeyboardManager.getKeycodeDisplayString; foundry.applications.sidebar.apps.ControlsConfig.
 *
 * deps: { env, prefs (services/prefs) }
 */
export function createMySettingsClass({ api }, BuxaAppMixin, { env, prefs, openSound = null }) {
  const { ApplicationV2, HandlebarsApplicationMixin } = api;
  const L = (k) => env.game.i18n.localize(k);
  const kb = () => env.game.keybindings;
  const display = (c) => env.foundry.helpers?.interaction?.KeyboardManager?.getKeycodeDisplayString?.(c) ?? c.replace(/^Key|^Digit/, "");
  const registered = (k) => kb()?.actions?.get(`${k.ns}.${k.action}`);

  class MySettings extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      id: "bxf-my-settings",
      classes: ["bxf", "bxf-my-window"],
      window: { title: "BUXA.My.Title", icon: "fa-solid fa-user-gear", resizable: true },
      position: { width: 780, height: 600 },
      actions: {
        bxfMyReset: MySettings.#reset, bxfMyResetAll: MySettings.#resetAll, bxfMyKey: MySettings.#listen,
        bxfMyKeyReset: MySettings.#keyReset, bxfMyControls: MySettings.#controls, bxfMyPage: function (_e, el) { this.page = el.dataset.page; this.listening = null; return this.render(); }, bxfMySound: function () { return openSound?.(); }
      }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/apps/my-settings.hbs` } };

    listening = null;
    page = "screen";

    async _prepareContext() {
      const rows = prefs.list().map((p) => {
        const v = prefs.value(p.id);
        const row = { id: p.id, kind: p.kind, name: L(`BUXA.Pref.${p.id}.Name`), hint: L(`BUXA.Pref.${p.id}.Hint`), changed: prefs.changed(p.id), value: v, min: p.min, max: p.max, step: p.step };
        if (p.kind === "toggle") row.on = v === true;
        if (p.kind === "choice") row.options = p.choices.map((c) => ({ id: c, label: L(`BUXA.Pref.${p.id}.${c}`), on: c === v }));
        if (p.kind === "range") row.pct = Math.round(((v - p.min) / (p.max - p.min)) * 100);
        return row;
      });
      const keys = MY_KEYS.filter((k) => registered(k) && (!k.gm || env.game.user.isGM)).map((k) => {
        const id = `${k.ns}.${k.action}`;
        const now = kb().get(k.ns, k.action);
        return {
          id, ns: k.ns, action: k.action, sidebar: k.gm === true, name: L(k.gm ? `BUXA.My.Tab.${k.tab}` : `BUXA.My.Key.${k.label}`),
          chips: now.length ? now.map((b) => bindingLabel(b, display)) : [L("BUXA.My.NoKey")],
          listening: this.listening === id, changed: !sameBindings(now, registered(k).editable)
        };
      });
      const slot = (n) => kb()?.get?.("buxaframework", `hotbarSlot${n}`)?.[0];
      const slots = registered({ ns: "buxaframework", action: "hotbarSlot1" }) ? [bindingLabel(slot(1), display) || "—", "…", bindingLabel(slot(10), display) || "—"] : null;
      return {
        user: env.game.user.character?.name ?? env.game.user.name,
        sound: Boolean(openSound),
        slots, ...mySettingsView({ rows, keys, page: this.page, L }),
        anyChanged: prefs.anyChanged() || keys.some((k) => k.changed)
      };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const write = async (el, raw) => {
        const r = await prefs.change(el.dataset.prefId, raw);
        if (!r.ok) notices.warn(L("BUXA.Set.Invalid"));
        this.render();
      };
      this.bxfScope.listen(this.element, "change", (e) => {
        const el = e.target.closest?.("[data-pref-id]");
        if (el) write(el, el.type === "checkbox" ? el.checked : el.value);
      });
      this.bxfScope.listen(this.element, "input", (e) => {
        const out = e.target.matches?.("input[type=range]") ? e.target.nextElementSibling : null;
        if (!out) return;
        out.textContent = `${e.target.value}%`;
        // The small screen follows while the slider moves.
        const part = { carouselSize: "--car", hotbarSize: "--bar" }[e.target.dataset.prefId];
        if (part) this.element.querySelector(".bxf-my__view")?.style.setProperty(part, String(Number(e.target.value) / 100));
      });
      this.bxfScope.listen(this.element, "click", (e) => {
        const el = e.target.closest?.("button[data-pref-choice]");
        if (el) write(el, el.dataset.prefChoice);
      });
      // While a key waits for its new binding, the next key press is taken here (capture: before Foundry's keys).
      this.bxfScope.listen(env.document, "keydown", (e) => {
        if (!this.listening) return;
        const b = bindingFromEvent(e);
        if (b === null) return;
        e.preventDefault();
        e.stopPropagation();
        const id = this.listening;
        this.listening = null;
        if (b === "cancel") return this.render();
        const [ns, ...rest] = id.split(".");
        return kb().set(ns, rest.join("."), [b]).catch((err) => notices.warn(err.message)).finally(() => this.render());
      }, { capture: true });
    }

    _onClose(options) {
      this.listening = null;
      super._onClose?.(options);
    }

    static #reset(_e, el) { return prefs.reset(el.dataset.prefId).then(() => this.render()); }
    static #listen(_e, el) { this.listening = this.listening === el.dataset.keyId ? null : el.dataset.keyId; return this.render(); }
    static #keyReset(_e, el) { return kb().set(el.dataset.ns, el.dataset.keyAction, undefined).then(() => this.render()); }
    static #controls() { return new env.foundry.applications.sidebar.apps.ControlsConfig().render({ force: true }); }
    static async #resetAll() {
      await prefs.resetAll();
      for (const k of MY_KEYS) if (registered(k) && !sameBindings(kb().get(k.ns, k.action), registered(k).editable)) await kb().set(k.ns, k.action, undefined);
      return this.render();
    }

    /** Opens (or brings forward) the window. */
    static open() {
      const app = env.foundry.applications.instances.get("bxf-my-settings") ?? new MySettings();
      return app.render({ force: true });
    }
  }
  return MySettings;
}
