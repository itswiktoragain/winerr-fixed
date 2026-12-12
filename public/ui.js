const modalWrapper = document.querySelector(".modal-wrapper");
const modal = document.querySelector(".modal");
const modalTitleWrapper = document.querySelector(".modal-title-wrapper");
const modalTitle = document.querySelector(".modal-title");
const modalContent = document.querySelector(".modal-content");
const modalIcon = document.querySelector(".modal-icon");
const modalCross = document.querySelector(".modal-cross");
const overlay = document.querySelector("#modal-overlay");
const checkB64 = "data:image/svg+xml;base64,CjxzdmcgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiB2ZXJzaW9uPSIxLjEiIHhtbG5zOnhsaW5rPSJodHRwOi8vd3d3LnczLm9yZy8xOTk5L3hsaW5rIiBwcmVzZXJ2ZUFzcGVjdFJhdGlvPSJub25lIiB4PSIwcHgiIHk9IjBweCIgd2lkdGg9IjIycHgiIGhlaWdodD0iMjJweCIgdmlld0JveD0iMCAwIDIyIDIyIj4KPGRlZnM+CjxwYXRoIGlkPSJMYXllcjBfMF9NRU1CRVJfMF9NRU1CRVJfMF8xX1NUUk9LRVMiIHN0cm9rZT0iIzAwMDAwMCIgc3Ryb2tlLXdpZHRoPSIyIiBzdHJva2UtbGluZWpvaW49Im1pdGVyIiBzdHJva2UtbGluZWNhcD0iYnV0dCIgc3Ryb2tlLW1pdGVybGltaXQ9IjQiIGZpbGw9Im5vbmUiIGQ9IgpNIDYuMTUgMTcuOApMIDExLjQ1IDIzLjE1IDI1LjggOC45Ii8+CjwvZGVmcz4KCjxnIHRyYW5zZm9ybT0ibWF0cml4KCAxLCAwLCAwLCAxLCAtNC45NSwtNSkgIj4KPHVzZSB4bGluazpocmVmPSIjTGF5ZXIwXzBfTUVNQkVSXzBfTUVNQkVSXzBfMV9TVFJPS0VTIi8+CjwvZz4KPC9zdmc+Cg==";
const errorCanvas = document.getElementById("canvas");

const root = document.documentElement;

let sys = document.querySelector("#os");
let icon = document.querySelector("#icon");
let titleElem = document.querySelector("#err-title");
let contentElem = document.querySelector("#err-desc");
let btn1Elem = document.querySelector("#btn1");
let btn1DisElem = document.querySelector("#btn1-dis");
let btn2DisElem = document.querySelector("#btn2-dis");
let btn2Elem = document.querySelector("#btn2");
let btn1RecElem = document.querySelector("#btn1-rec");
let btn2RecElem = document.querySelector("#btn2-rec");
let btn3Elem = document.querySelector("#btn3");
let btn3DisElem = document.querySelector("#btn3-dis");
let btn3RecElem = document.querySelector("#btn3-rec");
let cross = document.querySelector("#cross");

function saveToLocalStorage() {
    try {
        localStorage.setItem("bak", JSON.stringify({
            os: sys.value, icon: Math.trunc(Number(icon.value)),
            title: titleElem.value, content: contentElem.value,
            button1: { title: btn1Elem.value, disabled: btn1DisElem.checked, rec: btn1RecElem.checked },
            button2: { title: btn2Elem.value, disabled: btn2DisElem.checked, rec: btn2RecElem.checked },
            button3: { title: btn3Elem.value, disabled: btn3DisElem.checked, rec: btn3RecElem.checked },
            cross: cross.checked,
            colors: Object.fromEntries(["frame-color", "primary-gradient-color", "secondary-gradient-color"]
                .map(key => [key, getComputedStyle(root).getPropertyValue("--" + key).trim()]))
        }));
    } catch (error) {
        console.warn("Could not save settings:", error);
    }
}

function loadBackup() {
    let backup;
    try {
        backup = JSON.parse(localStorage.getItem("bak") || "null");
    } catch (error) {
        console.warn("Ignoring invalid saved settings:", error);
    }
    if (backup && typeof backup === "object") {
        if ([...sys.options].some(o => o.value === backup.os) && systems[backup.os]) sys.value = backup.os;
        if (typeof backup.icon === "number") icon.value = backup.icon;
        if (typeof backup.title === "string") titleElem.value = backup.title;
        if (typeof backup.content === "string") contentElem.value = backup.content;
        for (const [value, field, dis, rec] of [
            [backup.button1, btn1Elem, btn1DisElem, btn1RecElem],
            [backup.button2, btn2Elem, btn2DisElem, btn2RecElem],
            [backup.button3, btn3Elem, btn3DisElem, btn3RecElem]
        ]) {
            if (!value || typeof value !== "object") continue;
            if (typeof value.title === "string") field.value = value.title;
            dis.checked = Boolean(value.disabled);
            rec.checked = Boolean(value.rec);
        }
        cross.checked = Boolean(backup.cross);
    }
    updateSystem();
    if (backup && backup.colors && typeof backup.colors === "object") {
        for (const key of ["frame-color", "primary-gradient-color", "secondary-gradient-color"]) {
            const color = backup.colors[key];
            if (typeof color !== "string") continue;
            const parts = color.split(",").map(Number);
            if (parts.length === 3 && parts.every(n => Number.isInteger(n) && n >= 0 && n <= 255))
                root.style.setProperty("--" + key, parts.join(","));
        }
    }
}

let BGobj = {};
let assetsArray = {};
let fonts = {};
let systems = {};
let ready = false;
let modalClosing = false;

function decodeResources(parts) {
    if (!Array.isArray(parts) || parts.length !== 3 || parts.some(p => typeof p !== "string" || !p))
        throw new Error("Incomplete resource bundle");
    const unpack = data => JSON.parse(new TextDecoder().decode(
        pako.ungzip(Uint8Array.from(atob(data), c => c.charCodeAt(0)))));
    const [assets, fontData, systemData] = parts.map(unpack);
    if (!assets.win1?.assets || !fontData.Fixedsys?.bold?.info || !systemData.win11)
        throw new Error("Invalid resource bundle");
    return [assets, fontData, systemData];
}

async function downloadResources() {
    modalContent.textContent = loadingAssets;
    const response = await fetch("/resources", { cache: "no-store" });
    if (!response.ok) throw new Error("Resource download failed (HTTP " + response.status + ")");
    if (!response.body || !response.body.getReader) return (await response.text()).split("~");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const chunks = [];
    let received = 0;
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        chunks.push(decoder.decode(value, { stream: true }));
        const progress = iconsLength > 0 ? " / " + (iconsLength / 1048576).toFixed(2) + " MB (" +
            Math.min(100, received / iconsLength * 100).toFixed(2) + "%)" : "";
        modalContent.textContent = loadingAssets.replace("...", "") + ": " +
            (received / 1048576).toFixed(2) + " MB" + progress;
    }
    chunks.push(decoder.decode());
    return chunks.join("").split("~");
}

async function load() {
    generateBtn.disabled = true;
    try {
        let decoded;
        try {
            const cached = await idbKeyval.get("resources-v2");
            if (cached?.version === version) decoded = decodeResources(cached.parts);
        } catch (error) {
            console.warn("Ignoring unavailable or invalid cached assets:", error);
        }
        if (!decoded) {
            const parts = await downloadResources();
            modalContent.textContent = extractingAssets;
            decoded = decodeResources(parts);
            try {
                await idbKeyval.set("resources-v2", { version, parts });
            } catch (error) {
                console.warn("Could not cache assets:", error);
            }
        }
        [assetsArray, fonts, systems] = decoded;
        loadBackup();
        ready = true;
        closeModal();
    } catch (error) {
        console.error(error);
        showModalError(error);
        modalCross.style.display = "none";
        const retry = document.createElement("button");
        retry.textContent = "Retry";
        retry.addEventListener("click", () => location.reload());
        modalContent.append(document.createElement("br"), retry);
    }
}

let sysFontObj = {
    "win1": "Fixedsys",
    "win3": "MSSansSerif",
    "win31": "MSSansSerif",
    "win95": "MSSansSerif",
    "win98": "MSSansSerif",
    "win2k": "Tahoma",
    "winwh": "Tahoma",
    "winxp": "Tahoma",
    "winlh-4093": "Tahoma",
    "winvista": "SegoeUI_9pt",
    "win7": "SegoeUI_9pt",
    "win8": "SegoeUI_9pt",
    "win10": "SegoeUI_9pt",
    "win11": "SegoeUI_9pt"
}

// Regex for multiple CJK fonts.
// Meiryo, the font for Japanese/Chinese on Windows Vista - 8. Also used by Yu Gothic UI on Windows 10 and 11.
const MeiryoRegex = /[\u2190-\u21EA\u2460-\u2935\u2E80-\u9FC6\uF900-\uFA6D\uFE30-\uFE46\uFF01-\uFFEE\u{1B000}\u{1B001}\u{1F100}-\u{1F251}\u{20000}-\u{2A6B2}\u{2F804}-\u{2F9F4}]/u;
// MS UI Gothic, the font for Japanese/Chinese on Windows 95 - Longhorn build 4093.
const MSUIGothicRegex = /[\u2190-\u21EA\u2460-\u2935\u3000-\u9FC6\uF91D-\uFA6D\uFE45-\uFE46\uFF01-\uFFEE\u{1F200}-\u{1F251}\u{20000}-\u{2A6B2}]/u;

// The number before the comma means how many pixels the character should be shifted to the left,
// while the number after the comma means how many pixels need to be added after the character.
const shift = {
    YuGothicUI: {
        "。": "0,3",
        "、": "0,4",
        "！": "-5,0",
        "？": "-3,0",
        "＊": "-2,1",
        "（": "-7,-7",
        "）": "0,8",
        "【": "-1,-1",
        "】": "0,1",
        "「": "-1,-1",
        "」": "0,1",
        "『": "-1,-1",
        "』": "0,1",
        "ら": "1,1",
        "・": "0,1",
        "ソ": "0,1",
        "ン": "0,1",
        "も": "0,1",
        "た": "0,1",
        "シ": "0,1",
        "わ": "0,1",
        "ぇ": "0,1",
        "ェ": "0,1",
        "う": "1,1",
        "ク": "1,0",
        "が": "1,-1",
        "コ": "-1,1",
        "レ": "-1,-1",
        "プ": "0,-1",
        "デ": "0,-1",
        "ト": "-2,2",
        "っ": "1,0",
        "よ": "1,0",
    },
    SegoeUI_9pt: {
        "1": "0,1",
        "2": "0,-1",
        "3": "0,-1",
        "4": "0,-1",
        "6": "0,-1",
        "7": "0,-1",
        "8": "0,-1",
        "9": "0,-1",
        " ": "0,2",
        "j": "2,0",
        "k": "0,-1",
        "K": "0,-1",
        "r": "0,-1",
        "e": "0,-1",
        "\"": "0,-1",
        "#": "0,-1",
        "+": "0,1",
        ",": "0,1",
        "<": "0,2",
        "=": "0,1",
        ">": "0,1",
        "?": "0,-1",
        "M": "0,1",
        "C": "0,-1",
        "Q": "0,-1",
        "R": "0,-1",
        "T": "1,-1",
        "V": "0,-1",
        "W": "0,-1",
        "[": "0,-1",
        "]": "0,1",
        "f": "0,-1",
        "m": "0,1",
        "t": "0,-1",
        "z": "0,-1",
        "y": "1,0",
        "x": "0,-1",
        " ": "0,2",
        "£": "0,-1",
        "¤": "0,-1",
        "Г": "0,-1",
        "г": "0,-1",
        "Д": "0,-1",
        "Ё": "0,-1",
        "К": "0,-2",
        "М": "0,1",
        "Н": "0,1",
        "П": "0,1",
        "Т": "0,-1",
        "Щ": "0,-1",
        "У": "0,-1",
        "Ъ": "0,-1",
        "Э": "0,-1",
        "д": "1,-1",
        "е": "0,-1",
        "ё": "0,-2",
        "ж": "0,-1",
        "и": "0,-1",
        "л": "1,0",
        "з": "0,-1",
        "к": "0,-1",
        "у": "1,-1",
        "т": "1,-1",
        "с": "0,-1",
        "ц": "0,-1",
        "х": "0,-1",
        "ш": "0,1",
        "ю": "0,-1",
        "я": "0,-1"
    },
    EMOJI_8: {},
    EMOJI_10: {},
    EMOJI_11: {},
    Meiryo: {
        "「": "-7,-1",
        "」": "0,6",
        "『": "-7,-1",
        "』": "0,6",
        "【": "-8,-1",
        "】": "0,7",
        "（": "-7,-1",
        "）": "0,7",
        "？": "-3,4",
        "！": "-5,5",
        "。": "-1,7"
    },
    MSGothic: {},
    MSUIGothic: {
        "「": "-1,0",
        "」": "0,1",
        "【": "-1,0",
        "】": "0,1"
    },
    Tahoma: {
        "※": "-2,2"
    },
    MSSansSerif: {}
}

// Calculate the width of a string of text in pixels
function testBitmaps(content, isBold = false, isLarge = false, vgasysr = false) {
    let baseFont = sysFontObj[sys.value];
    if (isLarge) baseFont = "SegoeUI_11pt";
    if (vgasysr) baseFont = "vgasysr";
    if (sys.value === "winxp" && isBold) baseFont = "TrebuchetMS";
    const style = isBold ? "bold" : "regular";
    const chars = _.split(content, "");
    if (sys.value === "win1") return chars.length * 8;
    const infoFor = face => (fonts[face][style] || fonts[face].regular || fonts[face].bold).info;
    const baseInfo = infoFor(baseFont);
    const emojiFont = !isLarge && ({ win8: "EMOJI_8", win10: "EMOJI_10", win11: "EMOJI_11" }[sys.value]);
    let width = 0;
    for (const char of chars) {
        let face = baseFont;
        let key = char.codePointAt(0);
        if (emojiFont && fonts[emojiFont].regular.info[char]) {
            face = emojiFont;
            key = char;
        } else if (!isLarge && MSUIGothicRegex.test(char)) {
            if (["win31", "win3"].includes(sys.value)) face = "MSGothic";
            else if (["win95", "win98", "win2k", "winwh", "winxp", "winlh-4093"].includes(sys.value)) face = "MSUIGothic";
        }
        if (face === baseFont && !isLarge && MeiryoRegex.test(char)) {
            if (["winvista", "win7", "win8"].includes(sys.value)) face = "Meiryo";
            else if (["win10", "win11"].includes(sys.value)) face = "YuGothicUI";
        }
        const info = infoFor(face);
        let glyph = info[key] || info[9633] || info[63] || info[32];
        if (!glyph) {
            face = baseFont;
            glyph = baseInfo[char.codePointAt(0)] || baseInfo[9633] || baseInfo[63] || baseInfo[32];
        }
        if (!glyph) continue;
        let add = ["SegoeUI_11pt", "MSGothic", "EMOJI_10", "EMOJI_11"].includes(face) ? 2 : 1;
        if (["SegoeUI_9pt", "YuGothicUI", "Meiryo", "EMOJI_8"].includes(face)) add = 0;
        const offsets = shift[face]?.[char]?.split(",").map(Number) || [0, 0];
        width += glyph.w + add - offsets[0] + offsets[1];
        if (face === "YuGothicUI") width += glyph.o || 0;
    }
    return width;
}

// The following code is triggered every time the OS value is changed
function updateSystem() {
    const sysname = sys.value;
    let sysInfo = systems[sysname];
    if (!sysInfo) return;

    iconPicker.update(assetsArray, sysname, sys.selectedOptions[0].textContent);

    // If adding the third button is allowed (every OS except for Windows 1.0),
    // enable the input fields for Button 3. If not, do the opposite.
    if (sysInfo.button3Allowed) {
        btn3Elem.disabled = false;
        document.querySelector("#btn3dis-label").classList.remove("disabled-label");
        btn3DisElem.disabled = false;
        document.querySelector("#btn3rec-label").classList.remove("disabled-label");
        btn3RecElem.disabled = false;
    } else {
        btn3Elem.disabled = true;
        document.querySelector("#btn3dis-label").classList.add("disabled-label");
        btn3DisElem.disabled = true;
        document.querySelector("#btn3rec-label").classList.add("disabled-label");
        btn3RecElem.disabled = true;
    }

    // If disabling the cross (X) button is allowed (every OS except for Windows
    // 1.0 and 3.1), enable the checkbox. If not, do the opposite.
    if (sysInfo.cross) {
        document.querySelector(".cross-selector label").classList.remove("disabled-label");
        cross.disabled = false;
    } else {
        document.querySelector(".cross-selector label").classList.add("disabled-label");
        cross.disabled = true;
    }

    // If recoloring the window frame is allowed (only in Windows 1.0 and 8/8.1), enable
    // the color wrapper. If not, do the opposite.
    if (sysInfo.recolor) {
        // Default colors in each of the abovementioned OS'es (encoded in RGB)
        let colors = {
            "win1": "87,87,255",
            "win8": "240,200,105"
        };

        // Setting the default color
        root.style.setProperty("--frame-color", colors[sysname]);

        document.querySelector(".frame-color-wrapper").classList.remove("disabled-color");
        document.querySelector("#frame-color").classList.remove("disabled-color-prev");
    } else {
        document.querySelector(".frame-color-wrapper").classList.add("disabled-color");
        document.querySelector("#frame-color").classList.add("disabled-color-prev");
    }

    // If recoloring the gradient is allowed (only in Windows 95, 98 and 2000), enable
    // the color wrappers. If not, do the opposite.
    if (sysInfo.gradient) {
        // Default colors in each of the abovementioned OS'es (encoded in RGB)
        let colors = {
            "win95": { p: "0,0,128", s: "0,0,128" },
            "win98": { p: "0,0,128", s: "16,132,208" },
            "win2k": { p: "10,36,106", s: "166,202,240" }
        };

        // Setting the default colors
        root.style.setProperty("--primary-gradient-color", colors[sysname].p);
        root.style.setProperty("--secondary-gradient-color", colors[sysname].s);

        document.querySelector(".primary-gradient-color-wrapper").classList.remove("disabled-color");
        document.querySelector("#primary-gradient-color").classList.remove("disabled-color-prev");

        document.querySelector(".secondary-gradient-color-wrapper").classList.remove("disabled-color");
        document.querySelector("#secondary-gradient-color").classList.remove("disabled-color-prev");
    } else {
        document.querySelector(".primary-gradient-color-wrapper").classList.add("disabled-color");
        document.querySelector("#primary-gradient-color").classList.add("disabled-color-prev");

        document.querySelector(".secondary-gradient-color-wrapper").classList.add("disabled-color");
        document.querySelector("#secondary-gradient-color").classList.add("disabled-color-prev");
    }
    syncButtons();
}

function syncButtons(preferred) {
    const allow3 = Boolean(systems[sys.value]?.button3Allowed);
    const groups = [[btn1DisElem, btn1RecElem], [btn2DisElem, btn2RecElem], [btn3DisElem, btn3RecElem]];
    const available = groups.slice(0, allow3 ? 3 : 2);
    const selected = available.find(([dis, rec]) => rec === preferred && rec.checked) ||
        available.find(([dis, rec]) => rec.checked && !dis.checked);
    for (const [dis, rec] of groups) {
        const active = available.some(pair => pair[0] === dis);
        if (!active || (selected && rec !== selected[1])) rec.checked = false;
        if (rec.checked) dis.checked = false;
        dis.disabled = !active || rec.checked;
        rec.disabled = !active || dis.checked || Boolean(selected && rec !== selected[1]);
        document.querySelector('label[for="' + dis.id + '"]').classList.toggle("disabled-label", dis.disabled);
        document.querySelector('label[for="' + rec.id + '"]').classList.toggle("disabled-label", rec.disabled);
    }
}

sys.addEventListener("change", () => { if (ready) { updateSystem(); saveToLocalStorage(); } });
for (const el of [btn1DisElem, btn1RecElem, btn2DisElem, btn2RecElem, btn3DisElem, btn3RecElem]) {
    el.addEventListener("change", () => { if (ready) { syncButtons(el); saveToLocalStorage(); } });
}
for (const el of [icon, titleElem, contentElem, btn1Elem, btn2Elem, btn3Elem, cross]) {
    el.addEventListener("change", saveToLocalStorage);
}

let generateBtn = document.querySelector(".generate");

function showModalError(error) {
    modalCross.style.display = "inline-block";
    modalTitleWrapper.classList.remove("title-warn", "title-success", "title-info");
    modalTitleWrapper.classList.add("title-error");
    modalTitle.textContent = "Error!";
    modalIcon.src = "./svg/warn.svg";
    modalIcon.classList.remove("hourglass");
    modalContent.style.alignItems = "center";
    modalContent.textContent = error.name + ": " + error.message;
}

generateBtn.addEventListener("click", async () => {
    if (!ready || modalClosing || generateBtn.disabled) return;
    generateBtn.disabled = true;
    iconPicker.setEnabled(false);
    modalWrapper.style.display = "flex";
    overlay.style.display = "block";
    modal.style.opacity = 1;
    modalContent.textContent = generating;
    modal.style.translate = "0 0px";
    overlay.style.pointerEvents = "auto";
    overlay.style.opacity = 1;
    document.body.style.overflowY = "hidden";

    try {
        await new Promise(resolve => setTimeout(resolve, 5));
        const start = performance.now();
        await createError(sys.value, titleElem.value, contentElem.value, Number(icon.value),
            { name: btn1Elem.value, disabled: btn1DisElem.checked, rec: btn1RecElem.checked },
            { name: btn2Elem.value, disabled: btn2DisElem.checked, rec: btn2RecElem.checked },
            { name: btn3Elem.disabled ? "" : btn3Elem.value, disabled: btn3DisElem.checked, rec: btn3RecElem.checked },
            !cross.disabled && cross.checked,
            "rgb(" + getComputedStyle(root).getPropertyValue("--frame-color") + ")",
            "rgb(" + getComputedStyle(root).getPropertyValue("--primary-gradient-color") + ")",
            "rgb(" + getComputedStyle(root).getPropertyValue("--secondary-gradient-color") + ")");
        if (sys.value === "winlh-4093") {
            errorCanvas.getContext("2d").drawImage(document.querySelector("#test-canvas"), 0, 0);
        }
        const data = errorCanvas.toDataURL("image/png");
        if (data === "data:,") throw new Error("The generated image exceeds the browser's canvas limits");
        const img = new Image();
        img.src = data;
        const time = document.createElement("small");
        time.style.opacity = ".5";
        time.textContent = tookTime.replace("{{ms}}", (performance.now() - start).toFixed(1));
        modalContent.replaceChildren(img, time);
        modalCross.style.display = "inline-block";
        modalTitleWrapper.classList.add("title-success");
        modalTitleWrapper.classList.remove("title-warn");
        modalTitle.textContent = done;
        modalIcon.src = checkB64;
        modalIcon.classList.remove("hourglass");
        modalContent.style.alignItems = "center";
    } catch (error) {
        console.error(error);
        showModalError(error);
    }
});

function closeModal() {
    if (modalClosing) return;
    modalClosing = true;
    modalCross.style.display = "none";
    modal.style.translate = "0 -32px";
    modal.style.opacity = 0;

    overlay.style.opacity = 0;
    overlay.style.pointerEvents = "none";
    document.querySelector("body").style.overflowY = "visible";

    setTimeout(() => {
        modalWrapper.style.display = "none";

        modalTitleWrapper.classList.remove("title-info");
        modalTitleWrapper.classList.remove("title-success");
        modalTitleWrapper.classList.remove("title-error");
        modalTitleWrapper.classList.add("title-warn");
        modalTitle.innerHTML = pleaseWait;
        modalIcon.src = "./svg/hourglass.svg";
        modalIcon.classList.add("hourglass");
        modalContent.style.alignItems = "left";
        modalCross.style.display = "none";

        overlay.style.display = "none";
        modalClosing = false;
        generateBtn.disabled = !ready;
        iconPicker.setEnabled(ready);
    }, 375);
}

// Allowing to close the modal window (the one that contains
// the generated error) by simply clicking the cross button.
modalCross.addEventListener("click", closeModal);

// This event listener allows to close the modal window by
// hitting the Esc key.
document.addEventListener("keydown", (e) => {

    // We have to make sure that the modal window is allowed
    // to be closed (because there are some cases where it's
    // not, such as downloading assets).
    const nullishModalCross = ["", "none"].includes(modalCross.style.display) ? true : false;
    if (e.code == "Escape" && !nullishModalCross) {
        closeModal();
    }
})

// Color picker handlers (frame, primary gradient and secondary gradient colors)
let colorPickers = document.querySelectorAll(".color-prev");
for (let colorPicker of colorPickers) {
    colorPicker.addEventListener("click", (e) => {
        // If the color picker is disabled, we don't want it to do anything when clicking
        if (!ready || modalClosing || modalWrapper.style.display === "flex" || e.target.classList.contains("disabled-color-prev")) return;
        iconPicker.setEnabled(false);

        modalWrapper.style.display = "flex";
        overlay.style.display = "block";

        setTimeout(() => {
            let rgb = getComputedStyle(root).getPropertyValue(`--${e.target.id}`).replaceAll(" ", "").split(",");

            let rHex = Number(rgb[0]).toString(16).length == 1 ? `0${Number(rgb[0]).toString(16)}` : Number(rgb[0]).toString(16);
            let gHex = Number(rgb[1]).toString(16).length == 1 ? `0${Number(rgb[1]).toString(16)}` : Number(rgb[1]).toString(16);
            let bHex = Number(rgb[2]).toString(16).length == 1 ? `0${Number(rgb[2]).toString(16)}` : Number(rgb[2]).toString(16);

            modal.style.opacity = 1;
            modalContent.innerHTML = `<div class="color-input-wrapper">
<div class="color-picker-rgb-inputs">
<div class="color-picker-input-wrapper color-picker-r"><span>R</span>
<input type="number" id="${e.target.id}-r" value="${rgb[0]}">
</div>
<div class="color-picker-input-wrapper color-picker-g"><span>G</span>
<input type="number" id="${e.target.id}-g" value="${rgb[1]}">
</div>
<div class="color-picker-input-wrapper color-picker-b"><span>B</span>
<input type="number" id="${e.target.id}-b" value="${rgb[2]}">
</div>
</div>
<div class="color-picker-hex">
<span>HEX:</span>
<input type="text" id="${e.target.id}-hex" value="${rHex}${gHex}${bHex}">
</div>
<div class="color-picker-prev ${e.target.id}-hp"></div>
</div>`;
            modal.style.translate = "0 0px";

            overlay.style.pointerEvents = "auto";
            overlay.style.opacity = 1;
            document.querySelector("body").style.overflowY = "hidden";

            let rElem = document.querySelector(`#${e.target.id}-r`);
            let gElem = document.querySelector(`#${e.target.id}-g`);
            let bElem = document.querySelector(`#${e.target.id}-b`);

            let hexElem = document.querySelector(`#${e.target.id}-hex`);

            // Parsing HEX
            hexElem.addEventListener("input", (evt) => {
                let value = evt.target.value;

                // If any of the characters don't match this regex (i.e.
                // can't be used for writing HEX color code), remove those.
                const hexRegex = /[^0-9a-fA-F]/g;
                value = value.replace(hexRegex, "");
                evt.target.value = value;

                // Converting HEX to RGB
                if (value.length == 6) {
                    let rHex = value.slice(0, 2);
                    let gHex = value.slice(2, 4);
                    let bHex = value.slice(4, 6);

                    rElem.value = parseInt(rHex, 16);
                    gElem.value = parseInt(gHex, 16);
                    bElem.value = parseInt(bHex, 16);

                    root.style.setProperty(`--${e.target.id}`, `${parseInt(rHex, 16)}, ${parseInt(gHex, 16)}, ${parseInt(bHex, 16)}`);
                    saveToLocalStorage();
                } else if (value.length > 6) {
                    evt.target.value = value.slice(0, 6);
                }
            })

            // Converting RGB to HEX
            for (let cElem of [rElem, gElem, bElem]) {
                cElem.addEventListener("input", (evt) => {
                    evt.target.value = Math.max(0, Math.min(255, Math.trunc(Number(evt.target.value)) || 0));
                    let rHex = Number(rElem.value).toString(16).length == 1 ? `0${Number(rElem.value).toString(16)}` : Number(rElem.value).toString(16);
                    let gHex = Number(gElem.value).toString(16).length == 1 ? `0${Number(gElem.value).toString(16)}` : Number(gElem.value).toString(16);
                    let bHex = Number(bElem.value).toString(16).length == 1 ? `0${Number(bElem.value).toString(16)}` : Number(bElem.value).toString(16);
                    hexElem.value = rHex + gHex + bHex;
                    root.style.setProperty(`--${e.target.id}`, `${rElem.value ? rElem.value : "0"}, ${gElem.value ? gElem.value : "0"}, ${bElem.value ? bElem.value : "0"}`);
                    saveToLocalStorage();
                })
            }
        }, 5);

        modalCross.style.display = "inline-block";
        modalTitleWrapper.classList.add("title-info");
        modalTitleWrapper.classList.remove("title-warn");
        modalTitle.innerHTML = colorPickerStr;
        modalIcon.src = "./svg/i.svg";
        modalIcon.classList.remove("hourglass");
        modalContent.style.alignItems = "center";
    })
}

const iconPicker = new WinerrIconPicker({
    value: icon,
    trigger: document.querySelector("#icon-picker-open"),
    preview: document.querySelector("#icon-preview"),
    currentId: document.querySelector("#icon-current-id"),
    dialog: document.querySelector("#icon-picker"),
    grid: document.querySelector("#icon-picker-grid"),
    status: document.querySelector("#icon-picker-status"),
    systemLabel: document.querySelector("#icon-picker-system"),
    closeButton: document.querySelector("#icon-picker-close"),
    onSelect: saveToLocalStorage
});
load();
