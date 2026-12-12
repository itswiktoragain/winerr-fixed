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
