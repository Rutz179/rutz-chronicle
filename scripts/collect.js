import { MOD, esc, shortHash, localDate, getSetting, fromUuidSyncSafe } from "./constants.js";
import { stampedImage, imageForSpeaker, imageFromActor, renderAvatar, renderInline, guessMode } from "./images.js";
import { languageOf, polyglotData, langInfo, fetchFonts } from "./polyglot.js";

/* ---------- HTML cleanup ---------- */

const GLYPHS = { 1: "◆", a: "◆", 2: "◆◆", d: "◆◆", 3: "◆◆◆", t: "◆◆◆", r: "⟲", f: "◇" };
const DROP = "script,style,button,input,select,textarea,form,iframe,video,audio,canvas,i.fa,i.fas,i.far,i.fa-solid,i.fa-regular,"
  + "[class*='fa-'],.card-buttons,.chat-damage-buttons,.message-buttons,.damage-application,.dice-tooltip-collapser,"
  + "datalist,.roll-breakdown,.chevron,dnd5e-icon";
const KEEP = new Set(["class", "title", "colspan", "rowspan", "alt", "data-visibility", "href", "src", "style", "data-hit", "data-miss", "data-value"]);

/** Strip interactive bits, keep the look. Images become placeholders: src="chr-src:<encoded>". */
export function cleanHtml(html) {
  const out = { html: "", imgs: [] };
  if (!html) return out;
  const tpl = document.createElement("template");
  tpl.innerHTML = String(html);
  const root = tpl.content;
  root.querySelectorAll(DROP).forEach((e) => e.remove());
  root.querySelectorAll(".action-glyph").forEach((e) => {
    const k = e.textContent.trim().toLowerCase();
    e.textContent = GLYPHS[k] ?? e.textContent;
  });
  root.querySelectorAll("a").forEach((a) => {
    const href = a.getAttribute("href") ?? "";
    if (/^https?:\/\//i.test(href) && !a.classList.contains("content-link")) {
      a.setAttribute("target", "_blank");
      a.setAttribute("rel", "noopener");
      return;
    }
    const span = document.createElement("span");
    span.className = a.classList.contains("inline-roll") ? "chr-inline-roll" : "chr-link";
    span.textContent = a.textContent.trim();
    a.replaceWith(span);
  });
  root.querySelectorAll("*").forEach((el) => {
    const tip = el.getAttribute("data-tooltip");
    for (const attr of [...el.attributes]) {
      const n = attr.name;
      if (n.startsWith("on") || !KEEP.has(n)) el.removeAttribute(n);
      else if (n === "style" && /url\(|expression/i.test(attr.value)) el.removeAttribute(n);
      else if (n === "href" && !/^https?:\/\//i.test(attr.value)) el.removeAttribute(n);
    }
    if (tip && !el.getAttribute("title")) {
      const d = document.createElement("div");
      d.innerHTML = tip;
      const txt = d.textContent.replace(/\s+/g, " ").trim().slice(0, 300);
      if (txt) el.setAttribute("title", txt);
    }
  });
  root.querySelectorAll("img").forEach((img) => {
    const src = img.getAttribute("src");
    if (!src || src.startsWith("data:")) { img.remove(); return; }
    out.imgs.push(src);
    img.setAttribute("src", `chr-src:${encodeURIComponent(src)}`);
  });
  // Drop empty wrappers left behind
  root.querySelectorAll("div,section,span,footer").forEach((el) => {
    if (!el.textContent.trim() && !el.querySelector("img")) el.remove();
  });
  out.html = tpl.innerHTML.replace(/\s{2,}/g, " ").trim();
  return out;
}

function textOf(html) {
  const tpl = document.createElement("template");
  tpl.innerHTML = String(html ?? "");
  tpl.content.querySelectorAll(".action-glyph,.tags,.tag,i").forEach((e) => e.remove());
  return tpl.content.textContent.replace(/\s+/g, " ").trim();
}

/** A short label from PF2e flavor / card header. */
function labelFrom(html) {
  if (!html) return "";
  const tpl = document.createElement("template");
  tpl.innerHTML = String(html);
  tpl.content.querySelectorAll(".action-glyph,i,.subtitle").forEach((e) => e.remove());
  const el = tpl.content.querySelector("h4.action, .action strong, .card-header .title, header h3, h3, h4, strong, b");
  const s = (el ?? tpl.content).textContent.replace(/\s+/g, " ").trim();
  return s.slice(0, 90);
}

/* ---------- Message → record ---------- */

const STYLE = () => CONST.CHAT_MESSAGE_STYLES ?? { OTHER: 0, OOC: 1, IC: 2, EMOTE: 3 };

function kindOf(msg, content) {
  if (msg.flags?.[MOD]?.mark) return "mark";
  if (msg.rolls?.length) return "roll";
  const S = STYLE();
  if (msg.style === S.EMOTE) return "emote";
  if (msg.style === S.OOC) return "ooc";
  const c = content ?? msg.content ?? "";
  if (/class="[^"]*\b(chat-card|item-card|card-content|action-card|pf2e)/.test(c) || /<(header|section|h3)\b/i.test(c)) return "card";
  if (msg.style === S.IC) return "ic";
  return c.length > 500 ? "card" : "ic";
}

function rollData(roll) {
  const dice = (roll.dice ?? []).map((d) => ({
    n: d.faces,
    v: (d.results ?? []).map((r) => r.result),
    x: (d.results ?? []).map((r, i) => ((r.active === false || r.discarded) ? i : -1)).filter((i) => i >= 0)
  }));
  return { f: roll.formula, t: roll.total, d: dice };
}

function natD20(rolls) {
  for (const r of rolls) {
    for (const d of r.d) {
      if (d.n !== 20) continue;
      const i = d.v.findIndex((_, idx) => !d.x.includes(idx));
      if (i >= 0) return d.v[i];
    }
  }
  return null;
}

/* Systems with typed chat messages (dnd5e 4+) draw the card from a template when shown,
   so the stored content is empty. Take the HTML Foundry would display instead. */
async function renderedContent(msg) {
  if (!msg.type || msg.type === "base" || typeof msg.renderHTML !== "function") return null;
  if (/<[a-z]/i.test(msg.content ?? "")) return null; // already has stored HTML (e.g. PF2e)
  try {
    const el = await msg.renderHTML({ canDelete: false, canClose: false });
    return el?.querySelector?.(".message-content")?.innerHTML ?? null;
  } catch { return null; }
}

const D5_TYPES = { attack: "attack-roll", damage: "damage-roll", healing: "healing-roll", save: "saving-throw",
  skill: "skill-check", ability: "check", tool: "check", check: "check", death: "flat-check", initiative: "initiative" };

/** dnd5e: roll type, target/AC, DC and outcome (4.x flags or 5+/6 message data). */
function dnd5eInfo(msg) {
  const sys = msg.system ?? {};
  const legacy = msg.flags?.dnd5e ?? {};
  let type = legacy.roll?.type ?? null;
  if (!type && msg.type && msg.type !== "base") {
    type = msg.type === "check" ? (sys.type === "initiative" ? "initiative" : sys.skill ? "skill" : "check") : msg.type;
  }
  const out = {};
  if (D5_TYPES[type]) out.ty = D5_TYPES[type];
  const roll = msg.rolls?.[0];
  const targets = (Array.isArray(sys.targets) ? sys.targets : null) ?? (Array.isArray(legacy.targets) ? legacy.targets : []);
  if (type === "attack" && roll) {
    const names = targets.map((x) => x?.name).filter(Boolean);
    if (names.length) out.tg = names.slice(0, 3).join(", ") + (names.length > 3 ? " …" : "");
    const ac = targets.length === 1 ? Number(targets[0]?.ac) : NaN;
    if (roll.isCritical) out.o = "criticalSuccess";
    else if (roll.isFumble) out.o = "criticalFailure";
    else if (Number.isFinite(ac)) out.o = roll.total >= ac ? "success" : "failure";
    if (Number.isFinite(ac)) out.dc = ac;
  } else if (type === "damage" && roll?.options?.isCritical) {
    out.o = "criticalSuccess";
  } else if (roll && Number.isFinite(Number(roll.options?.target)) && roll.options?.target !== null && roll.options?.target !== "") {
    const dc = Number(roll.options.target);
    out.dc = dc;
    out.o = roll.total >= dc ? "success" : "failure";
  }
  try { const it = msg.getAssociatedItem?.(); if (it?.name) out.it = it.name; } catch { /* item gone */ }
  return out;
}

function pf2eInfo(msg, rolls) {
  const f = msg.flags?.pf2e;
  const out = game.system?.id === "dnd5e" ? dnd5eInfo(msg) : {};
  if (f) {
    const ctx = f.context ?? {};
    if (ctx.type) out.ty = ctx.type;
    if (ctx.outcome) out.o = ctx.outcome;
    const dc = typeof ctx.dc === "number" ? ctx.dc : ctx.dc?.value;
    if (Number.isFinite(dc)) out.dc = dc;
    try {
      const tg = msg.target;
      const n = tg?.token?.name ?? tg?.actor?.name;
      if (n) out.tg = n;
    } catch { /* not pf2e message class */ }
    if (!out.tg && ctx.target?.token) out.tg = fromUuidSyncSafe(ctx.target.token)?.name;
    if (!out.tg && ctx.target?.actor) out.tg = fromUuidSyncSafe(ctx.target.actor)?.name;
    if (f.origin?.uuid) {
      const it = fromUuidSyncSafe(f.origin.uuid);
      if (it?.name) out.it = it.name;
    }
  }
  const nat = rolls.length ? natD20(rolls) : null;
  if (nat !== null) out.nat = nat;
  for (const k of Object.keys(out)) if (out[k] === undefined || out[k] === null || out[k] === "") delete out[k];
  return Object.keys(out).length ? out : null;
}

function speakerType(actor, author) {
  if (actor) return actor.hasPlayerOwner ? "pc" : "npc";
  return author?.isGM ? "gm" : "user";
}

/* ---------- Builder ---------- */

export class SessionBuilder {
  constructor(meta) {
    this.meta = meta;
    this.records = [];
    this.speakers = new Map(); // key -> { key, n, t, cand, from, avatar }
    this.users = {};
    this.inlineSrcs = new Set();
    this.fontFamilies = new Set();
  }

  addUser(u) {
    if (!u || this.users[u.id]) return;
    const c = u.color?.css ?? (typeof u.color === "string" ? u.color : "");
    this.users[u.id] = { n: u.name, c, gm: !!u.isGM };
  }

  addSpeaker({ name, actor = null, type, cand, from }) {
    const key = shortHash(`${actor?.id ?? ""}|${name}`);
    if (!this.speakers.has(key)) this.speakers.set(key, { key, n: name, t: type, cand, from, actorId: actor?.id ?? null });
    else if (!this.speakers.get(key).cand && cand) Object.assign(this.speakers.get(key), { cand, from });
    return key;
  }

  /** Live Foundry messages. */
  async collectLive(messages, onProgress) {
    const list = [...messages];
    const pg = polyglotData();
    let n = 0;
    for (const msg of list) {
      if (onProgress && ++n % 25 === 0) onProgress(n, list.length);
      const shown = await renderedContent(msg);
      const sp = msg.speaker ?? {};
      const actor = ChatMessage.getSpeakerActor(sp) ?? null;
      const scene = sp.scene ? game.scenes.get(sp.scene) : null;
      const token = scene && sp.token ? scene.tokens.get(sp.token) : null;
      const author = msg.author ?? game.users.get(msg._source?.author);
      this.addUser(author);
      const kind = kindOf(msg, shown);
      const name = kind === "ooc" ? (author?.name ?? msg.alias) : (msg.alias || token?.name || actor?.name || author?.name || "?");
      let cand = null, from = "";
      if (kind === "ooc") {
        cand = imageForSpeaker({ author }); from = "user";
      } else {
        cand = stampedImage(msg); from = cand ? "stamp" : "";
        if (!cand) { cand = imageForSpeaker({ token, actor, author: actor ? null : author }); from = cand ? (token ? "token" : actor ? "actor" : "user") : ""; }
      }
      const s = kind === "mark" ? null
        : this.addSpeaker({ name, actor, type: kind === "ooc" ? (author?.isGM ? "gm" : "user") : speakerType(actor, author), cand, from });

      const rec = { i: msg.id, t: msg.timestamp, s, k: kind };
      if (author) rec.u = author.id;
      const wh = (msg.whisper ?? []).filter(Boolean);
      if (wh.length) { rec.w = wh; wh.forEach((id) => this.addUser(game.users.get(id))); }
      if (msg.blind) rec.b = 1;
      if (msg.flags?.core?.initiativeRoll || (msg.type === "check" && msg.system?.type === "initiative")) rec.ini = 1;
      if (kind === "mark") rec.m = String(msg.flags[MOD].mark).slice(0, 120);
      const lg = kind === "mark" ? null : langInfo(languageOf(msg), pg);
      if (lg) { rec.lg = lg; if (lg.ff) this.fontFamilies.add(lg.ff); }

      const fl = cleanHtml(msg.flavor);
      const ct = kind === "mark" ? { html: "", imgs: [] } : cleanHtml(shown ?? msg.content);
      if (fl.html) rec.f = fl.html;
      if (ct.html) rec.c = ct.html;
      [...fl.imgs, ...ct.imgs].forEach((src) => this.inlineSrcs.add(src));

      const rolls = (msg.rolls ?? []).map(rollData);
      if (rolls.length) rec.r = rolls;
      const p = pf2eInfo(msg, rolls);
      if (p) rec.p = p;
      if (kind === "roll") {
        const l = labelFrom(msg.flavor) || (shown ? labelFrom(shown) : "") || (rec.ini ? t2("Initiative") : "");
        if (l) (rec.p ??= {}).l = l;
      }
      if (kind === "card") {
        const h = labelFrom(shown ?? msg.content) || textOf(shown ?? msg.content).slice(0, 60);
        if (h) rec.h = h;
      }
      this.records.push(rec);
    }
  }

  /** Apply alias overrides (name → image) on top of auto picks. */
  applyAliases() {
    const aliases = getSetting("aliases") ?? {};
    for (const sp of this.speakers.values()) {
      const a = aliases[sp.n];
      if (a?.img) { sp.cand = { src: a.img, mode: a.mode || guessMode(a.img), scale: 1 }; sp.from = "alias"; }
    }
  }

  async renderSpeakers(onProgress) {
    const list = [...this.speakers.values()];
    let i = 0;
    for (const sp of list) {
      sp.avatar = sp.cand ? await renderAvatar(sp.cand) : null;
      sp.missing = !!sp.cand && !sp.avatar;
      onProgress?.(++i, list.length);
    }
    return list;
  }

  /** Produce the session JSON and the image files to ship. */
  async finalize(onProgress) {
    const files = new Map(); // file -> Blob
    const speakers = {};
    for (const sp of this.speakers.values()) {
      if (sp.avatar === undefined) sp.avatar = sp.cand ? await renderAvatar(sp.cand) : null;
      if (sp.avatar) files.set(sp.avatar.file, sp.avatar.blob);
      speakers[sp.key] = { n: sp.n, a: sp.avatar?.file ?? null, t: sp.t };
    }
    const inline = new Map();
    let i = 0;
    const srcs = [...this.inlineSrcs];
    for (const src of srcs) {
      const r = await renderInline(src);
      if (r) { inline.set(src, r.file); files.set(r.file, r.blob); }
      onProgress?.(++i, srcs.length);
    }
    const fonts = {};
    for (const [fam, f] of await fetchFonts(this.fontFamilies)) { fonts[fam] = f.file; files.set(f.file, f.blob); }
    const fix = (html) => html.replace(/chr-src:([^"'\s>]+)/g, (_, enc) => {
      const f = inline.get(decodeURIComponent(enc));
      return f ? `chr:${f}` : "chr:missing";
    });
    const msgs = this.records.map((r) => {
      const o = { ...r };
      if (o.f) o.f = fix(o.f);
      if (o.c) o.c = fix(o.c);
      return o;
    }).sort((a, b) => a.t - b.t);

    const m = this.meta;
    const session = {
      v: 1,
      id: m.sessionId,
      no: m.no,
      title: m.title,
      date: m.date || (msgs[0] ? localDate(msgs[0].t) : localDate(Date.now())),
      summary: m.summary || "",
      start: msgs[0]?.t ?? null,
      end: msgs.at(-1)?.t ?? null,
      exportedAt: Date.now(),
      legacy: !!m.legacy,
      campaign: { id: m.campaignId, name: m.campaignName },
      world: game.world?.title ?? "",
      system: game.system?.id ?? "",
      systemVersion: game.system?.version ?? "",
      users: this.users,
      speakers,
      ...(Object.keys(fonts).length ? { fonts } : {}),
      images: [...files.keys()],
      msgs
    };
    return { session, files };
  }
}

const t2 = (k) => game.i18n.localize(`RUTZCHR.${k}`);

export { textOf, labelFrom, esc };
