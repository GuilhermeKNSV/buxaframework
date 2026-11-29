import { applyTabs, handleTabClick } from "./tab-state.mjs";
import { wireTextTools, enhanceTextBoxes } from "./text-tools.mjs";
import { enhanceFormulaBoxes } from "./formula-box.mjs";
import { worldFormulaNames, exampleCharacter } from "./formula-context.mjs";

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
/** Identity of a scrollable panel across redraws. */
const scrollKey = (el) => (el.dataset.bxfTab ? `${el.dataset.bxfTabGroup}:${el.dataset.bxfTab}` : `keep:${el.dataset.bxfKeepScroll}`);

export function createBuxaAppMixin({ lifecycle, events, tabMemory }) {
  return (Base) =>
    class BuxaApp extends Base {
      #scope = null;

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
        // Board 88 A: writing tools on every text box marked data-rich.
        wireTextTools(this.element, this.#scope);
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
      #scroll = null;
      async _preRender(context, options) {
        await super._preRender(context, options);
        if (!this.element) return;
        this.#scroll = new Map();
        for (const el of this.element.querySelectorAll("[data-bxf-tab-group][data-bxf-tab], [data-bxf-keep-scroll]")) {
          if (el.scrollTop || el.scrollLeft) this.#scroll.set(scrollKey(el), [el.scrollTop, el.scrollLeft]);
        }
      }

      async _onRender(context, options) {
        await super._onRender(context, options);
        applyTabs(this.element, tabMemory, this.bxfStateKey);
        enhanceTextBoxes(this.element);
        // ADR 0018: formula boxes with the world's names (a window may redraw them with its own, e.g. a draft).
        if (this.element.querySelector("[data-fbox]")) enhanceFormulaBoxes(this.element, { names: worldFormulaNames(), sample: exampleCharacter() });
        const saved = this.#scroll;
        this.#scroll = null;
        if (!saved?.size) return;
        for (const el of this.element.querySelectorAll("[data-bxf-tab-group][data-bxf-tab], [data-bxf-keep-scroll]")) {
          const pos = saved.get(scrollKey(el));
          if (pos) { el.scrollTop = pos[0]; el.scrollLeft = pos[1]; }
        }
      }

      _onClose(options) {
        this.#scope?.dispose();
        this.#scope = null;
        super._onClose(options);
      }
    };
}
