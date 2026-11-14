import { TEMPLATE_ROOT, MODULE_ID } from "../../data/module.mjs";
import { SOUND_CHANNELS, toGain, percentOf } from "../../core/sound/channels.mjs";

const ICONS = {
  music: "M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  wave: "M3 12h3l3-7 4 14 3-7h5",
  speaker: "M5 9h4l5-4v14l-5-4H5z",
  star: "M12 2l2.5 6.5L21 9l-5 4.5L17.5 21 12 17l-5.5 4L8 13.5 3 9l6.5-.5z"
};

/**
 * Equalize sound (board 58 A, owner 2026-11-14): each player hears a test sound per kind (music, ambience and
 * effects, interface, boss showcase) and sets its volume once; it becomes their volume for every sound of that kind.
 * Changes apply live (Foundry's channel volumes are client settings with live listeners). Done marks it as set.
 * deps: { env }
 */
export function createEqualizerClass({ api }, BuxaAppMixin, { env }) {
  const { ApplicationV2, HandlebarsApplicationMixin } = api;
  const L = (k) => env.game.i18n.localize(k);
  const get = (c) => env.game.settings.get(c.ns, c.key);
  const set = (c, gain) => env.game.settings.set(c.ns, c.key, gain);

  class Equalizer extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      id: "bxf-equalizer",
      classes: ["bxf", "bxf-eq-window"],
      window: { title: "BUXA.Sound.Title", icon: "fa-solid fa-sliders" },
      position: { width: 900, height: "auto" },
      actions: { bxfSndTest: Equalizer.#test, bxfSndReset: Equalizer.#reset, bxfSndDone: Equalizer.#done }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/apps/equalizer.hbs` } };

    static open() { return (env.foundry.applications.instances.get("bxf-equalizer") ?? new Equalizer()).render({ force: true }); }

    playing = null;
    #sound = null;

    async _prepareContext() {
      return {
        cards: SOUND_CHANNELS.map((c) => ({
          id: c.id, name: L(`BUXA.Sound.Ch.${c.id}`), hint: L(`BUXA.Sound.ChHint.${c.id}`), icon: ICONS[c.icon],
          pct: percentOf(get(c)), playing: this.playing === c.id
        }))
      };
    }

    _onRender(context, options) {
      super._onRender?.(context, options);
      for (const input of this.element.querySelectorAll("input[data-snd]")) {
        input.addEventListener("input", (e) => {
          const c = SOUND_CHANNELS.find((x) => x.id === e.target.dataset.snd);
          const pct = Number(e.target.value);
          e.target.closest(".bxf-eqc").querySelector("[data-snd-pct]").textContent = `${pct}%`;
          e.target.style.setProperty("--p", `${pct}%`);
          set(c, toGain(pct / 100));
          // The showcase test plays inside the music channel at the showcase share: follow it live.
          if (this.playing === c.id && c.id === "showcase" && this.#sound) this.#sound.volume = toGain(pct / 100);
        });
      }
    }

    async _onClose(options) { this.#stop(); return super._onClose?.(options); }

    #stop() { try { this.#sound?.stop(); } catch { /* already stopped */ } this.#sound = null; this.playing = null; }

    static async #test(_e, el) {
      const c = SOUND_CHANNELS.find((x) => x.id === el.dataset.snd);
      const was = this.playing;
      this.#stop();
      if (was !== c.id) {
        this.playing = c.id;
        const volume = c.id === "showcase" ? get(c) : 1;
        this.#sound = await env.game.audio.play(c.test, { context: env.game.audio[c.context], volume, loop: true }).catch(() => null);
      }
      this.render();
    }

    static async #reset() {
      for (const c of SOUND_CHANNELS) await set(c, c.ns === MODULE_ID ? 1 : 0.5);
      this.render();
    }

    static async #done() {
      await env.game.settings.set(MODULE_ID, "soundEqualized", true);
      this.close();
    }
  }
  return Equalizer;
}

/**
 * First login: a small banner offers Equalize sound once ("Later" asks again next session; Done never again).
 */
export function offerEqualizer({ env, open }) {
  if (env.game.settings.get(MODULE_ID, "soundEqualized")) return;
  const L = (k) => env.game.i18n.localize(k);
  const el = env.document.createElement("div");
  el.className = "bxf bxf-sndoffer";
  el.setAttribute("role", "dialog");
  el.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9h4l5-4v14l-5-4H5zM17 9a4 4 0 0 1 0 6"/></svg><span class="bxf-sndoffer__text"><b>${L("BUXA.Sound.OfferTitle")}</b> ${L("BUXA.Sound.OfferText")}</span><button type="button" class="bxf-btn bxf-btn--primary" data-go>${L("BUXA.Sound.Equalize")}</button><button type="button" class="bxf-btn bxf-btn--quiet" data-later>${L("BUXA.Sound.Later")}</button>`;
  const close = () => { el.classList.add("is-leaving"); setTimeout(() => el.remove(), 300); };
  el.querySelector("[data-go]").addEventListener("click", () => { close(); open(); });
  el.querySelector("[data-later]").addEventListener("click", close);
  env.document.body.append(el);
}
