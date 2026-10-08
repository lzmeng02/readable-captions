import fs from "fs";

fs.copyFileSync("manifest.json", "dist/manifest.json");
fs.cpSync("static", "dist", { recursive: true });
console.log("copied manifest.json and static release assets -> dist/");
