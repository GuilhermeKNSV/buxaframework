// Release build: copies only what Foundry loads into dist/buxaframework/ and zips it (module.json at the zip root).
// → dist/buxaframework.zip and dist/module.json (the manifest a GitHub Release carries).
// Usage: npm run build:release
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const REPO = "GuilhermeKNSV/buxaframework";
const dist = join(root, "dist");
const out = join(dist, "buxaframework");
const INCLUDE = ["src", "styles", "templates", "lang", "assets", "CHANGELOG.md", "README.md"];

const manifest = JSON.parse(readFileSync(join(root, "module.json"), "utf8"));
const v = manifest.version;
// The links Foundry uses to install and update from GitHub Releases (the tag is v<version>).
const release = {
  ...manifest,
  url: `https://github.com/${REPO}`,
  manifest: `https://github.com/${REPO}/releases/latest/download/module.json`,
  download: `https://github.com/${REPO}/releases/download/v${v}/buxaframework.zip`
};

rmSync(dist, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const p of INCLUDE) if (existsSync(join(root, p))) cpSync(join(root, p), join(out, p), { recursive: true });
writeFileSync(join(out, "module.json"), `${JSON.stringify(release, null, 2)}\n`);
writeFileSync(join(dist, "module.json"), `${JSON.stringify(release, null, 2)}\n`);

const zip = join(dist, "buxaframework.zip");
if (process.platform === "win32") {
  execFileSync("powershell", ["-NoProfile", "-Command", `Compress-Archive -Path '${out}\\*' -DestinationPath '${zip}' -Force`], { stdio: "inherit" });
} else {
  execFileSync("zip", ["-qr", zip, "."], { cwd: out, stdio: "inherit" });
}
console.log(`buxaframework v${v}: ${zip} (${(statSync(zip).size / 1048576).toFixed(1)} MB) and dist/module.json`);
