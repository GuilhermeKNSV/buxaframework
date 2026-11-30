// Board 103: the roleplay scene editor and the live stage (player view, GM view with Voice priority), with Foundry's CSS.
// → design/previews/stage-editor[-narrow].png, stage-live-player.png, stage-live-gm.png (exit 1 on layout problems)
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import Handlebars from "handlebars";
import { chromium } from "playwright";
import { foundryHead, foundryWindow, BODY_CLASSES, lintLayout } from "./ui-harness.mjs";
import { readStage, STAGE_STYLES, ENTER_FROM, BG_MODES } from "../src/core/scene/stage.mjs";
import { sceneHtml } from "../src/ui/roleplay/stage-view.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const en = JSON.parse(readFileSync(`${root}lang/en.json`, "utf8"));
const L = (k) => k.split(".").reduce((o, x) => o?.[x], en) ?? k;
Handlebars.registerHelper("localize", L);
const MAP = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/ui/backgrounds/setup.webp").href;
const MAN = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/mystery-man.svg").href;
const CHEST = pathToFileURL("D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/svg/chest.svg").href;
const names = { "Actor.a": "Aria Vel", "Actor.b": "Innkeeper", "Actor.c": "Kreel the Unbroken" };

const st = readStage({ schemaVersion: 1, scenes: [
  { id: "s1", name: "Arrival", bg: { mode: "map", dim: 40 }, els: [] },
  { id: "s2", name: "At the bar", bg: { mode: "map", dim: 40 }, change: { style: "slide", dur: 0.8 }, els: [
    { id: "a", kind: "actor", actor: "Actor.a", x: 22, y: 0, h: 70 },
    { id: "b", kind: "actor", actor: "Actor.b", x: 50, y: 0, h: 74 },
    { id: "t", kind: "image", img: CHEST, x: 50, y: 0, h: 26, enter: "none" },
    { id: "c", kind: "actor", actor: "Actor.c", x: 78, y: 0, h: 66, flip: true }
  ] },
  { id: "s3", name: "The deal in the back room", bg: { mode: "image", img: MAP, dim: 20 }, els: [] }
] });
const scene = st.scenes[1];
const pictureOf = (e) => (e.kind === "actor" ? MAN : e.img);
const nameOf = (e) => e.name || names[e.actor] || "";
const opts = (list, cur, prefix) => list.map((v) => ({ value: v, label: L(`${prefix}.${v}`), on: v === cur }));
const yn = (cur) => [{ value: "true", label: L("BUXA.Stage.Yes"), on: cur }, { value: "false", label: L("BUXA.Stage.No"), on: !cur }];

const body = Handlebars.compile(readFileSync(`${root}templates/roleplay/stage-editor.hbs`, "utf8"))({
  dirty: true,
  scenes: st.scenes.map((s, i) => ({ id: s.id, name: s.name, n: i + 1, count: s.els.length, on: s.id === "s2", first: i === 0, last: i === st.scenes.length - 1 })),
  zone: { hideUi: [{ value: "true", label: L("BUXA.Stage.UiHidden"), on: true }, { value: "false", label: L("BUXA.Stage.UiShown"), on: false }], open: opts(STAGE_STYLES, "fade", "BUXA.Stage.Style"), openDur: 0.8, change: opts(STAGE_STYLES, "crossfade", "BUXA.Stage.Style"), changeDur: 0.6, enterDur: 0.7, stagger: 0.15 },
  scene: { modes: opts(BG_MODES, "map", "BUXA.Stage.Bg"), isImage: false, dim: 40, change: [{ value: "", label: L("BUXA.Stage.ZoneDefault") }, ...STAGE_STYLES.map((v) => ({ value: v, label: L(`BUXA.Stage.Style.${v}`), on: v === "slide" }))], ownChange: true, changeDur: 0.8 },
  stageHtml: sceneHtml(scene, { pictureOf, nameOf, editing: true, selected: "b" }),
  sel: { title: "Innkeeper", name: "", auto: "Innkeeper", showName: yn(true), flip: yn(false), hidden: [{ value: "false", label: L("BUXA.Stage.Shown"), on: true }, { value: "true", label: L("BUXA.Stage.HiddenOpt"), on: false }], enter: opts(ENTER_FROM, "right", "BUXA.Stage.From"), h: 74, picLabel: L("BUXA.Stage.ActorPic"), ownPic: false },
  layers: [...scene.els].reverse().map((e, i, a) => ({ id: e.id, label: nameOf(e) || "chest.svg", kind: L(`BUXA.Stage.Kind.${e.kind}`), on: e.id === "b", first: i === 0, last: i === a.length - 1 }))
});

const editorPage = (w, h) => `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}</head><body class="${BODY_CLASSES}" style="background:#1b1e24">
${foundryWindow({ classes: "bxf bxf-stage-editor", title: "Roleplay scenes · The Gilded Tankard", body, width: w, height: h })}</body></html>`;

const live = { voice: true, lit: "b", off: [] };
const bar = `<div class="bxf bxf-stage-bar"><span class="bxf-stage-bar__live"></span><b class="bxf-stage-bar__zone">The Gilded Tankard</b><button type="button">◀</button><select><option>2 / 3 · At the bar</option></select><button type="button">▶</button><button type="button">${L("BUXA.Stage.Skip")}</button><button type="button" class="is-on">${L("BUXA.Stage.Voice")}</button><button type="button">${L("BUXA.Stage.Hide")}</button><button type="button">${L("BUXA.Stage.CoverUi")}</button><button type="button">${L("BUXA.Stage.Stop")}</button></div>`;
const livePage = (gm) => `<!doctype html><html><head><meta charset="utf-8">${foundryHead(root)}</head><body class="${BODY_CLASSES}" style="background:#222 url('${MAP}') center/cover;margin:0;height:100vh">
<div class="bxf bxf-stage-live${gm ? " is-gm" : ""}"><div class="bxf-stage bxf-stage--live">${sceneHtml(scene, { pictureOf, nameOf, live })}</div></div>${gm ? bar : ""}</body></html>`;

const browser = await chromium.launch();
const problems = [];
for (const [name, html, w, h, sel] of [
  ["stage-editor", editorPage(1180, 720), 1240, 780, ".bxf-se"], ["stage-editor-narrow", editorPage(900, 640), 960, 700, ".bxf-se"],
  ["stage-live-player", livePage(false), 1280, 720, ".bxf-stage-live"], ["stage-live-gm", livePage(true), 1280, 720, ".bxf-stage-bar"]
]) {
  writeFileSync(`${root}design/previews/${name}.html`, html);
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.goto(pathToFileURL(`${root}design/previews/${name}.html`).href);
  await page.waitForTimeout(700);
  const p = await lintLayout(page, sel);
  problems.push(...p.map((x) => `${name}: ${x}`));
  await page.screenshot({ path: `${root}design/previews/${name}.png` });
  console.log(`${name}: ${p.length ? "problems" : "ok"}`);
  await page.close();
}
await browser.close();
if (problems.length) { console.log(problems.join("\n")); process.exit(1); }
console.log("Layout check passed. Browser preview with Foundry CSS, not Foundry itself.");
