import { readFileSync, readdirSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { zipSync } from "fflate";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const dist = resolve(projectRoot, "dist");
const manifest = JSON.parse(readFileSync(resolve(dist, "manifest.json"), "utf8"));
const required = [
    "manifest.json", "privacy.html", "THIRD_PARTY_NOTICES.txt", "options.js",
    manifest.background.service_worker,
    manifest.options_ui.page,
    ...manifest.content_scripts.flatMap((entry) => entry.js),
    ...Object.values(manifest.icons),
];
const allowed = new Set(required);
const entries = {};

function collect(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const path = resolve(directory, entry.name);
        if (entry.isDirectory()) {
            collect(path);
            continue;
        }
        const name = relative(dist, path).split(sep).join("/");
        if (!entry.isFile() || !allowed.has(name)) {
            throw new Error(`Unexpected release file: ${name}`);
        }
        entries[name] = [readFileSync(path), { mtime: new Date(2020, 0, 1) }];
    }
}

collect(dist);
for (const name of required) {
    if (!Object.hasOwn(entries, name)) throw new Error(`Missing release file: ${name}`);
}
const archive = zipSync(entries, { level: 9 });
const outputDirectory = resolve(projectRoot, "packages");
mkdirSync(outputDirectory, { recursive: true });
const filename = `readable-captions-${manifest.version}.zip`;
writeFileSync(resolve(outputDirectory, filename), archive);
const checksum = createHash("sha256").update(archive).digest("hex");
writeFileSync(resolve(outputDirectory, `${filename}.sha256`), `${checksum}  ${filename}\n`);
console.log(`Created packages/${filename} (${archive.byteLength} bytes, ${required.length} files)`);
console.log(`SHA-256 ${checksum}`);
