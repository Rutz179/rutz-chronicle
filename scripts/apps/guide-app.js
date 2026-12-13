import { MOD } from "../constants.js";

const { ApplicationV2 } = foundry.applications.api;
const LANGS = [["ko", "한국어"], ["en", "English"], ["ja", "日本語"]];
const L = (k) => game.i18n.localize(`RUTZCHR.Guide.${k}`);

/** Setup guide (GitHub + Cloudflare). Text lives in guide/<lang>.html. */
export class GuideApp extends ApplicationV2 {
  static #instance = null;

  static open(lang) {
    this.#instance ??= new GuideApp();
    if (lang) this.#instance.lang = lang;
    this.#instance.render({ force: true });
    return this.#instance;
  }

  constructor(options = {}) {
    super(options);
    const cur = game.i18n.lang;
    this.lang = LANGS.some(([k]) => k === cur) ? cur : "en";
    this.cache = {};
  }

  static DEFAULT_OPTIONS = {
    id: "rutz-chronicle-guide",
    classes: ["rutz-chr-guide-app"],
    tag: "div",
    window: { title: "RUTZCHR.Guide.Title", icon: "fa-solid fa-signs-post", resizable: true },
    position: { width: 760, height: 720 },
    actions: { lang: GuideApp.onLang, settings: GuideApp.onSettings, exporter: GuideApp.onExporter }
  };

  async text(lang) {
    if (this.cache[lang]) return this.cache[lang];
    const res = await fetch(`modules/${MOD}/guide/${lang}.html`);
    if (!res.ok) throw new Error(String(res.status));
    return (this.cache[lang] = await res.text());
  }

  async _renderHTML() {
    let body;
    try { body = await this.text(this.lang); } catch { body = `<p>${L("LoadError")}</p>`; }
    const div = document.createElement("div");
    div.className = "rutz-chr-guide";
    div.innerHTML = `
      <nav class="langs">${LANGS.map(([k, n]) => `<a data-action="lang" data-lang="${k}" class="${k === this.lang ? "active" : ""}" lang="${k}">${n}</a>`).join("")}</nav>
      <article class="guide-body" lang="${this.lang}">${body}</article>
      <footer class="guide-foot">
        <button type="button" data-action="settings"><i class="fa-solid fa-cloud"></i> ${L("OpenSettings")}</button>
        <button type="button" data-action="exporter"><i class="fa-solid fa-book-open"></i> ${L("OpenExport")}</button>
      </footer>`;
    return div;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  _onRender() {
    for (const a of this.element.querySelectorAll(".guide-body a[href]")) {
      a.target = "_blank";
      a.rel = "noopener";
    }
  }

  static onLang(_ev, target) {
    if (target.dataset.lang === this.lang) return;
    this.lang = target.dataset.lang;
    this.render();
  }

  static onSettings() {
    game.modules.get(MOD)?.api?.online();
  }

  static onExporter() {
    game.modules.get(MOD)?.api?.open();
  }
}
