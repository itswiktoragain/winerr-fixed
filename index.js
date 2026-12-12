const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const express = require("express");
const cookieParser = require("cookie-parser");
const { Jimp } = require("jimp");

const root = __dirname;
const buildDir = path.join(root, "build");
const windowsDir = path.join(buildDir, "windows");
const sourceDir = path.join(root, "public", "assets");
const systems = ["win1", "win2k", "win7", "win8", "win10", "win11", "win31", "win95",
    "win98", "winlh-4093", "winvista", "winwh", "winxp"];
const readJSON = file => JSON.parse(fs.readFileSync(file, "utf8"));

function packSprites(sprites, limit = 2048) {
    if (!sprites.length) throw new Error("Cannot pack an empty sprite sheet");
    const info = {};
    let x = 0, y = 0, rowHeight = 0, width = 0;
    for (const { key, width: w, height: h } of sprites) {
        if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1)
            throw new Error("Invalid dimensions for " + key);
        if (Object.hasOwn(info, key)) throw new Error("Duplicate asset: " + key);
        if (x && x + w > limit) {
            y += rowHeight;
            x = 0;
            rowHeight = 0;
        }
        info[key] = { x, y, w, h };
        x += w;
        rowHeight = Math.max(rowHeight, h);
        width = Math.max(width, x);
    }
    return { info, width, height: y + rowHeight };
}

function readSpriteData(data) {
    if (typeof data !== "string" || !data.startsWith("data:image/png;base64,"))
        throw new Error("Expected a base64 PNG sprite");
    return Buffer.from(data.slice("data:image/png;base64,".length), "base64");
}

async function buildSS() {
    fs.mkdirSync(windowsDir, { recursive: true });
    for (const system of systems) {
        const directory = path.join(sourceDir, system);
        const assetsFile = path.join(directory, "assets.json");
        const iconsFile = path.join(directory, "icons.json");
        const entries = fs.existsSync(assetsFile) ? Object.entries(readJSON(assetsFile)) : [];
        if (fs.existsSync(iconsFile)) {
            for (const icon of readJSON(iconsFile)) entries.push(["i-" + icon.id, icon.data]);
        }
        const sprites = [];
        for (const [key, data] of entries) {
            try {
                const image = await Jimp.read(readSpriteData(data));
                sprites.push({ key, image, width: image.width, height: image.height });
            } catch (error) {
                throw new Error("Cannot decode " + system + "/" + key + ": " + error.message, { cause: error });
            }
        }
        const { info, width, height } = packSprites(sprites);
        const sheet = new Jimp({ width, height, color: 0x00000000 });
        for (const { key, image } of sprites) {
            const { x, y } = info[key];
            sheet.composite(image, x, y);
        }
        fs.writeFileSync(path.join(windowsDir, system + "_assets.png"), await sheet.getBuffer("image/png"));
        fs.writeFileSync(path.join(windowsDir, system + "_assets.json"), JSON.stringify(info));
        console.log("Built " + system + " (" + sprites.length + " sprites)");
    }
}

function collectFonts() {
    const directory = path.join(buildDir, "fonts");
    const result = {};
    for (const filename of fs.readdirSync(directory).sort()) {
        const match = /^(.+)-([^.]+)\.json$/.exec(filename);
        if (!match) continue;
        const [, name, style] = match;
        (result[name] ||= {})[style] = {
            info: readJSON(path.join(directory, filename)),
            src: fs.readFileSync(path.join(directory, filename.replace(/\.json$/, ".png"))).toString("base64")
        };
    }
    return result;
}

function collectAssets() {
    return Object.fromEntries(systems.map(system => {
        const stem = path.join(windowsDir, system + "_assets");
        return [system, {
            assets: readJSON(stem + ".json"),
            src: fs.readFileSync(stem + ".png").toString("base64")
        }];
    }));
}

async function build() {
    const version = fs.readFileSync(path.join(root, "version.txt"), "utf8").trim();
    const marker = path.join(buildDir, "latestver.txt");
    const outputs = ["fonts.json", "assets.json"].map(file => path.join(buildDir, file));
    const current = fs.existsSync(marker) && fs.readFileSync(marker, "utf8").trim() === version;
    let reusable = current && outputs.every(file => fs.existsSync(file) && fs.statSync(file).size > 0) &&
        systems.every(system => [".json", ".png"].every(ext => {
            const file = path.join(windowsDir, system + "_assets" + ext);
            return fs.existsSync(file) && fs.statSync(file).size > 0;
        }));
    if (reusable) {
        try {
            const builtFonts = readJSON(outputs[0]);
            const builtAssets = readJSON(outputs[1]);
            reusable = Boolean(builtFonts.Fixedsys?.bold && systems.every(system => builtAssets[system]?.assets));
        } catch {
            reusable = false;
        }
    }
    if (!reusable) {
        // Invalidate before writing anything so a failed or interrupted build is retried.
        fs.writeFileSync(marker, "");
        await buildSS();
        fs.writeFileSync(outputs[0], JSON.stringify(collectFonts()));
        fs.writeFileSync(outputs[1], JSON.stringify(collectAssets()));
        fs.writeFileSync(marker, version);
        console.log("✅ BUILD DONE");
    } else {
        console.log("BUILD SKIPPED");
    }
    const parts = ["assets", "fonts", "sysInfo"].map(name =>
        zlib.gzipSync(fs.readFileSync(path.join(buildDir, name + ".json"))).toString("base64"));
    fs.writeFileSync(path.join(buildDir, "gzip"), parts.join("~"));
}

async function start() {
    await build();
    const app = express();
    app.use(express.static(path.join(root, "public")));
    app.use(cookieParser());
    app.use("/", require("./router"));
    const port = process.env.PORT ? Number(process.env.PORT) : 3004;
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("Invalid PORT");
    const server = app.listen(port, () => {
        console.log("✅ Server running at http://localhost:" + server.address().port + "/");
    });
    server.on("error", error => {
        console.error("Could not start server:", error.message);
        process.exitCode = 1;
    });
    return server;
}

if (require.main === module) {
    start().catch(error => {
        console.error("Winerr startup failed:", error);
        process.exitCode = 1;
    });
}

module.exports = { packSprites, build, start };
