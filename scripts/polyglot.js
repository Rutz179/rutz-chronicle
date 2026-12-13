/* Polyglot support: which language a chat line was written in, and the font file Polyglot draws that language with.
   Polyglot's source is not checked here: every lookup tolerates a missing or different shape and never throws. */

import { shortHash } from "./constants.js";

const FONT_MAX = 1_500_000;

const str = (v) => (typeof v === "string" && v.trim() ? v.trim() : "");

/** Language key Polyglot stored on the message (flags.polyglot.language), or "". */
export function languageOf(msg) {
  try { return str(msg?.flags?.polyglot?.language); } catch { return ""; }
}

/** Polyglot's language table and default language, read from game.polyglot in either of its known shapes. */
export function polyglotData(pg = globalThis.game?.polyglot) {
  try {
    if (!pg) return null;
    const prov = pg.languageProvider ?? pg.LanguageProvider ?? null;
    const langs = prov?.languages ?? pg.languages ?? null;
    const def = str(prov?.defaultLanguage) || str(pg.defaultLanguage);
    return langs && typeof langs === "object" ? { langs, def } : null;
  } catch { return null; }
}

/** { n: label, ff?: font family } for one key; null for no key or the world's default language. */
export function langInfo(key, data) {
  if (!key) return null;
  if (data?.def && data.def === key) return null;
  let e = null;
  try { e = data?.langs?.[key] ?? null; } catch { e = null; }
  const n = (typeof e === "string" ? str(e) : str(e?.label)) || key.charAt(0).toUpperCase() + key.slice(1);
  const ff = typeof e === "object" ? cleanFamily(e?.font) : "";
  return ff ? { n: n.slice(0, 40), ff } : { n: n.slice(0, 40) };
}

/** Family names go into CSS: keep letters, digits, spaces, - and _. */
export function cleanFamily(f) {
  return str(f).replace(/^["']|["']$/g, "").replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 60);
}

const unquote = (s) => String(s ?? "").trim().replace(/^["']|["']$/g, "");

/** URL of a font family: Foundry's CONFIG.fontDefinitions first, then @font-face rules of the loaded style sheets. */
export function fontUrl(family, { config = globalThis.CONFIG, sheets = globalThis.document?.styleSheets } = {}) {
  if (!family) return "";
  try {
    const def = config?.fontDefinitions?.[family];
    const u = def?.fonts?.flatMap?.((f) => f?.urls ?? [])?.find((x) => typeof x === "string" && x);
    if (u) return u;
  } catch { /* shape differs */ }
  try {
    for (const sh of [...(sheets ?? [])]) {
      let rules;
      try { rules = sh.cssRules; } catch { continue; } // other-origin sheets cannot be read
      for (const r of [...(rules ?? [])]) {
        const fam = unquote(r?.style?.getPropertyValue?.("font-family"));
        if (!fam || fam.toLowerCase() !== family.toLowerCase()) continue;
        const m = String(r.style.getPropertyValue("src") ?? "").match(/url\(\s*["']?([^"')]+)["']?\s*\)/);
        if (!m) continue;
        try { return new URL(m[1], sh.href || globalThis.location?.href).href; } catch { return m[1]; }
      }
    }
  } catch { /* no style sheets */ }
  return "";
}

export function fontFileName(family, url) {
  const ext = (String(url).split(/[?#]/)[0].match(/\.(woff2|woff|ttf|otf)$/i)?.[1] ?? "woff").toLowerCase();
  return `font-${shortHash(family)}.${ext}`;
}

/** Fetch each family's font file. Returns Map(family → { file, blob }); families that fail are left out. */
export async function fetchFonts(families, { fetcher = globalThis.fetch, find = fontUrl } = {}) {
  const out = new Map();
  for (const fam of families) {
    try {
      const url = find(fam);
      if (!url) continue;
      const res = await fetcher(url);
      if (!res?.ok) continue;
      const blob = await res.blob();
      if (!blob?.size || blob.size > FONT_MAX) continue;
      out.set(fam, { file: fontFileName(fam, url), blob });
    } catch { /* leave this font out */ }
  }
  return out;
}
