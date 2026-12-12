const fs = require("node:fs");
const path = require("node:path");
const { once } = require("node:events");
const { start } = require("../index");

const root = path.resolve(__dirname, "..");
const dist = path.join(root, "dist");

async function exportPages() {
    process.env.PORT = "0";
    const server = await start();
    try {
        if (!server.listening) await once(server, "listening");
        const base = "http://127.0.0.1:" + server.address().port;
        async function get(route, language) {
            const response = await fetch(base + route, {
                headers: language ? { Cookie: "winerrLang=" + language } : {}
            });
            if (!response.ok) throw new Error(route + ": HTTP " + response.status);
            return response.text();
        }

        fs.rmSync(dist, { recursive: true, force: true });
        fs.mkdirSync(dist, { recursive: true });
        fs.cpSync(path.join(root, "public"), dist, {
            recursive: true,
            filter: source => path.relative(path.join(root, "public"), source).split(path.sep)[0] !== "assets"
        });
        // Use a file with an explicit extension for static hosting.
        const uiPath = path.join(dist, "ui.js");
        let ui = fs.readFileSync(uiPath, "utf8");
        if (!ui.includes('fetch("/resources"')) throw new Error("Resource URL not found in ui.js");
        ui = ui.replace('fetch("/resources"', 'fetch("./resources.txt"');
        fs.writeFileSync(uiPath, ui);
        fs.copyFileSync(path.join(root, "build", "gzip"), path.join(dist, "resources.txt"));

        for (const language of ["en", "ru", "uk", "ja"]) {
            let html = await get("/", language);
            if (!html.includes("location.reload();")) throw new Error("Language switcher not found");
            html = html.replace('href="/svg/winerr.svg"', 'href="./svg/winerr.svg"')
                .replace('href="/"', 'href="./"')
                .replace('href="./icons"', 'href="./icons/"')
                .replace("location.reload();", 'location.href = chosenLang === "en" ? "./" : "./index-" + chosenLang + ".html";');
            const unresolved = [...new Set(html.match(/\(\([\w-]+\)\)/g) || [])];
            if (unresolved.length) throw new Error("Unexpanded template tokens in " + language + ": " + unresolved.join(", "));
            fs.writeFileSync(path.join(dist, language === "en" ? "index.html" : "index-" + language + ".html"), html);
        }

        fs.mkdirSync(path.join(dist, "icons"), { recursive: true });
        fs.writeFileSync(path.join(dist, "icons", "index.html"), await get("/icons"));
        fs.writeFileSync(path.join(dist, ".nojekyll"), "");
        console.log("Static Pages export complete: " + dist);
    } finally {
        await new Promise(resolve => server.close(resolve));
    }
}

exportPages().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
