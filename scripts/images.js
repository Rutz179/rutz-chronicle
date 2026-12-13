import { MOD, isVideo, isDefaultImg, getSetting } from "./constants.js";

export const AVATAR_SIZE = 160;
export const INLINE_MAX = 96;

/* ---------- Picking the best image for a speaker ---------- */

/** From a TokenDocument or prototype token data. Ring subject art is already framed for a circle. */
export function imageFromToken(tok) {
  if (!tok) return null;
  const ring = tok.ring ?? {};
  const src = tok.texture?.src;
  if (ring.enabled) {
    const subj = ring.subject?.texture || src;
    if (subj && !isVideo(subj) && !isDefaultImg(subj)) return { src: subj, mode: "subject", scale: Number(ring.subject?.scale) || 1 };
  }
  if (src && !isVideo(src) && !isDefaultImg(src)) return { src, mode: "token", scale: 1 };
  return null;
}

export function imageFromActor(actor) {
  if (!actor) return null;
  const tok = imageFromToken(actor.prototypeToken);
  if (tok) return tok;
  if (actor.img && !isVideo(actor.img) && !isDefaultImg(actor.img)) return { src: actor.img, mode: "portrait", scale: 1 };
  return null;
}

/** Image recorded on the message at creation time (survives deleted tokens). */
export function stampedImage(msg) {
  const f = msg?.flags?.[MOD];
  if (f?.img) return { src: f.img, mode: f.mode || "portrait", scale: Number(f.scale) || 1 };
  return null;
}

export function imageForSpeaker({ token, actor, author }) {
  return imageFromToken(token) ?? imageFromActor(actor)
    ?? (author?.avatar && !isDefaultImg(author.avatar) && !isVideo(author.avatar) ? { src: author.avatar, mode: "portrait", scale: 1 } : null);
}

/** Compendium art (Rutz Token, Paizo token packs ...) for a compendium uuid. */
export function compendiumArt(uuid, fallbackImg) {
  const art = game.compendiumArt?.get?.(uuid);
  if (art) {
    const tok = art.token;
    if (tok && typeof tok === "object") {
      const r = imageFromToken({ texture: tok.texture, ring: tok.ring });
      if (r) return r;
    } else if (typeof tok === "string" && !isVideo(tok)) return { src: tok, mode: "token", scale: 1 };
    if (art.actor && !isVideo(art.actor)) return { src: art.actor, mode: "portrait", scale: 1 };
  }
  if (fallbackImg && !isDefaultImg(fallbackImg) && !isVideo(fallbackImg)) return { src: fallbackImg, mode: "portrait", scale: 1 };
  return null;
}

export function guessMode(src) {
  return /token|subject|ring|pawn/i.test(String(src)) ? "token" : "portrait";
}

/* ---------- Cropping ---------- */

/** Crop = { cx, cy, z }: centre (0..1 of image) and side as a fraction of min(w,h). */
export function defaultCrop(w, h, mode, scale = 1) {
  const tall = h > w * 1.15;
  // A "token" that is really a full-body portrait (common for PCs) is cropped like a portrait.
  if (mode === "portrait" || tall) {
    const z = tall ? 0.8 : 1;
    const side = Math.min(w, h) * z;
    const cy = tall ? Math.min(0.5, (side / 2 + h * 0.03) / h) : 0.5;
    return { cx: 0.5, cy, z };
  }
  return { cx: 0.5, cy: 0.5, z: Math.max(0.35, Math.min(1, 1 / (scale || 1))) };
}

export function cropFor(src, w, h, mode, scale) {
  const saved = getSetting("crops")?.[src];
  if (saved && Number.isFinite(saved.cx)) return saved;
  return defaultCrop(w, h, mode, scale);
}

export function cropRect(w, h, crop) {
  const side = Math.max(4, Math.min(w, h) * Math.max(0.1, Math.min(1, crop.z)));
  let sx = crop.cx * w - side / 2;
  let sy = crop.cy * h - side / 2;
  sx = Math.max(0, Math.min(w - side, sx));
  sy = Math.max(0, Math.min(h - side, sy));
  return { sx, sy, side };
}

/* ---------- Loading / encoding ---------- */

const loaded = new Map();

export function loadImage(src) {
  if (loaded.has(src)) return loaded.get(src);
  const p = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img.naturalWidth ? img : null);
    img.onerror = () => resolve(null);
    img.src = src;
  });
  loaded.set(src, p);
  return p;
}

async function canvasBlob(canvas) {
  const toBlob = (type, q) => new Promise((r) => canvas.toBlob(r, type, q));
  let blob = null;
  try { blob = await toBlob("image/webp", 0.86); } catch { blob = null; }
  if (!blob || blob.type !== "image/webp") {
    try { blob = await toBlob("image/png"); } catch { blob = null; }
  }
  return blob;
}

export async function hashBlob(blob) {
  const buf = await blob.arrayBuffer();
  const dig = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(dig).slice(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
}

const extOf = (blob) => (blob.type === "image/webp" ? "webp" : blob.type === "image/jpeg" ? "jpg" : "png");

const rendered = new Map();

/** Returns { file, blob, url } or null if the image can't be read (missing, cross-origin, video). */
export async function renderAvatar(cand, cropOverride = null) {
  if (!cand?.src || isVideo(cand.src)) return null;
  const img = await loadImage(cand.src);
  if (!img) return null;
  const w = img.naturalWidth, h = img.naturalHeight;
  const crop = cropOverride ?? cropFor(cand.src, w, h, cand.mode, cand.scale);
  const key = `${cand.src}|${crop.cx.toFixed(4)}|${crop.cy.toFixed(4)}|${crop.z.toFixed(4)}`;
  if (rendered.has(key)) return rendered.get(key);
  const job = (async () => {
    const { sx, sy, side } = cropRect(w, h, crop);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = AVATAR_SIZE;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    try {
      ctx.drawImage(img, sx, sy, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
      const blob = await canvasBlob(canvas);
      if (!blob) return null;
      const file = `${await hashBlob(blob)}.${extOf(blob)}`;
      return { file, blob, url: URL.createObjectURL(blob) };
    } catch (err) {
      console.warn(`${MOD} | avatar failed`, cand.src, err);
      return null;
    }
  })();
  rendered.set(key, job);
  return job;
}

/** Small copy of an image used inside a chat card (item icons etc.). */
export async function renderInline(src) {
  if (!src || isVideo(src) || src.startsWith("data:")) return null;
  const key = `inline|${src}`;
  if (rendered.has(key)) return rendered.get(key);
  const job = (async () => {
    const img = await loadImage(src);
    if (!img) return null;
    const w = img.naturalWidth, h = img.naturalHeight;
    const k = Math.min(1, INLINE_MAX / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * k));
    canvas.height = Math.max(1, Math.round(h * k));
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    try {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await canvasBlob(canvas);
      if (!blob) return null;
      return { file: `${await hashBlob(blob)}.${extOf(blob)}`, blob };
    } catch { return null; }
  })();
  rendered.set(key, job);
  return job;
}

export function forgetRendered(src) {
  for (const k of rendered.keys()) if (k.startsWith(`${src}|`)) rendered.delete(k);
}
