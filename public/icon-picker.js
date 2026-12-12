// Use the very same atlas that createError uses for the selected Windows version.
function getIconAtlasName(system) {
    return system === "win3" ? "win31" : system === "winvista" ? "win7" : system;
}

function listIconIds(atlas) {
    return Object.keys(atlas?.assets || {})
        .filter(key => /^i-[1-9]\d*$/.test(key))
        .map(key => Number(key.slice(2)))
        .filter(Number.isSafeInteger)
        .sort((a, b) => a - b);
}

function normalizeIconId(ids, value) {
    if (!ids.length) return null;
    const requested = Math.trunc(Number(value));
    if (!Number.isFinite(requested)) return ids[0];
    return ids.reduce((best, id) =>
        Math.abs(id - requested) < Math.abs(best - requested) ? id : best);
}

function paintIcon(canvas, image, sprite) {
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!sprite || !sprite.w || !sprite.h) return;
    const scale = Math.min(1, canvas.width / sprite.w, canvas.height / sprite.h);
    const w = Math.max(1, Math.round(sprite.w * scale));
    const h = Math.max(1, Math.round(sprite.h * scale));
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(image, sprite.x, sprite.y, sprite.w, sprite.h,
        Math.floor((canvas.width - w) / 2), Math.floor((canvas.height - h) / 2), w, h);
}

class WinerrIconPicker {
    constructor(elements) {
        Object.assign(this, elements);
        this.ids = [];
        this.atlas = null;
        this.imageAtlas = null;
        this.imagePromise = null;
        this.openRequest = 0;
        this.enabled = false;

        this.trigger.addEventListener("click", () => this.open());
        this.closeButton.addEventListener("click", () => this.dialog.close());
        this.dialog.addEventListener("close", () => {
            if (this.dialog.open) return;
            this.openRequest++;
            this.grid.replaceChildren();
        });
        this.dialog.addEventListener("click", event => {
            if (event.target !== this.dialog) return;
            const rect = this.dialog.getBoundingClientRect();
            if (event.clientX < rect.left || event.clientX > rect.right ||
                event.clientY < rect.top || event.clientY > rect.bottom) this.dialog.close();
        });
        this.grid.addEventListener("keydown", event => this.navigate(event));
    }

    setEnabled(enabled) {
        this.enabled = enabled;
        this.trigger.disabled = !enabled || !this.ids.length;
    }

    update(assets, system, label) {
        if (this.dialog.open) this.dialog.close();
        this.atlas = assets[getIconAtlasName(system)];
        this.ids = listIconIds(this.atlas);
        this.systemLabel.textContent = label;
        this.setEnabled(this.enabled);
        if (!this.ids.length) {
            this.currentId.textContent = "—";
            this.preview.getContext("2d").clearRect(0, 0, this.preview.width, this.preview.height);
            return;
        }
        this.value.value = String(normalizeIconId(this.ids, this.value.value));
        this.updatePreview();
    }

    getImage(atlas) {
        if (this.imageAtlas !== atlas || !this.imagePromise) {
            this.imageAtlas = atlas;
            this.imagePromise = new Promise((resolve, reject) => {
                if (!atlas?.src) {
                    reject(new Error("Missing icon atlas"));
                    return;
                }
                const image = new Image();
                image.onload = () => resolve(image);
                image.onerror = () => reject(new Error("Could not decode icon atlas"));
                image.src = "data:image/png;base64," + atlas.src;
            }).catch(error => {
                if (this.imageAtlas === atlas) this.imagePromise = null;
                throw error;
            });
        }
        return this.imagePromise;
    }

    async updatePreview() {
        const atlas = this.atlas;
        const id = this.value.value;
        this.currentId.textContent = "#" + id;
        this.trigger.removeAttribute("title");
        this.preview.getContext("2d").clearRect(0, 0, this.preview.width, this.preview.height);
        try {
            const image = await this.getImage(atlas);
            if (atlas !== this.atlas || id !== this.value.value) return;
            paintIcon(this.preview, image, atlas.assets["i-" + id]);
        } catch (error) {
            if (atlas === this.atlas && id === this.value.value) {
                this.trigger.title = this.dialog.dataset.error;
            }
            console.warn("Could not display icon preview:", error);
        }
    }

    async open() {
        if (this.trigger.disabled || this.dialog.open || !this.ids.length) return;
        const atlas = this.atlas;
        const ids = this.ids;
        const request = ++this.openRequest;
        this.grid.replaceChildren();
        this.status.textContent = this.dialog.dataset.loading;
        this.status.hidden = false;
        this.dialog.showModal();

        try {
            const image = await this.getImage(atlas);
            if (!this.dialog.open || this.openRequest !== request || atlas !== this.atlas) return;
            const fragment = document.createDocumentFragment();
            let selected;
            for (const id of ids) {
                const button = document.createElement("button");
                button.type = "button";
                button.className = "icon-choice";
                button.dataset.iconId = String(id);
                const isSelected = Number(this.value.value) === id;
                button.setAttribute("aria-label", this.dialog.dataset.iconLabel + " " + id);
                button.setAttribute("aria-pressed", String(isSelected));
                button.title = this.dialog.dataset.iconLabel + " " + id;
                button.tabIndex = isSelected ? 0 : -1;
                const art = document.createElement("span");
                art.className = "icon-art";
                const canvas = document.createElement("canvas");
                canvas.width = canvas.height = 40;
                canvas.setAttribute("aria-hidden", "true");
                paintIcon(canvas, image, atlas.assets["i-" + id]);
                art.append(canvas);
                const caption = document.createElement("span");
                caption.className = "icon-choice-id";
                caption.textContent = "#" + id;
                button.append(art, caption);
                button.addEventListener("click", () => {
                    if (this.atlas !== atlas) return;
                    this.value.value = String(id);
                    this.updatePreview();
                    this.onSelect();
                    this.dialog.close();
                });
                fragment.append(button);
                if (isSelected) selected = button;
            }
            this.grid.append(fragment);
            this.status.hidden = true;
            const target = selected || this.grid.firstElementChild;
            if (target) {
                target.tabIndex = 0;
                target.focus({ preventScroll: true });
                target.scrollIntoView({ block: "nearest", inline: "nearest" });
            }
        } catch (error) {
            if (this.dialog.open && this.openRequest === request) {
                this.status.textContent = this.dialog.dataset.error;
                this.status.hidden = false;
            }
            console.error("Could not load icon picker:", error);
        }
    }

    navigate(event) {
        const buttons = Array.from(this.grid.children);
        const index = buttons.indexOf(event.target);
        if (index < 0) return;
        const columns = getComputedStyle(this.grid).gridTemplateColumns.split(/\s+/).length || 1;
        const targets = {
            ArrowLeft: index - 1,
            ArrowRight: index + 1,
            ArrowUp: index - columns,
            ArrowDown: index + columns,
            Home: 0,
            End: buttons.length - 1
        };
        if (!Object.hasOwn(targets, event.key)) return;
        event.preventDefault();
        const next = buttons[Math.max(0, Math.min(buttons.length - 1, targets[event.key]))];
        event.target.tabIndex = -1;
        next.tabIndex = 0;
        next.focus();
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = { getIconAtlasName, listIconIds, normalizeIconId, paintIcon, WinerrIconPicker };
}
