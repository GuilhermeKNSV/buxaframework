import { applyTabs, handleTabClick } from "./tab-state.mjs";
import { wireTextTools, enhanceTextBoxes } from "./text-tools.mjs";
import { installColorPicker } from "./color-picker.mjs";
import { enhanceFormulaBoxes } from "./formula-box.mjs";
import { addPickButtons, wirePickButtons } from "./doc-picker.mjs";
import { worldFormulaNames, exampleCharacter } from "./formula-context.mjs";
import { readScroll, putScroll, scrollKey } from "./scroll-keep.mjs";
import { createTypingKeeper } from "./keep-typing.mjs";

/**
 * Base behavior for every Buxa ApplicationV2 window (ADR 0013):
 * - one lifecycle scope per window, disposed on close (no leaked listeners/timers),
 * - one delegated click listener for tabs; the active tab survives re-renders and reopening,
 * - event-bus subscriptions that re-render only the named parts.
 * Tab switching is pure DOM toggling: it never re-renders, so unsaved inputs stay.
 *
 * Subclasses declare:  static BXF_SUBSCRIPTIONS = [{ event, parts, filter(app, payload) }]
 *
 * @param {{ lifecycle, events, tabMemory }} services
 */

export function createBuxaAppMixin({ lifecycle, events, tabMemory }) {
  return (Base) =>
    class BuxaApp extends Base {
      #scope = null;
      #typing = createTypingKeeper();

      /** Key for remembered UI state; documents use their uuid so state follows the document. */
      get bxfStateKey() {
        return this.document?.uuid ?? this.constructor.name;
      }

      get bxfScope() {
        return this.#scope;
      }

      async _onFirstRender(context, options) {
        await super._onFirstRender(context, options);
        this.#scope = lifecycle.scope(`${this.constructor.name}:${this.id}`);
        this.#scope.listen(this.element, "click", (event) => {
          handleTabClick(event, this.element, tabMemory, this.bxfStateKey);
        });
        this.#typing.wire(this.element, this.#scope);
        // Owner 2026-12-13: scroll is remembered as it happens, so a redraw (or a browser reset) cannot lose it.
        this.#scope.listen(this.element, "scroll", (e) => {
          const el = e.target;
          if (this.#quiet || !el?.closest || !this.element?.contains(el)) return;
          this.#scroll.set(el === this.element ? "" : scrollKey(el, this.element), [el.scrollTop, el.scrollLeft]);
        }, { capture: true, passive: true });
        // Board 88 A: writing tools on every text box marked data-rich.
        wireTextTools(this.element, this.#scope);
        // Owner 2026-12-12: colour boxes open Buxa's hex picker, not the browser's.
        installColorPicker(this.element.ownerDocument);
        // Board 117 A: a Choose… button on every drop box opens the picker.
        wirePickButtons(this.element, this.#scope);
        for (const sub of this.constructor.BXF_SUBSCRIPTIONS ?? []) {
          this.#scope.add(
            events.on(sub.event, (payload) => {
              if (sub.filter && !sub.filter(this, payload)) return;
              this.render({ parts: sub.parts });
            })
          );
        }
      }

      /**
       * Scroll positions of tab panels survive redraws (owner 2026-11-09: no jump to the top after every change).
       * Foundry restores part scroll before the tab is shown again (a hidden panel cannot scroll), so Buxa keeps
       * them itself: read before the redraw, put back after the active tab is applied.
       */
      #scroll = new Map();
      #quiet = false;
      #restoring = 0;
      async _preRender(context, options) {
        await super._preRender(context, options);
        if (!this.element) return;
        this.#quiet = true; // a redraw shortens boxes for a moment: those scroll events are not the user's
        for (const [k, v] of readScroll(this.element)) this.#scroll.set(k, v);
      }

      /** A redraw while someone types neither saves half a word nor loses it. */
      _replaceHTML(...args) { return this.#typing.around(this.element, () => super._replaceHTML(...args)); }

      /**
       * Puts the remembered scroll back now and again once the page has finished drawing (a window may add or move
       * parts after the redraw, e.g. the token groups or an editor inside the Buxa settings).
       */
      bxfRestoreScroll() {
        if (!this.element) return;
        this.#quiet = true;
        putScroll(this.element, this.#scroll);
        const run = ++this.#restoring;
        const raf = globalThis.requestAnimationFrame ?? ((f) => setTimeout(f, 16));
        raf(() => {
          putScroll(this.element, this.#scroll);
          raf(() => { if (run === this.#restoring) this.#quiet = false; });
        });
      }

      async _onRender(context, options) {
        await super._onRender(context, options);
        applyTabs(this.element, tabMemory, this.bxfStateKey);
        enhanceTextBoxes(this.element);
        addPickButtons(this.element);
        // ADR 0018: formula boxes with the world's names (a window may redraw them with its own, e.g. a draft).
        if (this.element.querySelector("[data-fbox]")) enhanceFormulaBoxes(this.element, { names: worldFormulaNames(), sample: exampleCharacter() });
        // Owner 2026-12-13: every scrolled box keeps its place, not only tab panels.
        const kept = this.#typing.restore(this.element);
        if (kept) (globalThis.requestAnimationFrame ?? ((f) => setTimeout(f, 16)))(() => this.#typing.restore(this.element, kept));
        this.bxfRestoreScroll();
      }

      _onClose(options) {
        this.#scope?.dispose();
        this.#scope = null;
        super._onClose(options);
      }
    };
}
