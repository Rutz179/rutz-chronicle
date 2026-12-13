/* Online settings window: GitHub repository, token and Cloudflare site, kept out of Foundry's settings list. */
import { MOD, t, esc, getSetting, setSetting } from "../constants.js";
import { rememberConn, openTransfer } from "../profile.js";

const { ApplicationV2 } = foundry.applications.api;

export const ONLINE_SECTIONS = [
  { title: "Online.GitHub", keys: ["repo", "branch", "token"] },
  { title: "Online.Cloudflare", keys: ["cfName", "siteUrl"] }
];
export const ONLINE_KEYS = ONLINE_SECTIONS.flatMap((s) => s.keys);

/** Name and hint of a registered setting, translated now (they were registered as lang keys at init). */
export function settingText(key) {
  const cfg = game.settings.settings?.get?.(`${MOD}.${key}`) ?? {};
  const loc = (k) => (k ? game.i18n.localize(k) : "");
  return { name: loc(cfg.name) || key, hint: loc(cfg.hint) };
}

export function onlineFormHtml(values) {
  const field = (k) => {
    const { name, hint } = settingText(k);
    const type = k === "token" ? "password" : "text";
    return `<div class="form-group">
        <label for="rutz-chr-on-${k}">${esc(name)}</label>
        <div class="form-fields"><input id="rutz-chr-on-${k}" type="${type}" name="${k}" value="${esc(values[k] ?? "")}" autocomplete="off" spellcheck="false"></div>
        ${hint ? `<p class="hint">${esc(hint)}</p>` : ""}
      </div>`;
  };
  return `<p class="hint">${esc(t("Online.Intro"))}</p>
    <div class="rutz-chr-online-tools">
      <button type="button" data-action="guide"><i class="fa-solid fa-signs-post"></i> ${esc(t("Guide.Title"))}</button>
      <button type="button" data-action="transfer"><i class="fa-solid fa-right-left"></i> ${esc(t("Transfer.Title"))}</button>
    </div>
    <div class="rutz-chr-online-scroll">
      ${ONLINE_SECTIONS.map((s) => `<hr><h3>${esc(t(s.title))}</h3>${s.keys.map(field).join("")}`).join("")}
    </div>
    <footer class="form-footer"><button type="submit"><i class="fa-solid fa-floppy-disk"></i> ${esc(t("Online.Save"))}</button></footer>`;
}

/** Values typed into the form, trimmed; only the online keys. */
export function readForm(form) {
  const out = {};
  for (const k of ONLINE_KEYS) {
    const el = form?.elements?.[k];
    if (el && typeof el.value === "string") out[k] = el.value.trim();
  }
  if (out.branch === "") out.branch = "main";
  return out;
}

export class OnlineApp extends ApplicationV2 {
  static #instance = null;

  static open() {
    if (!game.user.isGM) return ui.notifications.warn(t("Errors.GMOnly"));
    this.#instance ??= new OnlineApp();
    this.#instance.render({ force: true });
    return this.#instance;
  }

  static DEFAULT_OPTIONS = {
    id: "rutz-chronicle-online",
    classes: ["rutz-chr-online"],
    tag: "form",
    window: { title: "RUTZCHR.Online.Title", icon: "fa-solid fa-cloud", resizable: true },
    position: { width: 520, height: "auto" },
    form: { handler: OnlineApp.onSubmit, closeOnSubmit: true },
    actions: {
      guide: () => game.modules.get(MOD)?.api?.guide(),
      transfer: () => openTransfer()
    }
  };

  async _renderHTML() {
    const values = Object.fromEntries(ONLINE_KEYS.map((k) => [k, getSetting(k)]));
    const div = document.createElement("div");
    div.className = "rutz-chr-online-body";
    div.innerHTML = onlineFormHtml(values);
    return div;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  static async onSubmit(_event, form) {
    const vals = readForm(form);
    for (const [k, v] of Object.entries(vals)) if (getSetting(k) !== v) await setSetting(k, v);
    await rememberConn();
    ui.notifications.info(t("Online.Saved"));
    foundry.applications.instances?.get?.("rutz-chronicle-export")?.render?.();
  }
}

/** Settings-menu entry: opens the shared online window. */
export class OnlineMenu extends ApplicationV2 {
  render() { OnlineApp.open(); return this; }
}
