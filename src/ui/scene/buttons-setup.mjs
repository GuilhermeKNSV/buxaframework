import { MODULE_ID } from "../../data/module.mjs";
import { readMaps } from "../../core/mapping/build.mjs";
import { readSceneButtons, buttonsOn, addSceneButton, editSceneButton, removeSceneButton, buttonFromZone, buttonPoint } from "../../core/scene/buttons.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { compartmentsOf } from "../../core/storage/storage.mjs";
import { readJournal } from "../../core/journal/journal.mjs";
import { createButtonsPage } from "../gm/page-buttons.mjs";
import { openItemMenu } from "../base/item-menu.mjs";
import { notices } from "../base/notices.mjs";
import { createMapButtons } from "./map-buttons.mjs";
import { esc } from "../../core/html.mjs";
import { realJournals } from "../../core/journal/internal.mjs";

/**
 * Map buttons (board 105; owner 2026-12-02: objects on the map, not zones). GM: GM drawer → Buttons → a new one lands
 * in the middle of the view; drag it anywhere, click it to use it, right-click it for Settings / Remove (Tokens tool).
 * Players can only click. Settings are in the drawer (ui/gm/page-buttons).
 * Saved on the scene (flag `buttons`, core/scene/buttons).
 * Storage: a bag item from the Items sidebar placed as an invisible, locked, quiet ground chest under the button
 * (loot.place + mark + quiet); it moves with the button (loot.move) and opens like any ground bag.
 * Button zones made before this change become scene buttons when the GM opens their scene.
 * deps: { env, gateway, registry, loot, bagWindows, myActor(), openJournal(id), shops (ui/shop/shop-window) }
 */
export function setupButtons({ env, gateway, registry, loot, bagWindows, myActor, openJournal, shops = null }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const scene = () => env.canvas?.scene ?? null;
  const list = () => readSceneButtons(scene()?._source?.flags?.[MODULE_ID]?.buttons);
  const maps = () => readMaps(scene()?._source);
  const here = () => buttonsOn(list(), maps(), env.canvas?.level?.id);
  const get = (id) => list().find((b) => b.id === id) ?? null;
  const write = (flag, action) => gateway.update(scene(), { [`flags.${MODULE_ID}.buttons`]: flag }, { context: { action } });
  const edit = (id, field, value) => write(editSceneButton(list(), id, field, value), "button-edit");
  const isBag = (item) => compartmentsOf(readItemRules(item?._source?.flags?.[MODULE_ID]?.item)).length > 0;

  // ── Actions ───────────────────────────────────────────────────────────────────────────────
  const act = {
    notify: (t) => notices.warn(t),
    async storage(b) {
      const actor = myActor?.() ?? null;
      if (!actor && !env.game.user.isGM) return notices.warn(L("BUXA.Loot.Why.select-token"));
      return bagWindows?.openGround(scene(), b.storage.record, actor, env.canvas.clientCoordinatesFromCanvas(buttonPoint(b)));
    },
    shop: (b, opts) => shops?.open(scene(), b.id, opts),
    journal: (id) => openJournal(id),
    picture: (src, title) => new env.foundry.applications.apps.ImagePopout({ src, window: { title } }).render({ force: true })
  };

  const gm = {
    async move(id, point) {
      await edit(id, "move", point);
      const b = get(id);
      if (b?.storage.record) await loot?.move({ sceneId: scene().id, recordId: b.storage.record, point: buttonPoint(b) });
    },
    settings: (b) => page.open(b.id),
    async menu(b, e) {
      const pick = await openItemMenu({ doc: env.document, anchor: { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }, title: b.name,
        entries: [b.does === "shop" ? { key: "shop", label: L("BUXA.Btn.OpenShop") } : null, { key: "settings", label: L("BUXA.Btn.Settings") }, { key: "remove", label: L("BUXA.Btn.Remove") }] });
      if (pick === "shop") act.shop(b, { tab: "setup" });
      if (pick === "settings") gm.settings(b);
      if (pick === "remove") remove(b.id);
    }
  };
  const map = createMapButtons({ env, registry, list: here, act, gm });
  map.mount();

  /** A new button that opens `does`, in the middle of the view. → its id */
  async function add(does) {
    const v = env.canvas?.stage?.pivot;
    if (!scene() || !v) return null;
    const n = list().filter((b) => b.does === does).length + 1;
    const { flag, id } = addSceneButton(list(), { id: env.foundry.utils.randomID(), name: `${L(`BUXA.Btn.DoesOpt.${does}`)} ${n}`, at: { x: v.x, y: v.y }, map: maps().find((m) => m.levels.includes(env.canvas.level?.id))?.id });
    await write(editSceneButton(flag.list, id, "does", does), "button-add");
    return id;
  }

  async function remove(id) {
    const b = get(id);
    if (!b) return;
    const ok = await env.foundry.applications.api.DialogV2.confirm({ classes: ["bxf", "bxf-dialog"], window: { title: L("BUXA.Btn.Remove") }, content: `<p>${esc(F(b.storage.record ? "BUXA.Btn.RemoveAskChest" : "BUXA.Btn.RemoveAsk", { name: b.name }))}</p>` });
    if (!ok) return;
    if (b.storage.record) await loot?.clear({ sceneId: scene().id, recordIds: [b.storage.record] });
    if (b.does === "shop") await shops?.drop(scene(), id);
    await write(removeSceneButton(list(), id), "button-remove");
  }

  /** Button zones from before buttons left the Zones panel: same place and settings, then the zone goes. */
  // Two quick canvasReady on one scene must not convert the same zones twice (duplicate buttons): one run per scene.
  const converting = new Set();
  async function convertZones() {
    const sc = scene();
    if (!sc || !env.game.users?.activeGM?.isSelf || converting.has(sc.id)) return;
    const old = [...sc.regions].filter((r) => r._source?.flags?.[MODULE_ID]?.area?.kind === "button");
    if (!old.length) return;
    converting.add(sc.id);
    try {
      const made = old.map((r) => buttonFromZone(r.id, r.name, r.bounds ?? r.object?.bounds ?? { x: 0, y: 0, width: 100, height: 100 }, r._source.flags[MODULE_ID].button));
      await write({ schemaVersion: 1, list: [...list(), ...made] }, "button-convert");
      await sc.deleteEmbeddedDocuments("Region", old.map((r) => r.id));
      notices.info(F("BUXA.Btn.Converted", { n: old.length }));
    } finally { converting.delete(sc.id); }
  }
  env.Hooks.on("canvasReady", () => { convertZones().catch((e) => console.error("Buxa | button zones", e)); });

  async function place(b) {
    if (!loot || !b.storage.item) return;
    const res = await loot.place({ sceneId: scene().id, itemUuid: b.storage.item, point: buttonPoint(b) });
    if (!res.ok) return notices.warn(res.reason);
    const recordIds = [res.recordId];
    await loot.mark({ sceneId: scene().id, field: "invisible", value: true, recordIds });
    await loot.mark({ sceneId: scene().id, field: "locked", value: true, recordIds });
    await loot.quiet({ sceneId: scene().id, quiet: true, recordIds });
    await edit(b.id, "storageRecord", res.recordId);
    notices.info(L("BUXA.Btn.Placed"));
  }
  async function unplace(b) {
    const ok = await env.foundry.applications.api.DialogV2.confirm({ classes: ["bxf", "bxf-dialog"], window: { title: L("BUXA.Btn.RemoveChest") }, content: `<p>${esc(L("BUXA.Btn.RemoveChestAsk"))}</p>` });
    if (!ok) return;
    if (b.storage.record) await loot?.clear({ sceneId: scene().id, recordIds: [b.storage.record] });
    await edit(b.id, "storageItem", "");
  }

  // Board 122 A: set up in the GM drawer's Buttons page.
  const byName = (x, y) => x.name.localeCompare(y.name);
  const page = createButtonsPage({
    env, L, list, edit,
    act: { add, remove: (b) => remove(b.id), place, unplace, openChest: (b) => act.storage(b), shop: (b) => act.shop(b, { tab: "setup" }) },
    bags: () => [...(env.game.items ?? [])].filter(isBag).sort(byName),
    journals: (boards) => realJournals(env.game.journal).filter((j) => !boards || readJournal(j._source?.flags?.[MODULE_ID]?.journal).type === "board").sort(byName),
    pickup: () => Number(registry.get("lootRules")?.lootDistance) || 5
  });

  return { page, draw: () => map.draw() };
}
