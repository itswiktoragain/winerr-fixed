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
    for (const file of ["public/createError.js", "public/ui.js", "public/icon-picker.js", "router.js", "index.js", "scripts/build-pages.js"]) {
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

const { getIconAtlasName, listIconIds, normalizeIconId, paintIcon } = require("../public/icon-picker");

test("icon picker uses the same shared and dedicated atlases as the renderer", () => {
    assert.equal(getIconAtlasName("win3"), "win31");
    assert.equal(getIconAtlasName("winvista"), "win7");
    assert.equal(getIconAtlasName("win98"), "win98");
    assert.equal(getIconAtlasName("win8"), "win8");
    const root = path.join(__dirname, "..");
    const html = fs.readFileSync(path.join(root, "generator.html"), "utf8");
    const options = [...html.matchAll(/<option value="(win[^"]+)">/g)].map(match => match[1]);
    assert.equal(options.length, 14);
    for (const system of options) {
        const file = path.join(root, "public", "assets", getIconAtlasName(system), "icons.json");
        const icons = JSON.parse(fs.readFileSync(file, "utf8"));
        assert.ok(icons.length > 0, system);
        assert.equal(new Set(icons.map(icon => icon.id)).size, icons.length, system);
    }
    assert.ok(html.includes('type="hidden" id="icon"'));
    assert.ok(html.includes('id="icon-picker"'));
});

test("icon picker sorts actual icon IDs and restores the closest valid selection", () => {
    const ids = listIconIds({ assets: { frame: {}, "i-30": {}, "i-1": {}, "i-7": {}, "i-bogus": {} } });
    assert.deepEqual(ids, [1, 7, 30]);
    assert.equal(normalizeIconId(ids, 7), 7);
    assert.equal(normalizeIconId(ids, 8), 7);
    assert.equal(normalizeIconId(ids, 999), 30);
    assert.equal(normalizeIconId(ids, "invalid"), 1);
    assert.equal(normalizeIconId([], 1), null);
});

test("icon picker crops the real sprite and fits it into the preview", () => {
    const calls = [];
    const ctx = {
        clearRect: (...args) => calls.push(["clear", ...args]),
        drawImage: (...args) => calls.push(["draw", ...args])
    };
    const canvas = { width: 40, height: 40, getContext: () => ctx };
    const image = {};
    paintIcon(canvas, image, { x: 100, y: 200, w: 32, h: 32 });
    assert.deepEqual(calls, [
        ["clear", 0, 0, 40, 40],
        ["draw", image, 100, 200, 32, 32, 4, 4, 32, 32]
    ]);
    assert.equal(ctx.imageSmoothingEnabled, false);
});
