import { MODULE_ID } from "../../data/module.mjs";
import { readStage } from "../../core/scene/stage.mjs";
import { notices } from "../base/notices.mjs";
import { createStageEditorClass } from "./stage-editor.mjs";
import { createStageLive } from "./stage-live.mjs";

/**
 * Roleplay stage (board 103 A): the scene editor (GM) and the live stage (everyone). The zone box and the GM drawer
 * call this: open (Set up scenes), start / stop (Start roleplay), rows (the drawer's list of roleplay zones here).
 * deps: { env, gateway, applications, BuxaAppMixin, kindOf(region) }
 */
export function setupStage({ env, gateway, applications, BuxaAppMixin, kindOf }) {
  const L = (k) => env.game.i18n.localize(k);
  const Editor = createStageEditorClass(applications, BuxaAppMixin, { env, gateway });
  const live = createStageLive({ env, gateway, L, notify: { warn: (t) => notices.warn(t) } });
  live.mount();
  const region = (id) => env.canvas?.scene?.regions?.get(id) ?? null;
  const count = (r) => readStage(r?._source?.flags?.[MODULE_ID]?.stage).scenes.length;

  return {
    open: (id) => { const r = region(id); if (r && env.game.user.isGM) Editor.open(r); },
    start: (id) => { const r = region(id); return r && env.game.user.isGM ? live.start(r) : null; },
    stop: (id) => { const r = region(id); return r && env.game.user.isGM ? live.stop(r) : null; },
    isLive: (id) => { const r = region(id); return r ? live.isLive(r) : false; },
    count: (id) => count(region(id)),
    /** The roleplay zones on the viewed scene: { id, name, scenes, live } */
    rows: () => [...(env.canvas?.scene?.regions ?? [])].filter((r) => kindOf(r) === "roleplay").map((r) => ({ id: r.id, name: r.name, scenes: count(r), live: live.isLive(r) }))
  };
}
