import { readScroll, putScroll } from "../base/scroll-keep.mjs";

/**
 * One of Buxa's editors shown inside a page of the Buxa settings window (owner 2026-12-12: "no more clicking and
 * opening another settings window"). The editor is the same window class, made to live in a host element:
 * - its element goes into the host instead of the page body, and is not placed on screen (no left/top/size);
 * - its title bar is hidden by CSS (the settings window has one), so it reads as part of the page;
 * - "close" (Save, Cancel and Discard end with it) shows the editor again instead of removing it; only the settings
 *   window really closes it (close({ bxfReally: true })).
 * Several pages can show one editor (the player sheet editor's sections): the host moves, the editor and its unsaved
 * draft stay.
 * An editor whose changes wait for Save tells the window: bxfDirty, bxfProblems [{ sec, path, text }], bxfSave() →
 * false when it could not save, bxfDiscard(), bxfReset(sections); it calls bxfAfter?.(this) as its draft changes.
 */
export function embeddedEditor(AppClass) {
  return class EmbeddedEditor extends AppClass {
    bxfHost = null;
    /** Set by the settings window: after(element) runs whenever this editor drew itself or its draft changed. */
    bxfAfter = null;

    _initializeApplicationOptions(options) {
      const o = super._initializeApplicationOptions(options);
      o.window = { ...o.window, positioned: false, minimizable: false, resizable: false };
      return o;
    }

    async _insertElement(element) {
      element.classList.add("bxf-embedded");
      (this.bxfHost ?? element.ownerDocument.body).append(element);
    }

    async _onRender(context, options) {
      await super._onRender(context, options);
      this.bxfAfter?.(this);
    }

    /** Move into another host (the page changed or the settings window redrew). */
    mountIn(host) {
      this.bxfHost = host;
      if (!this.element || this.element.parentElement === host) return;
      // Moving a box resets its scroll: keep it (owner 2026-12-13).
      const kept = readScroll(this.element);
      host.append(this.element);
      putScroll(this.element, kept);
      this.bxfRestoreScroll?.();
    }

    async close(options = {}) {
      if (options.bxfReally) return super.close(options);
      return this.render();
    }
  };
}
