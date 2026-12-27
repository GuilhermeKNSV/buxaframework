import { readMaps } from "../core/mapping/build.mjs";

/**
 * Seeing between the floors of a Buxa map, where Foundry's own rules fall short (plan step 10). Scenes that are not maps keep
 * Foundry's behaviour untouched.
 * - From outside a whole roof shows, not only its first 5 ft.
 * - Whoever stands under a hole, or outside below a window, is seen when that spot is seen from above. Foundry looks from half
 *   the token's height, so its line of sight ends in the floor.
 * - What a user saw outside from an upper floor is still explored after they come down.
 * Called once in init. deps: { env }
 */
const FAR = 100, HAIR = 0.01;
const isMap = (scene) => readMaps(scene?._source).length > 0;

export function setupMapSight({ env }) {
  const { CONFIG, Hooks } = env;
  let mapped = false; // asked on every step of every token: kept, not read again

  CONFIG.Canvas.visionSourceClass = class BuxaVisionSource extends CONFIG.Canvas.visionSourceClass {
    /** @override */
    _getPolygonConfiguration() {
      const cfg = super._getPolygonConfiguration();
      if (!mapped || !cfg.surfaceExposure) return cfg;
      const tops = env.canvas.scene.levels.map((l) => l.elevation.bottom).filter(Number.isFinite);
      // Foundry stretches the visible edge of a roof away from the viewer by 1 + threshold / height: far enough covers all of it.
      const height = Math.max(...tops, 0) - this.data.elevation;
      if (height > 0) cfg.surfaceExposure = { ...cfg.surfaceExposure, threshold: Math.max(cfg.surfaceExposure.threshold ?? 0, height * FAR) };
      return cfg;
    }
  };

  const group = CONFIG.Canvas.groups.visibility;
  group.groupClass = class BuxaVisibility extends group.groupClass {
    /** @override */
    _createVisibilityTestConfig(points, options) {
      const cfg = super._createVisibilityTestConfig(points, options), { level: view, scene } = env.canvas;
      if (!mapped || !options?.object || !cfg.level || cfg.level === view) return cfg;
      const floor = view.elevation.bottom;
      if (!(cfg.level.elevation.bottom < floor)) return cfg;
      const over = floor + HAIR;
      for (const p of points) {
        const low = p.elevation ?? cfg.tests[0]?.point.elevation;
        if (!(low < floor) || scene.testSurfaceCollision({ x: p.x, y: p.y, elevation: over }, { x: p.x, y: p.y, elevation: low }, { type: "sight", level: view.id })) continue;
        cfg.tests.push({ point: { x: p.x, y: p.y, elevation: over }, level: view, los: new Map() });
      }
      return cfg;
    }
  };

  // Fog ------------------------------------------------------------------------------------------------------------------
  const carried = new Map(); // "scene|floor here|floor above" → the exploration already brought down
  const seenFrom = async (scene, level) => {
    const Fog = env.foundry.utils.getDocumentClass("FogExploration"), shared = scene.fog.mode === env.CONST.FOG_EXPLORATION_MODES.SHARED;
    const docs = await Fog.database.get(Fog, { query: { scene: scene.id, level: level.id, user: env.game.user.id }, queryOptions: { sharedFog: shared } });
    return docs.filter((d) => d.explored && d.level === level.id && (shared || (d.user?.id ?? d.user) === env.game.user.id));
  };

  /** Adds an upper floor's explored picture to this one's, without the part its floor covers. */
  async function bring(doc, surfaces, still) {
    const { canvas, PIXI } = env, tex = doc.getTexture();
    if (!tex) return false;
    if (!tex.baseTexture.valid) await new Promise((done) => { tex.baseTexture.once("loaded", done); tex.baseTexture.once("error", done); });
    if (!still() || !tex.baseTexture.valid) { tex.destroy(true); return false; }
    const { fog, app: { renderer } } = canvas, blank = () => env.foundry.canvas.Canvas.getRenderTexture({ clearColor: [0, 0, 0, 1], textureConfiguration: fog.textureConfiguration });
    const at = new PIXI.Matrix(1, 0, 0, 1, -fog.sprite.x, -fog.sprite.y);
    if (!(fog.sprite.texture instanceof PIXI.RenderTexture)) {
      const rt = blank(), old = fog.sprite.texture;
      renderer.render(fog.sprite, { renderTexture: rt, clear: false, transform: at });
      fog.sprite.texture = rt;
      old.destroy(true);
    }
    const seen = fog._createExplorationObject(tex), work = blank(), slab = new PIXI.LegacyGraphics();
    seen.position.copyFrom(fog.sprite.position);
    renderer.render(seen, { renderTexture: work, clear: true, transform: at });
    slab.beginFill(0x000000);
    for (const { region } of surfaces) region.polygonTree.drawShape(slab);
    slab.endFill();
    renderer.render(slab, { renderTexture: work, clear: false, transform: at });
    const add = new PIXI.Sprite(work);
    add.blendMode = PIXI.BLEND_MODES.MAX_COLOR;
    renderer.render(add, { renderTexture: fog.sprite.texture, clear: false });
    add.destroy();
    slab.destroy();
    seen.destroy();
    work.destroy(true);
    tex.destroy(true);
    return true;
  }

  async function comeDown() {
    const { canvas } = env, { scene, level } = canvas;
    if (!mapped || !level || !scene.tokenVision || !canvas.fog.fogExploration) return;
    const still = () => canvas.ready && canvas.scene === scene && canvas.level === level && canvas.fog.sprite && !canvas.fog.sprite.destroyed;
    const low = level.elevation.bottom, above = scene.levels.filter((l) => l.elevation.bottom > low && l.visibility.levels.has(level.id));
    let any = false;
    for (const up of above) {
      const docs = await seenFrom(scene, up);
      if (!still()) return;
      const surfaces = scene.getSurfaces({ type: "sight", level: level.id }).filter((s) => s.elevation > low && s.elevation <= up.elevation.bottom);
      for (const doc of docs) {
        const key = `${scene.id}|${level.id}|${doc.id}`, mark = `${doc.timestamp}|${doc.explored.length}`;
        if (carried.get(key) === mark) continue;
        if (await bring(doc, surfaces, still)) { carried.set(key, mark); any = true; }
        if (!still()) return;
      }
    }
    // Saves it with this floor's own exploration, as after a step.
    if (!any) return;
    canvas.fog.commit();
    // With nobody to look through yet there is no step to save: it is saved on leaving.
    canvas.fog.exploration ??= canvas.fog._createExplorationDocument();
    canvas.fog._updated = true;
    canvas.perception.update({ refreshVision: true });
  }

  Hooks.on("canvasInit", () => { mapped = isMap(env.canvas.scene); });
  Hooks.on("updateScene", (scene, changes) => { if (scene === env.canvas?.scene && changes.flags?.buxaframework?.mapping) mapped = isMap(scene); });
  Hooks.on("canvasReady", () => { comeDown().catch((e) => console.error("Buxa Mapping | explored fog was not brought down", e)); });
}
