export const MOD = "rutz-chronicle";
export const VIEWER_VERSION = "1";
export const SITE_FILES = ["index.html", "app.js", "style.css", "_headers"];
export const SITE_DIR = "public/"; // site files live here in the repo; wrangler.jsonc + README stay at the root
export const SITE_ONCE = ["README.md"]; // written only when missing

/*
 * Session data contract (shared with site/app.js)
 * {
 *   v: 1, id, no, title, date, summary, start, end, exportedAt, legacy,
 *   campaign: { id, name }, world, system, systemVersion,
 *   users:    { [userId]: { n, c, gm } },
 *   speakers: { [key]: { n, a: avatarFile|null, t: "pc"|"npc"|"gm"|"user" } },
 *   fonts?:   { [fontFamily]: file },   Polyglot fonts shipped like images
 *   images:   [file, ...],
 *   msgs: [{
 *     i, t, s, u, k: "ic"|"ooc"|"emote"|"roll"|"card"|"other"|"mark",
 *     w?: [userId], b?: 1, f?: html, c?: html, m?: title, ini?: 1, h?: title,
 *     r?: [{ f, t, d: [{ n, v: [..], x: [..] }] }],
 *     p?: { ty, l, o, dc, tg, it, nat },
 *     lg?: { n: language label, ff?: font family }   Polyglot language of the line
 *   }]
 * }
 * Images inside html use src="chr:<file>".
 */

export const t = (key, data) => (data ? game.i18n.format(`RUTZCHR.${key}`, data) : game.i18n.localize(`RUTZCHR.${key}`));

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

export function slugify(s) {
  const a = String(s ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return a;
}

export function shortHash(s) {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ c, 2246822507);
  }
  return ((h1 >>> 0).toString(36) + (h2 >>> 0).toString(36)).slice(0, 10);
}

export function campaignIdFrom(name, fallback) {
  const s = slugify(name);
  if (s && s.length >= 3) return s;
  return fallback || `c-${shortHash(String(name))}`;
}

export function localDate(ts) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function isVideo(src) {
  return /\.(webm|mp4|m4v|ogv)(\?|$)/i.test(String(src ?? ""));
}

export function isDefaultImg(src) {
  const s = String(src ?? "");
  if (!s) return true;
  if (s === CONST.DEFAULT_TOKEN) return true;
  // core placeholders, PF2e default icons, dnd5e default actor/item art
  return /^icons\/svg\/|icons\/svg\/mystery-man|systems\/pf2e\/icons\/default-icons\/|systems\/[^/]+\/icons\/svg\/(actors|items)\//i.test(s);
}

export const getSetting = (k) => game.settings.get(MOD, k);
export const setSetting = (k, v) => game.settings.set(MOD, k, v);

export const fromUuidSyncSafe = (uuid) => {
  try {
    const fn = foundry.utils?.fromUuidSync ?? globalThis.fromUuidSync;
    return fn ? fn(uuid, { strict: false }) : null;
  } catch { return null; }
};
