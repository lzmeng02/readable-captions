import { afterEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { unzipSync, strFromU8 } from "fflate";
import manifest from "../../manifest.json";

const scratchRoot = resolve("build");
const created: string[] = [];
const files = [
    "manifest.json", "content.js", "background.js", "options.html", "options.js", "privacy.html", "THIRD_PARTY_NOTICES.txt",
    "icons/icon16.png", "icons/icon32.png", "icons/icon48.png", "icons/icon128.png",
];

async function fixture(omit?: string): Promise<string> {
    await mkdir(scratchRoot, { recursive: true });
    const project = await mkdtemp(join(scratchRoot, "package-test-"));
    created.push(project);
    await mkdir(join(project, "scripts"));
    await copyFile(resolve("scripts/package-extension.mjs"), join(project, "scripts/package-extension.mjs"));
    for (const name of files) {
        if (name === omit) continue;
        const target = join(project, "dist", name);
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, name === "manifest.json" ? JSON.stringify(manifest) : `fixture: ${name}`);
    }
    return project;
}

function packageFixture(project: string): void {
    execFileSync(process.execPath, [join(project, "scripts/package-extension.mjs")], {
        cwd: project,
        stdio: "pipe",
    });
}

afterEach(async () => {
    for (const project of created.splice(0)) {
        const target = resolve(project);
        if (!target.startsWith(scratchRoot + sep)) throw new Error("Invalid package fixture cleanup path");
        await rm(target, { recursive: true, force: true });
    }
});

describe("release package", () => {
    it("includes the loadable extension, policy, license notices and icons at the ZIP root", async () => {
        const project = await fixture();
        packageFixture(project);
        const archivePath = join(project, "packages", `readable-captions-${manifest.version}.zip`);
        const archive = readFileSync(archivePath);
        const contents = unzipSync(archive);
        expect(Object.keys(contents).sort()).toEqual([...files].sort());
        expect(JSON.parse(strFromU8(contents["manifest.json"]!))).toEqual(manifest);
        expect(readFileSync(`${archivePath}.sha256`, "utf8")).toMatch(/^[0-9a-f]{64}  readable-captions-/);
        packageFixture(project);
        expect(readFileSync(archivePath)).toEqual(archive);
    });

    it("refuses unexpected local data instead of silently including it", async () => {
        const project = await fixture();
        await writeFile(join(project, "dist", ".env"), "test-only fixture");
        expect(() => packageFixture(project)).toThrow(/Unexpected release file: .env/);
        expect(existsSync(join(project, "packages"))).toBe(false);
    });

    it("refuses a package without its offline privacy policy", async () => {
        const project = await fixture("privacy.html");
        expect(() => packageFixture(project)).toThrow(/Missing release file: privacy.html/);
        expect(existsSync(join(project, "packages"))).toBe(false);
    });
});
