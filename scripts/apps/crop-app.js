import { MOD, esc } from "../constants.js";
import { loadImage, cropFor, defaultCrop, cropRect } from "../images.js";

const { ApplicationV2 } = foundry.applications.api;
const VIEW = 240;

export class CropApp extends ApplicationV2 {
  constructor({ cand, name, resolve }) {
    super({});
    this.cand = cand;
    this.speakerName = name;
    this._resolve = resolve;
    this.crop = null;
    this._done = false;
  }

  static DEFAULT_OPTIONS = {
    classes: ["rutz-chr-crop"],
    tag: "div",
    window: { title: "RUTZCHR.Crop.Title", icon: "fa-solid fa-crop-simple" },
    position: { width: 300, height: "auto" },
    actions: { save: CropApp.onSave, reset: CropApp.onReset }
  };

  static prompt(cand, name) {
    return new Promise((resolve) => new CropApp({ cand, name, resolve }).render({ force: true }));
  }

  async _renderHTML() {
    const L = (k) => game.i18n.localize(`RUTZCHR.Crop.${k}`);
    const div = document.createElement("div");
    div.className = "rutz-chr-crop-body";
    div.innerHTML = `
      <div class="crop-name">${esc(this.speakerName)}</div>
      <canvas class="crop-canvas" width="${VIEW}" height="${VIEW}"></canvas>
      <input class="crop-zoom" type="range" min="0.15" max="1" step="0.01">
      <p class="hint">${L("Hint")}</p>
      <footer class="crop-buttons">
        <button type="button" data-action="reset"><i class="fa-solid fa-rotate-left"></i> ${L("Reset")}</button>
        <button type="button" data-action="save" class="bright"><i class="fa-solid fa-check"></i> ${L("Save")}</button>
      </footer>`;
    return div;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  async _onRender() {
    const el = this.element;
    this.canvas = el.querySelector(".crop-canvas");
    this.zoom = el.querySelector(".crop-zoom");
    this.img = await loadImage(this.cand.src);
    if (!this.img) {
      ui.notifications.warn(game.i18n.localize("RUTZCHR.Errors.ImageLoad"));
      return this.close();
    }
    const { naturalWidth: w, naturalHeight: h } = this.img;
    this.crop ??= { ...cropFor(this.cand.src, w, h, this.cand.mode, this.cand.scale) };
    this.zoom.value = String(this.crop.z);
    this.draw();

    let drag = null;
    this.canvas.addEventListener("pointerdown", (ev) => {
      drag = { x: ev.clientX, y: ev.clientY, cx: this.crop.cx, cy: this.crop.cy };
      this.canvas.setPointerCapture(ev.pointerId);
    });
    this.canvas.addEventListener("pointermove", (ev) => {
      if (!drag) return;
      const { side } = cropRect(w, h, this.crop);
      const k = side / VIEW;
      this.crop.cx = Math.max(0, Math.min(1, drag.cx - ((ev.clientX - drag.x) * k) / w));
      this.crop.cy = Math.max(0, Math.min(1, drag.cy - ((ev.clientY - drag.y) * k) / h));
      this.draw();
    });
    const end = () => { drag = null; };
    this.canvas.addEventListener("pointerup", end);
    this.canvas.addEventListener("pointercancel", end);
    this.canvas.addEventListener("wheel", (ev) => {
      ev.preventDefault();
      this.crop.z = Math.max(0.15, Math.min(1, this.crop.z * (1 + ev.deltaY * 0.001)));
      this.zoom.value = String(this.crop.z);
      this.draw();
    }, { passive: false });
    this.zoom.addEventListener("input", () => { this.crop.z = Number(this.zoom.value); this.draw(); });
  }

  draw() {
    const ctx = this.canvas.getContext("2d");
    const { naturalWidth: w, naturalHeight: h } = this.img;
    const r = cropRect(w, h, this.crop);
    // keep the stored centre consistent with clamping
    this.crop.cx = (r.sx + r.side / 2) / w;
    this.crop.cy = (r.sy + r.side / 2) / h;
    ctx.clearRect(0, 0, VIEW, VIEW);
    ctx.drawImage(this.img, r.sx, r.sy, r.side, r.side, 0, 0, VIEW, VIEW);
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.beginPath();
    ctx.rect(0, 0, VIEW, VIEW);
    ctx.arc(VIEW / 2, VIEW / 2, VIEW / 2 - 2, 0, Math.PI * 2, true);
    ctx.fill("evenodd");
    ctx.restore();
  }

  static onReset() {
    const { naturalWidth: w, naturalHeight: h } = this.img;
    this.crop = { ...defaultCrop(w, h, this.cand.mode, this.cand.scale) };
    this.zoom.value = String(this.crop.z);
    this.draw();
  }

  static async onSave() {
    const crops = foundry.utils.deepClone(game.settings.get(MOD, "crops") ?? {});
    crops[this.cand.src] = { cx: +this.crop.cx.toFixed(4), cy: +this.crop.cy.toFixed(4), z: +this.crop.z.toFixed(4) };
    await game.settings.set(MOD, "crops", crops);
    this._done = true;
    this._resolve({ ...this.crop });
    this.close();
  }

  async close(options) {
    if (!this._done) { this._done = true; this._resolve(null); }
    return super.close(options);
  }
}
