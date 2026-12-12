const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { packSprites } = require("../index");

test("last row can be wider than preceding rows without clipping", () => {
    const sprites = [
        { key: "a", width: 5, height: 2 },
        { key: "b", width: 8, height: 4 }
    ];
    const result = packSprites(sprites, 10);
    assert.deepEqual(result.info.b, { x: 0, y: 2, w: 8, h: 4 });
    assert.equal(result.width, 8);
    assert.equal(result.height, 6);
});
test("duplicate keys are rejected", () => {
    const sprite = { key: "a", width: 1, height: 1 };
    assert.throws(() => packSprites([sprite, sprite]), /Duplicate/);
});
test("all browser and server JavaScript sources parse", () => {
    for (const file of ["public/createError.js", "public/ui.js", "router.js", "index.js", "scripts/build-pages.js"]) {
        new vm.Script(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), { filename: file });
    }
});

test("every page template token is defined in all supported languages", () => {
    const root = path.join(__dirname, "..");
    const html = fs.readFileSync(path.join(root, "generator.html"), "utf8");
    const dynamic = new Set(["lang", "version", "icons-length"]);
    const keys = [...new Set([...html.matchAll(/\(\(([\w-]+)\)\)/g)].map(match => match[1]))];
    const english = JSON.parse(fs.readFileSync(path.join(root, "winerr-lang/en.json"), "utf8"));
    for (const language of ["en", "ru", "uk", "ja"]) {
        const translations = { ...english, ...JSON.parse(fs.readFileSync(path.join(root, "winerr-lang", language + ".json"), "utf8")) };
        for (const key of keys) {
            assert.ok(dynamic.has(key) || typeof translations[key] === "string", language + ": missing template key " + key);
        }
    }
});
