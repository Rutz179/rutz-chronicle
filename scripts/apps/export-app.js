import { MOD, t, esc, getSetting, setSetting, campaignIdFrom, localDate } from "../constants.js";
import { SessionBuilder } from "../collect.js";
import { parseTxtLog, parseTxtName, collectLegacy, importMappings } from "../legacy.js";
import { renderAvatar, guessMode, forgetRendered } from "../images.js";
import { publishSession, buildStandalone } from "../publish.js";
import { CropApp } from "./crop-app.js";
import { GuideApp } from "./guide-app.js";
import { rememberConn } from "../profile.js";
import { readHistory, addExport, exportEntry, nextNumber, historyLines, lastCampaignId } from "../history.js";

const { ApplicationV2 } = foundry.applications.api;

const pad3 = (n) => String(n).padStart(3, "0");
const dtLocal = (ts) => {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const initials = (n) => String(n ?? "?").replace(/\(.*\)/, "").trim().slice(0, 2) || "?";
const saveFile = (data, type, name) => (foundry.utils.saveDataToFile ?? globalThis.saveDataToFile)(data, type, name);
const FilePickerCls = () => foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;

export class ExportApp extends ApplicationV2 {
  static #instance = null;

  static open() {
    if (!game.user.isGM) return ui.notifications.warn(t("Errors.GMOnly"));
    this.#instance ??= new ExportApp();
    this.#instance.render({ force: true });
    return this.#instance;
  }

  constructor(options = {}) {
    super(options);
    const lastNo = getSetting("lastSessionNo") || 0;
    // The campaign last exported from this world (one world can hold a campaign under another name); before any is remembered, the newest export's.
    const lastId = getSetting("campaignId") || lastCampaignId(readHistory(getSetting("history")));
    const name = getSetting("campaignName") || lastId || game.world.title;
    this.st = {
      tab: "live",
      campaignName: name,
      campaignId: lastId || campaignIdFrom(name, game.world.id),
      no: nextNumber(readHistory(getSetting("history")), lastNo + 1),
      title: "",
      date: "",
      summary: "",
      range: getSetting("lastExport") ? "since" : "all",
      from: dtLocal(getSetting("lastExport") || Date.now() - 6 * 3600e3),
      to: dtLocal(Date.now() + 60e3),
      legacyFile: "",
      legacyEntries: null,
      deleteAfter: false,
      busy: false,
      status: "",
      lastLink: ""
    };
    this.builder = null;
  }

  static DEFAULT_OPTIONS = {
    id: "rutz-chronicle-export",
    classes: ["rutz-chr-app"],
    tag: "div",
    window: { title: "RUTZCHR.Title", icon: "fa-solid fa-book-open", resizable: true },
    position: { width: 700, height: "auto" },
    actions: {
      switchTab: ExportApp.onTab,
      analyze: ExportApp.onAnalyze,
      pickImage: ExportApp.onPickImage,
      crop: ExportApp.onCrop,
      resetImage: ExportApp.onResetImage,
      saveHtml: ExportApp.onSaveHtml,
      publish: ExportApp.onPublish,
      pickTxt: ExportApp.onPickTxt,
      loadMappings: ExportApp.onLoadMappings,
      guide: ExportApp.onGuide
    }
  };

  /* ---------- data ---------- */

  selectedMessages() {
    const s = this.st;
    const all = game.messages.contents.slice().sort((a, b) => a.timestamp - b.timestamp);
    if (s.range === "since") { const since = getSetting("lastExport") || 0; return all.filter((m) => m.timestamp > since); }
    if (s.range === "range") {
      const from = new Date(s.from).getTime(), to = new Date(s.to).getTime();
      return all.filter((m) => m.timestamp >= from && m.timestamp <= to);
    }
    return all;
  }

  meta() {
    const s = this.st;
    const no = Number(s.no) || 0;
    const date = s.date || "";
    return {
      campaignName: s.campaignName.trim() || game.world.title,
      campaignId: (s.campaignId.trim() || campaignIdFrom(s.campaignName, game.world.id)).toLowerCase(),
      no: no || null,
      title: s.title.trim(),
      date,
      summary: s.summary.trim(),
      sessionId: no ? `s${pad3(no)}` : `d${(date || localDate(Date.now())).replace(/-/g, "")}`,
      legacy: s.tab === "legacy"
    };
  }

  invalidate() { this.builder = null; }

  /** Adds one export to the "history" setting; never stops the export itself. */
  async remember(session, via) {
    try {
      await setSetting("history", { list: addExport(readHistory(getSetting("history")), exportEntry(session, via)) });
    } catch (err) {
      console.warn(`${MOD} | history`, err);
    }
  }

  historyHtml() {
    const lines = historyLines(readHistory(getSetting("history")), getSetting("lastExport"), game.i18n.lang);
    if (!lines.length) return "";
    const li = (h) => {
      if (h.only) return `<li><i class="fa-solid fa-clock-rotate-left"></i><span class="d">${esc(t("History.Last", { date: h.date }))}</span></li>`;
      const how = t(h.via === "html" ? "SaveHtml" : "Publish");
      const icon = h.via === "html" ? "fa-file-code" : "fa-cloud-arrow-up";
      return `<li data-tooltip="${esc([how, h.title].filter(Boolean).join(" · "))}"><i class="fa-solid ${icon}" aria-label="${esc(how)}"></i>`
        + `<span class="d">${esc(h.date)}</span>${h.no ? `<span class="n">${esc(h.no)}</span>` : ""}`
        + `${h.title ? `<span class="tt">${esc(h.title)}</span>` : ""}<span class="f">${esc(h.file)}</span></li>`;
    };
    return `<ul class="rutz-chr-hist" aria-label="${esc(t("History.Label"))}">${lines.map(li).join("")}</ul>`;
  }

  setStatus(msg) {
    this.st.status = msg;
    const el = this.element?.querySelector(".rutz-chr-status");
    if (el) el.textContent = msg;
  }

  /* ---------- render ---------- */

  async _renderHTML() {
    const s = this.st;
    const L = (k, d) => t(k, d);
    const div = document.createElement("div");
    div.className = "rutz-chr-body";
    const live = s.tab === "live";

    let rangeHtml = "";
    if (live) {
      const all = game.messages.size;
      const since = getSetting("lastExport") || 0;
      const nSince = game.messages.contents.filter((m) => m.timestamp > since).length;
      const nRange = s.range === "range" ? this.selectedMessages().length : null;
      const radio = (v, label) => `<label class="radio"><input type="radio" name="range" value="${v}" ${s.range === v ? "checked" : ""}> ${label}</label>`;
      rangeHtml = `
        <div class="row"><span class="lbl">${L("Range.Label")}</span>
          <div class="ranges">
            ${radio("since", L("Range.Since", { n: nSince }))}
            ${radio("all", L("Range.All", { n: all }))}
            ${radio("range", L("Range.Custom"))}
            <span class="custom ${s.range === "range" ? "" : "dim"}">
              <input type="datetime-local" name="from" value="${s.from}"> ~ <input type="datetime-local" name="to" value="${s.to}">
              ${nRange !== null ? `<b>${L("Range.Count", { n: nRange })}</b>` : ""}
            </span>
          </div>
        </div>`;
    } else {
      rangeHtml = `
        <div class="row"><span class="lbl">${L("Legacy.File")}</span>
          <div class="legacy">
            <button type="button" data-action="pickTxt"><i class="fa-solid fa-file-lines"></i> ${L("Legacy.Pick")}</button>
            <span class="file">${s.legacyFile ? `${esc(s.legacyFile)} · ${L("Range.Count", { n: s.legacyEntries?.length ?? 0 })}` : ""}</span>
            <button type="button" data-action="loadMappings" data-tooltip="${esc(L("Legacy.MappingsHint"))}"><i class="fa-solid fa-file-import"></i> ${L("Legacy.Mappings")}</button>
          </div>
        </div>
        <p class="hint">${L("Legacy.Hint")}</p>`;
    }

    let speakers = "";
    if (this.builder) {
      const list = [...this.builder.speakers.values()].sort((a, b) => (a.t === "pc" ? -1 : 0) - (b.t === "pc" ? -1 : 0) || a.n.localeCompare(b.n));
      const missing = list.filter((sp) => !sp.avatar).length;
      speakers = `
        <h3 class="sec">${L("Speakers.Title", { n: list.length })}${missing ? ` <span class="warn">${L("Speakers.Missing", { n: missing })}</span>` : ""}</h3>
        <div class="speakers">
          ${list.map((sp) => `
            <div class="sp ${sp.avatar ? "" : "none"}" data-key="${sp.key}">
              ${sp.avatar ? `<img src="${sp.avatar.url}" alt="">` : `<span class="ini">${esc(initials(sp.n))}</span>`}
              <div class="meta"><div class="nm" title="${esc(sp.n)}">${esc(sp.n)}</div>
                <div class="src">${esc(L(`Source.${sp.missing ? "missing" : sp.from || "none"}`))}</div></div>
              <div class="btns">
                <a data-action="pickImage" data-key="${sp.key}" data-tooltip="${esc(L("Speakers.Pick"))}"><i class="fa-solid fa-image"></i></a>
                ${sp.avatar ? `<a data-action="crop" data-key="${sp.key}" data-tooltip="${esc(L("Speakers.Crop"))}"><i class="fa-solid fa-crop-simple"></i></a>` : ""}
                ${sp.from === "alias" ? `<a data-action="resetImage" data-key="${sp.key}" data-tooltip="${esc(L("Speakers.Reset"))}"><i class="fa-solid fa-rotate-left"></i></a>` : ""}
              </div>
            </div>`).join("")}
        </div>`;
    }

    const hasRepo = !!(getSetting("repo") && getSetting("token"));
    div.innerHTML = `
      <nav class="tabs">
        <a class="${live ? "active" : ""}" data-action="switchTab" data-tab="live"><i class="fa-solid fa-comments"></i> ${L("Tab.Live")}</a>
        <a class="${live ? "" : "active"}" data-action="switchTab" data-tab="legacy"><i class="fa-solid fa-clock-rotate-left"></i> ${L("Tab.Legacy")}</a>
      </nav>
      <div class="row"><span class="lbl">${L("Field.Campaign")}</span>
        <input type="text" name="campaignName" value="${esc(s.campaignName)}">
        <span class="lbl small">ID</span><input type="text" name="campaignId" class="cid" value="${esc(s.campaignId)}" data-tooltip="${esc(L("Field.CampaignIdHint"))}">
      </div>
      <div class="row"><span class="lbl">${L("Field.Session")}</span>
        <span class="no">#<input type="number" name="no" min="0" value="${esc(s.no)}"></span>
        <input type="text" name="title" placeholder="${esc(L("Field.TitlePh"))}" value="${esc(s.title)}">
        <input type="date" name="date" value="${esc(s.date)}" data-tooltip="${esc(L("Field.DateHint"))}">
      </div>
      ${live ? this.historyHtml() : ""}
      <div class="row"><span class="lbl">${L("Field.Summary")}</span>
        <textarea name="summary" rows="2" placeholder="${esc(L("Field.SummaryPh"))}">${esc(s.summary)}</textarea>
      </div>
      ${rangeHtml}
      <div class="row act">
        <button type="button" data-action="analyze" ${s.busy ? "disabled" : ""}><i class="fa-solid fa-users-viewfinder"></i> ${L(this.builder ? "Speakers.Recheck" : "Speakers.Check")}</button>
      </div>
      ${speakers}
      <footer class="foot">
        ${live ? `<label class="check"><input type="checkbox" name="deleteAfter" ${s.deleteAfter ? "checked" : ""}> ${L("DeleteAfter")}</label>` : "<span></span>"}
        <div class="go">
          <button type="button" data-action="guide" class="icon" data-tooltip="${esc(L("Guide.Title"))}" aria-label="${esc(L("Guide.Title"))}"><i class="fa-solid fa-circle-question"></i></button>
          <button type="button" data-action="saveHtml" ${s.busy ? "disabled" : ""}><i class="fa-solid fa-file-code"></i> ${L("SaveHtml")}</button>
          <button type="button" data-action="publish" class="bright" ${s.busy || !hasRepo ? "disabled" : ""} ${hasRepo ? "" : `data-tooltip="${esc(L("Errors.NoRepoShort"))}"`}><i class="fa-solid fa-cloud-arrow-up"></i> ${L("Publish")}</button>
        </div>
      </footer>
      <div class="rutz-chr-status">${esc(s.status)}</div>
      ${s.lastLink ? `<div class="rutz-chr-link"><a href="${esc(s.lastLink)}" target="_blank" rel="noopener"><i class="fa-solid fa-arrow-up-right-from-square"></i> ${esc(s.lastLink)}</a></div>` : ""}`;
    return div;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  /** "sized" once the window has a height of its own (dragged): the speaker list then fills it instead of stopping at its cap. */
  setPosition(position) {
    const out = super.setPosition(position);
    this.element?.classList.toggle("sized", typeof this.position?.height === "number");
    return out;
  }

  _onRender() {
    const el = this.element;
    const s = this.st;
    for (const input of el.querySelectorAll("input[name], textarea[name]")) {
      const name = input.name;
      const evt = input.type === "radio" || input.type === "checkbox" || input.type === "datetime-local" ? "change" : "input";
      input.addEventListener(evt, () => {
        if (input.type === "checkbox") s[name] = input.checked;
        else if (input.type === "radio") { if (input.checked) s[name] = input.value; }
        else s[name] = input.value;
        if (name === "campaignName" && !this._idTouched) {
          s.campaignId = campaignIdFrom(input.value, s.tab === "live" ? game.world.id : "");
          const cid = el.querySelector('input[name="campaignId"]');
          if (cid) cid.value = s.campaignId;
        }
        if (name === "campaignId") this._idTouched = true;
        if (["range", "from", "to"].includes(name)) { this.invalidate(); this.render(); }
      });
    }
  }

  /* ---------- actions ---------- */

  static onGuide() {
    GuideApp.open();
  }

  static onTab(_ev, target) {
    const tab = target.dataset.tab;
    if (tab === this.st.tab) return;
    this.st.tab = tab;
    this.st.status = "";
    this.st.lastLink = "";
    if (tab === "legacy") {
      this._prevLive = { name: this.st.campaignName, id: this.st.campaignId, no: this.st.no };
      this.st.no = "";
    } else if (this._prevLive) {
      Object.assign(this.st, { campaignName: this._prevLive.name, campaignId: this._prevLive.id, no: this._prevLive.no });
    }
    this.invalidate();
    this.render();
  }

  static onPickTxt() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".txt,text/plain";
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      const text = await f.text();
      const entries = parseTxtLog(text);
      this.st.legacyFile = f.name;
      this.st.legacyEntries = entries;
      // Fill number/title/date from the file; keep only values the GM typed by hand.
      const { no, title } = parseTxtName(f.name, this.st.campaignName);
      const date = entries[0]?.t ? localDate(entries[0].t) : "";
      const prev = this._auto ?? {};
      const free = (k) => !String(this.st[k] ?? "").trim() || String(this.st[k]) === String(prev[k] ?? "");
      const auto = {};
      if (free("no")) auto.no = this.st.no = no ?? "";
      if (free("title")) auto.title = this.st.title = title;
      if (date && free("date")) auto.date = this.st.date = date;
      this._auto = auto;
      this.invalidate();
      this.render();
    };
    input.click();
  }

  static onLoadMappings() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      try {
        const n = await importMappings(await f.text());
        ui.notifications.info(t("Legacy.MappingsDone", { n }));
        this.invalidate();
        this.render();
      } catch (err) {
        ui.notifications.error(`${t("Errors.Mappings")}: ${err.message}`);
      }
    };
    input.click();
  }

  async analyze() {
    const s = this.st;
    const b = new SessionBuilder(this.meta());
    if (s.tab === "live") {
      const msgs = this.selectedMessages();
      if (!msgs.length) { ui.notifications.warn(t("Errors.NoMessages")); return null; }
      await b.collectLive(msgs, (i, n) => this.setStatus(t("Status.Read", { i, n })));
    } else {
      if (!s.legacyEntries?.length) { ui.notifications.warn(t("Errors.NoTxt")); return null; }
      await collectLegacy(b, s.legacyEntries, (stage, i, n) => this.setStatus(t(stage === "index" ? "Status.Index" : "Status.Match", { i, n })));
    }
    for (const sp of b.speakers.values()) { sp.autoCand = sp.cand; sp.autoFrom = sp.from; }
    b.applyAliases();
    await b.renderSpeakers((i, n) => this.setStatus(t("Status.Avatars", { i, n })));
    this.builder = b;
    s.status = t("Status.Ready", { n: b.records.length });
    return b;
  }

  async withBusy(fn) {
    this.st.busy = true;
    this.render();
    try { return await fn(); } catch (err) {
      console.error(`${MOD} |`, err);
      const key = String(err?.message ?? "");
      const msg = key.startsWith("RUTZCHR.") ? game.i18n.localize(key) : key;
      ui.notifications.error(msg, { permanent: true });
      this.st.status = msg;
    } finally {
      this.st.busy = false;
      this.render();
    }
  }

  static async onAnalyze() {
    await this.withBusy(() => this.analyze());
  }

  speaker(target) {
    return this.builder?.speakers.get(target.dataset.key ?? target.closest("[data-key]")?.dataset.key);
  }

  static onPickImage(_ev, target) {
    const sp = this.speaker(target);
    if (!sp) return;
    const FP = FilePickerCls();
    new FP({
      type: "image",
      current: sp.cand?.src ?? "",
      callback: async (path) => {
        const aliases = foundry.utils.deepClone(getSetting("aliases") ?? {});
        const mode = guessMode(path);
        aliases[sp.n] = { img: path, mode };
        await setSetting("aliases", aliases);
        sp.cand = { src: path, mode, scale: 1 };
        sp.from = "alias";
        sp.avatar = await renderAvatar(sp.cand);
        sp.missing = !sp.avatar;
        this.render();
      }
    }).browse(sp.cand?.src ?? "");
  }

  static async onCrop(_ev, target) {
    const sp = this.speaker(target);
    if (!sp?.cand) return;
    const crop = await CropApp.prompt(sp.cand, sp.n);
    if (!crop) return;
    forgetRendered(sp.cand.src);
    sp.avatar = await renderAvatar(sp.cand, crop);
    // Same picture used by other speakers → refresh them too
    for (const o of this.builder.speakers.values()) if (o !== sp && o.cand?.src === sp.cand.src) o.avatar = sp.avatar;
    this.render();
  }

  static async onResetImage(_ev, target) {
    const sp = this.speaker(target);
    if (!sp) return;
    const aliases = foundry.utils.deepClone(getSetting("aliases") ?? {});
    delete aliases[sp.n];
    await setSetting("aliases", aliases);
    sp.cand = sp.autoCand ?? null;
    sp.from = sp.autoFrom ?? "";
    sp.avatar = sp.cand ? await renderAvatar(sp.cand) : null;
    sp.missing = !!sp.cand && !sp.avatar;
    this.render();
  }

  async ensureBuilt() {
    if (!this.builder) await this.analyze();
    if (!this.builder) return null;
    Object.assign(this.builder.meta, this.meta());
    return this.builder.finalize((i, n) => this.setStatus(t("Status.Inline", { i, n })));
  }

  static async onSaveHtml() {
    await this.withBusy(async () => {
      const built = await this.ensureBuilt();
      if (!built) return;
      this.setStatus(t("Status.Html"));
      const html = await buildStandalone(built.session, built.files);
      const s = built.session;
      saveFile(html, "text/html", `${s.campaign.id}-${s.id}.html`);
      await this.remember(s, "html");
      // the next export starts with this campaign (as after publishing)
      if (this.st.tab === "live") {
        await setSetting("campaignName", s.campaign.name);
        await setSetting("campaignId", s.campaign.id);
      }
      this.st.status = t("Status.HtmlDone");
    });
  }

  static async onPublish() {
    await this.withBusy(async () => {
      const built = await this.ensureBuilt();
      if (!built) return;
      const { session, files } = built;
      const res = await publishSession(session, files, (step, i, n) => {
        if (step === "upload") this.setStatus(t("Status.Upload", { i, n }));
        else this.setStatus(t(`Status.${step === "head" ? "Connect" : "Commit"}`));
      });
      await this.remember(session, "site");
      const live = this.st.tab === "live";
      if (live) {
        await setSetting("lastExport", Math.max(getSetting("lastExport") || 0, session.end || 0));
        await setSetting("campaignName", session.campaign.name);
        await setSetting("campaignId", session.campaign.id);
        if (session.no) await setSetting("lastSessionNo", Math.max(getSetting("lastSessionNo") || 0, session.no));
      }
      await rememberConn();
      const base = (getSetting("siteUrl") || "").replace(/\/+$/, "");
      this.st.lastLink = base ? `${base}/#/c/${session.campaign.id}/s/${session.id}` : "";
      this.st.status = t("Status.Published", { n: res.changed });
      ui.notifications.info(t("Status.Published", { n: res.changed }));

      if (live && this.st.deleteAfter) {
        const ids = this.builder.records.map((r) => r.i).filter((id) => game.messages.has(id));
        const ok = await foundry.applications.api.DialogV2.confirm({
          window: { title: t("DeleteConfirm.Title") },
          content: `<p>${t("DeleteConfirm.Body", { n: ids.length })}</p>`
        });
        if (ok) for (let i = 0; i < ids.length; i += 100) await ChatMessage.deleteDocuments(ids.slice(i, i + 100));
      }
      // next session defaults
      if (live) {
        this.st.no = (Number(session.no) || 0) + 1;
        this.st.title = "";
        this.st.summary = "";
        this.st.date = "";
        this.st.range = "since";
      }
      this.invalidate();
    });
  }
}

/** Settings-menu entry: opens the shared window instead of a second copy. */
export class ExportMenu extends ApplicationV2 {
  render() { ExportApp.open(); return this; }
}
