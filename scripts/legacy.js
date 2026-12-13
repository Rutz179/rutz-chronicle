import { esc, getSetting, setSetting, isDefaultImg } from "./constants.js";
import { imageFromActor, compendiumArt, guessMode } from "./images.js";

/* ---------- Foundry .txt export parser ---------- */

const HEAD = /^\[(.+?)\]\s?(.*)$/;
const SEP = /^-{10,}\s*$/;

export function parseTimestamp(s) {
  const m = String(s).match(/(\d{1,4})[./-](\d{1,2})[./-](\d{1,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM|오전|오후)?/i);
  if (m) {
    let [, a, b, c, hh, mm, ss, ap] = m;
    let y, mo, d;
    if (a.length === 4) { y = +a; mo = +b; d = +c; } else { mo = +a; d = +b; y = +c; }
    let h = +hh;
    const pm = ap && /pm|오후/i.test(ap), am = ap && /am|오전/i.test(ap);
    if (pm && h < 12) h += 12;
    if (am && h === 12) h = 0;
    return new Date(y, mo - 1, d, h, +mm, +(ss ?? 0)).getTime();
  }
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}

/** Returns [{ t, author, lines: [] }] */
/* Session number and title from an old log's file name,
   e.g. "지옥반란군_30화_킨타르고_탈환.txt" → { no: 30, title: "킨타르고 탈환" }. */
const squashName = (v) => String(v ?? "").toLowerCase().replace(/[\s_\-.·]+/g, "");
const NUM_PATS = [
  /(\d{1,4})\s*(?:화|회차|회|話|回)/,
  /(?:session|sess|세션|ep(?:isode)?|#|제)\s*[-_.]?\s*(\d{1,4})/i,
  /(?:^|[\s_\-.])s(\d{1,3})(?=$|[\s_\-.])/i,
  /(?:^|[\s_\-.])(\d{1,3})(?=$|[\s_\-.])/
];
function stripCampaign(text, campaignName) {
  const camp = squashName(campaignName);
  if (!camp) return text;
  for (let i = 0; i < text.length; i++) {
    const acc = squashName(text.slice(0, i + 1));
    if (acc === camp) return text.slice(i + 1);
    if (!camp.startsWith(acc)) break;
  }
  return text;
}
const cleanName = (v) => String(v).replace(/_+/g, " ").replace(/\s+/g, " ").replace(/^[\s\-–·:.,]+|[\s\-–·:.,]+$/g, "").trim();

export function parseTxtName(fileName, campaignName = "") {
  // drop the extension and dates (dates are not session numbers)
  if (/^fvtt[\s\-_]*log/i.test(String(fileName ?? ""))) return { no: null, title: "" }; // Foundry's default name
  const base = String(fileName ?? "").replace(/\.[^.]+$/, "")
    .replace(/\d{4}[-_.]\d{1,2}[-_.]\d{1,2}|(?:19|20)\d{6}/g, " ").trim();
  let no = null, title = "";
  for (const re of NUM_PATS) {
    const m = base.match(re);
    if (!m) continue;
    no = Number(m[1]);
    title = cleanName(base.slice(m.index + m[0].length)) || cleanName(stripCampaign(base.slice(0, m.index), campaignName));
    break;
  }
  if (no === null) title = cleanName(stripCampaign(base, campaignName));
  if (/^fvtt[\s\-]*log$/i.test(title) || squashName(title) === squashName(campaignName)) title = "";
  return { no, title };
}

export function parseTxtLog(text) {
  const out = [];
  let cur = null;
  let expectHead = true;
  for (const raw of String(text).replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.replace(/\s+$/, "");
    if (SEP.test(line)) { if (cur) out.push(cur); cur = null; expectHead = true; continue; }
    if (expectHead) {
      if (!line.trim()) continue;
      const m = line.match(HEAD);
      if (m) {
        cur = { t: parseTimestamp(m[1]), author: m[2].trim() || "?", lines: [] };
        expectHead = false;
        continue;
      }
      cur = { t: null, author: "?", lines: [] };
      expectHead = false;
    }
    if (cur && line.trim()) cur.lines.push(line.trim());
  }
  if (cur && (cur.lines.length || cur.author)) out.push(cur);
  // Fill missing timestamps from neighbours so ordering stays stable
  let last = out.find((e) => e.t)?.t ?? Date.now();
  for (const e of out) { if (e.t) last = e.t; else e.t = last; }
  return out;
}

const ROLL = /^(.*\d*d\d+.*?) = (.+?) = (-?\d+(?:\.\d+)?)$/i;

/** One legacy entry → record body (without speaker). */
export function legacyBody(entry) {
  const rolls = [];
  const text = [];
  for (const l of entry.lines) {
    const m = l.match(ROLL);
    if (m) {
      const formula = m[1].trim();
      const total = Number(m[3]);
      const d = [];
      const dm = formula.match(/^(\d*)d(\d+)/i);
      const first = m[2].match(/^\(?\s*(-?\d+)/);
      if (dm && first) d.push({ n: +dm[2], v: [+first[1]], x: [] });
      rolls.push({ f: formula, t: total, d, raw: m[2].trim() });
      continue;
    }
    text.push(l);
  }
  // Drop lines that only repeat a roll total
  const totals = new Set(rolls.map((r) => String(r.t)));
  const kept = text.filter((l) => !(rolls.length && totals.has(l.trim())));
  const html = kept.map((l) => esc(l)).join("<br>");
  let k = "ic", h = "";
  if (rolls.length) k = "roll";
  else if (kept.length > 4 || kept.join(" ").length > 300) { k = "card"; h = kept[0]?.slice(0, 80) ?? ""; }
  const rec = { k };
  if (html) rec.c = html;
  if (rolls.length) {
    rec.r = rolls.map(({ raw, ...r }) => r);
    const d20 = rolls.find((r) => /^1?d20\b/i.test(r.f) && r.d[0]?.n === 20);
    if (d20) rec.p = { nat: d20.d[0].v[0] };
    if (kept.length && kept[0].length <= 80) (rec.p ??= {}).l = kept[0];
  }
  if (h) rec.h = h;
  return rec;
}

/* ---------- Name → image matching ---------- */

export function norm(s) {
  return String(s ?? "").toLowerCase().replace(/[\s'’`_\-.,:]+/g, " ").trim();
}

export function nameVariants(name) {
  const set = new Set();
  const n = String(name ?? "").trim();
  if (!n) return [];
  set.add(n);
  const paren = n.match(/^(.*?)\s*[(（]([^)）]+)[)）]\s*$/);
  if (paren) { set.add(paren[1].trim()); set.add(paren[2].trim()); }
  for (const v of [...set]) {
    set.add(v.replace(/\s*[#(]?\d+\)?$/, "").trim()); // "Goblin 2", "Goblin (3)"
  }
  return [...set].filter(Boolean).map(norm);
}

let packIndex = null;

/** name → { uuid, img } across every Actor compendium (Babele-translated names included). */
export async function buildPackIndex(onProgress) {
  if (packIndex) return packIndex;
  const map = new Map();
  const packs = game.packs.filter((p) => p.documentName === "Actor");
  let i = 0;
  for (const pack of packs) {
    try {
      const idx = await pack.getIndex({ fields: ["img", "flags.babele.originalName", "originalName"] });
      for (const e of idx) {
        const uuid = e.uuid ?? `Compendium.${pack.collection}.Actor.${e._id}`;
        const hit = { uuid, img: e.img };
        const names = [e.name, e.originalName, e.flags?.babele?.originalName].filter(Boolean);
        for (const nm of names) for (const v of nameVariants(nm)) if (!map.has(v)) map.set(v, hit);
      }
    } catch (err) { console.warn("rutz-chronicle | index failed", pack.collection, err); }
    onProgress?.(++i, packs.length);
  }
  packIndex = map;
  return map;
}

/** Best guess for an old log name. Order: alias → world actor → user → compendium art. */
export async function matchLegacyName(name, index) {
  const aliases = getSetting("aliases") ?? {};
  if (aliases[name]?.img) return { cand: { src: aliases[name].img, mode: aliases[name].mode || guessMode(aliases[name].img), scale: 1 }, from: "alias", type: "npc" };
  const vars = nameVariants(name);
  const actor = game.actors.find((a) => vars.some((v) => nameVariants(a.name).includes(v)));
  if (actor) {
    const cand = imageFromActor(actor);
    if (cand) return { cand, from: "actor", type: actor.hasPlayerOwner ? "pc" : "npc", actor };
  }
  const user = game.users.find((u) => norm(u.name) === norm(name));
  if (user?.avatar && !isDefaultImg(user.avatar)) return { cand: { src: user.avatar, mode: "portrait", scale: 1 }, from: "user", type: user.isGM ? "gm" : "user" };
  for (const v of vars) {
    const hit = index.get(v);
    if (!hit) continue;
    const cand = compendiumArt(hit.uuid, hit.img);
    if (cand) return { cand, from: "compendium", type: "npc" };
  }
  return { cand: null, from: "", type: "npc" };
}

/** Old launcher mappings.json: { section: { name: path } } → alias table. */
export async function importMappings(json, sections = null) {
  const data = typeof json === "string" ? JSON.parse(json) : json;
  const aliases = foundry.utils.deepClone(getSetting("aliases") ?? {});
  let n = 0;
  for (const [sec, map] of Object.entries(data ?? {})) {
    if (sections && !sections.includes(sec)) continue;
    if (!map || typeof map !== "object") continue;
    for (const [name, path] of Object.entries(map)) {
      if (typeof path !== "string" || !path.trim()) continue;
      aliases[name] = { img: path.trim().replace(/\\/g, "/") };
      n++;
    }
  }
  await setSetting("aliases", aliases);
  return n;
}

/** Feed parsed txt entries into a SessionBuilder. */
export async function collectLegacy(builder, entries, onProgress) {
  const index = await buildPackIndex((i, n) => onProgress?.("index", i, n));
  const cache = new Map();
  let i = 0;
  for (const e of entries) {
    if (!cache.has(e.author)) cache.set(e.author, await matchLegacyName(e.author, index));
    const m = cache.get(e.author);
    const s = builder.addSpeaker({ name: e.author, actor: m.actor ?? null, type: m.type, cand: m.cand, from: m.from });
    const body = legacyBody(e);
    builder.records.push({ i: `L${i}`, t: e.t, s, ...body });
    onProgress?.("msg", ++i, entries.length);
  }
}
