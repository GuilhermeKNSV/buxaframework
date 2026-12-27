import { sceneEntries } from "../mapping/mapping.mjs";
import { createDirectoryClass } from "./directory-class.mjs";
import { actorPresets } from "../../core/creation/new-document.mjs";
import { battleEntries } from "./battle-menu.mjs";
import { readNpc } from "../../core/npc/npc.mjs";
import { MODULE_ID } from "../../data/module.mjs";

/**
 * Buxa Actors and Scenes directories (M11a; design m5/ActorsScenes, approved 2026-11-12 with the recommended
 * answers: health bars for the GM and on actors you own, a Characters / NPCs switch, scenes without a thumbnail
 * show their background colour). Same frame as the Items directory; only the cards differ.
 */

/** Actor card fields. a.kind: "npc" | "boss" | "mob" (board 49: Boss and Mob get a tag). o: { isGM, isOwner, mine, ownerColor, typeLabel, kindLabel } */
export function actorCard(a, o) {
  const hp = a.hp && (o.isGM || o.isOwner) && a.hp.max > 0
    ? { text: `${a.hp.value}/${a.hp.max}`, pct: Math.max(0, Math.min(100, Math.round((a.hp.value / a.hp.max) * 100))) } : null;
  // Owner 2026-11-14: no dnd5e CR on NPCs (Buxa NPCs have their own level on the sheet).
  const lvl = a.npc ? "" : (a.level ? `Level ${a.level}` : "");
  return {
    img: a.img, round: true, color: o.ownerColor ?? "var(--bxf-line-strong)", nameColor: "var(--bxf-text-strong)",
    // "Player Character" and "Non-Player Character" said nothing the list did not already show (owner 2026-12-26).
    sub: a.known ? lvl : [o.typeLabel, lvl].filter(Boolean).join(" · "), badge: o.mine ? o.youLabel : "", hp,
    kind: a.kind === "boss" || a.kind === "mob" ? { id: a.kind, text: o.kindLabel?.(a.kind) ?? a.kind } : null
  };
}

/** Scene card fields: thumbnail (or background colour), Active / In navigation tags, size in squares. */
export function sceneCard(s, o) {
  const tags = [];
  if (s.active) tags.push({ text: o.activeLabel, strong: true });
  if (s.navigation) tags.push({ text: o.navLabel });
  const size = s.gridSize > 0 ? `${Math.round(s.width / s.gridSize)} × ${Math.round(s.height / s.gridSize)}` : "";
  return { wide: true, thumb: s.thumb || "", bg: s.bg || "var(--bxf-surface-2)", tags, sub: size, color: "var(--bxf-line-strong)", nameColor: "var(--bxf-text-strong)" };
}

const ACTOR_RANK = { player: 5, boss: 4, npc: 3, summon: 2, mob: 1 };
const ACTOR_COLOR = { player: "var(--bxf-accent)", boss: "var(--bxf-boss)", npc: "var(--bxf-line-strong)", summon: "var(--bxf-rarity-rare)", mob: "var(--bxf-rarity-common)" };

export function createActorDirectoryClass(applications, { env, gateway, openNew = null, edit = null, health = null, level = () => null, folderWindow = null, portrait = null }) {
  const ownerColor = (actor) => {
    const owners = (env.game.users?.contents ?? []).filter((u) => !u.isGM && actor.testUserPermission?.(u, "OWNER"));
    return owners.length === 1 ? owners[0].color?.css ?? null : null;
  };
  return createDirectoryClass(applications, {
    env, gateway, type: "Actor", key: "actors", edit, folderWindow,
    // Owner 2026-11-29: right-click → Add to battle / Remove from battle.
    extraEntries: battleEntries({ env, notify: (t) => env.ui?.notifications?.info(t) }),
    Base: (apps) => apps.sidebar.tabs.ActorDirectory,
    // Owner 2026-12-02: one list for every kind (player, NPC, boss, mob, summon); a Characters / NPCs switch on top was
    // a pain for the GM. Folders and tabs organise them; each card already says its kind.
    segments: [{ id: "actors", test: () => true }],
    // + picks the kind straight away, so the New actor form opens ready.
    makes: () => (openNew ? actorPresets(["character", "npc"]).map((p) => p.id) : ["actor"]),
    sorts: ["manual", "name", "newest"],
    docOf: (actor, { L }) => {
      const npc = actor.type === "npc";
      // Owner 2026-12-05: the card said 0/10 while the sheet said 10/10. The card now shows the sheet's Health (an
      // empty dnd5e value counts as full there, and item bonuses add to the max); dnd5e's HP only without it.
      let hpRaw;
      try { hpRaw = health?.(actor); } catch { /* the sheet's numbers are not ready: dnd5e's below */ }
      hpRaw ??= actor.system?.attributes?.hp;
      const a = {
        // Owner 2026-12-13: the same picture as the sheet's round portrait (the stamped face), not the full body.
        img: (() => { try { return portrait?.(actor) || actor.img; } catch { return actor.img; } })(), npc, level: (() => { try { return level(actor); } catch { return null; } })(), cr: actor.system?.details?.cr ?? null,
        known: npc || actor.type === "character",
        kind: npc ? readNpc(actor._source.flags?.[MODULE_ID]?.npc).kind : null,
        hp: hpRaw && Number.isFinite(hpRaw.max) ? { value: hpRaw.value ?? 0, max: hpRaw.max } : null
      };
      const typeLabel = L(env.CONFIG.Actor.typeLabels?.[actor.type] ?? actor.type);
      // Rarity folders (owner 2026-12-12): actors group by kind (players first, then bosses, NPCs, summons, mobs).
      const g = npc ? a.kind ?? "npc" : "player";
      return {
        group: { id: g, rank: ACTOR_RANK[g] ?? 0, label: L(`BUXA.Set.TokenGroups.Kind.${g}`), color: ACTOR_COLOR[g] ?? "var(--bxf-line-strong)" }, sheet: null,
        id: actor.id, uuid: actor.uuid, name: actor.name, folder: actor._source.folder ?? null, sort: actor.sort ?? 0, npc, label: typeLabel,
        card: actorCard(a, { isGM: env.game.user.isGM, isOwner: actor.isOwner === true, mine: env.game.user.character?.id === actor.id, ownerColor: ownerColor(actor), typeLabel, youLabel: L("BUXA.Dir.You"), kindLabel: (k) => L(`BUXA.Npc.Kind.${k}`) })
      };
    },
    // Board 39 A (R21): the New actor form with presets; the GM picks the kind there.
    create: (preset, folderId, dir) => (openNew
      ? openNew({ folder: folderId, ...(preset && preset !== "actors" ? { preset } : {}) })
      : dir.documentClass.createDialog({ folder: folderId }, {}, { position: { width: 320 } }))
  });
}

export function createSceneDirectoryClass(applications, { env, gateway, folderWindow = null }) {
  return createDirectoryClass(applications, {
    env, gateway, type: "Scene", key: "scenes", folderWindow,
    extraEntries: sceneEntries(env),
    Base: (apps) => apps.sidebar.tabs.SceneDirectory,
    segments: [{ id: "scenes", test: () => true }],
    sorts: ["manual", "name", "newest"],
    docOf: (scene, { L }) => ({
      id: scene.id, uuid: scene.uuid, name: scene.name, folder: scene._source.folder ?? null, sort: scene.sort ?? 0, label: "",
      card: sceneCard({ thumb: scene.thumb, bg: scene.firstLevel?.background?.color?.css ?? "", active: scene.active, navigation: scene.navigation, width: scene.width, height: scene.height, gridSize: scene.grid?.size ?? 100 },
        { activeLabel: L("BUXA.Dir.Active"), navLabel: L("BUXA.Dir.InNav") })
    })
  });
}
