/** Generate an exact static precache after Vite writes every output asset. */
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { resolve, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("..", import.meta.url));
const allowedRootFiles = new Set([
  "index.html", "manifest.webmanifest", "icon.svg", "logo-dark.webp", "logo-light.webp",
]);
const staticExtension = /\.(?:js|css|woff2?|svg|png|webp|avif|ico)$/i;

async function outputFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(entries.map(async (entry) => {
    const path = resolve(directory, entry.name);
    if (entry.isSymbolicLink()) return [];
    return entry.isDirectory() ? outputFiles(path) : [path];
  }));
  return files.flat();
}

export async function buildPwa(outDir = resolve(projectRoot, "dist")) {
  const directory = resolve(outDir);
  const candidates = await outputFiles(directory);
  const entries = candidates.map((path) => ({
    path, name: relative(directory, path).split(sep).join("/"),
  })).filter(({ name }) => allowedRootFiles.has(name) || (
    /^(?:assets|fonts|icons)\//.test(name) && staticExtension.test(name)
  )).sort((a, b) => a.name.localeCompare(b.name));

  for (const required of ["index.html", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png",
    "icons/icon-192-maskable.png", "icons/icon-512-maskable.png", "icons/apple-touch-icon.png"]) {
    if (!entries.some(({ name }) => name === required)) {
      throw new Error(`PWA build incomplete: missing ${required}`);
    }
  }
  const manifest = JSON.parse(await readFile(resolve(directory, "manifest.webmanifest"), "utf8"));
  if (!manifest.id || manifest.scope !== "/" || manifest.display !== "standalone") {
    throw new Error("PWA manifest must define a stable id, root scope and standalone display");
  }
  for (const [name, size] of [["icon-192.png", 192], ["icon-512.png", 512],
    ["icon-192-maskable.png", 192], ["icon-512-maskable.png", 512], ["apple-touch-icon.png", 180]]) {
    const png = await readFile(resolve(directory, "icons", name));
    if (png.length < 24 || png.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
      png.readUInt32BE(16) !== size || png.readUInt32BE(20) !== size) {
      throw new Error(`PWA icon ${name} must be a real ${size}x${size} PNG`);
    }
  }
  const template = await readFile(resolve(projectRoot, "public/sw.js"), "utf8");
  if (!template.includes("__PWA_BUILD_ID__") || !template.includes("/*__PWA_PRECACHE__*/")) {
    throw new Error("PWA service worker template markers are missing");
  }
  const hash = createHash("sha256").update(template);
  for (const { name, path } of entries) hash.update(name).update(await readFile(path));
  const version = hash.digest("hex").slice(0, 20);
  const urls = entries.map(({ name }) => `/${name}`);
  const worker = template.replaceAll("__PWA_BUILD_ID__", version)
    .replace("/*__PWA_PRECACHE__*/", urls.map((url) => JSON.stringify(url)).join(","));
  await writeFile(resolve(directory, "sw.js"), worker);
  return { version, precache: urls };
}

export function pwaPrecachePlugin() {
  let outDir;
  return {
    name: "personal-crono-static-precache",
    apply: "build",
    enforce: "post",
    configResolved(config) { outDir = resolve(config.root, config.build.outDir); },
    async closeBundle() { await buildPwa(outDir); },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await buildPwa();
  process.stdout.write(`PWA ${result.version}: ${result.precache.length} static resources precached\n`);
}
