import { MOD, VIEWER_VERSION, SITE_FILES, SITE_ONCE, SITE_DIR, getSetting } from "./constants.js";

/* ---------- Shared helpers ---------- */

const enc = new TextEncoder();
const dec = new TextDecoder();

export function safeJson(obj) {
  return JSON.stringify(obj).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

export const sessionPath = (s) => `data/s/${s.campaign.id}/${s.id}.js`;
export const sessionScript = (s) => `Chronicle.session(${safeJson(s)});\n`;
export const catalogScript = (c) => `Chronicle.catalog(${safeJson(c)});\n`;

export function catalogEntry(s) {
  const counts = {};
  for (const m of s.msgs) if (m.s) counts[m.s] = (counts[m.s] ?? 0) + 1;
  const cast = Object.entries(counts).sort((a, b) => b[1] - a[1])
    .map(([k]) => s.speakers[k]).filter((sp) => sp && sp.t === "pc" && sp.a).slice(0, 6).map((sp) => sp.a);
  return {
    id: s.id, no: s.no, title: s.title, date: s.date, summary: s.summary,
    n: s.msgs.length, start: s.start, end: s.end, legacy: s.legacy || undefined,
    cast, file: sessionPath(s)
  };
}

export function mergeCatalog(cat, s) {
  const c0 = cat && typeof cat === "object" ? cat : {};
  const out = { v: 1, viewer: VIEWER_VERSION, updated: Date.now(), campaigns: Array.isArray(c0.campaigns) ? c0.campaigns : [] };
  let camp = out.campaigns.find((c) => c.id === s.campaign.id);
  if (!camp) { camp = { id: s.campaign.id, name: s.campaign.name, sessions: [] }; out.campaigns.push(camp); }
  camp.name = s.campaign.name || camp.name;
  camp.system = s.system || camp.system;
  camp.sessions = (camp.sessions ?? []).filter((x) => x.id !== s.id);
  camp.sessions.push(catalogEntry(s));
  camp.sessions.sort((a, b) => (a.no ?? 0) - (b.no ?? 0) || String(a.date).localeCompare(String(b.date)));
  camp.updated = Date.now();
  out.campaigns.sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0));
  return out;
}

/** Cloudflare Workers project name: setting → site URL → repository name. */
export function workerName() {
  let n = String(getSetting("cfName") || "").trim();
  if (!n) { try { n = new URL(getSetting("siteUrl")).hostname.split(".")[0]; } catch { n = ""; } }
  if (!n) n = String(getSetting("repo") || "").split("/").pop().replace(/\.git$/i, "");
  n = n.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 63);
  return n || "session-logs";
}

/** Tells Cloudflare Workers to serve public/ as a static site (no build step). */
export function wranglerConfig(name) {
  return `// Written by Rutz's Session Chronicle.
// "name" must match the project name in Cloudflare (Workers & Pages).
{
  "name": ${JSON.stringify(name)},
  "compatibility_date": "2026-10-01",
  "assets": { "directory": "./public" },
  "workers_dev": true,
  "preview_urls": false
}
`;
}

async function siteFile(name) {
  const res = await fetch(`modules/${MOD}/site/${name}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`missing site/${name}`);
  return new Uint8Array(await res.arrayBuffer());
}

/* ---------- GitHub (Git Data API, one commit per publish) ---------- */

function b64(bytes) {
  let s = "";
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(s);
}

function unb64(str) {
  const bin = atob(str.replace(/\s/g, ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function gitBlobSha(bytes) {
  const head = enc.encode(`blob ${bytes.length}\0`);
  const all = new Uint8Array(head.length + bytes.length);
  all.set(head); all.set(bytes, head.length);
  const d = await crypto.subtle.digest("SHA-1", all);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

class GitHub {
  constructor({ token, repo, branch }) {
    this.token = token.trim();
    this.repo = repo.trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").replace(/\/+$/, "");
    this.branch = (branch || "main").trim();
  }

  async req(path, { method = "GET", body } = {}) {
    const res = await fetch(`https://api.github.com/repos/${this.repo}${path}`, {
      method,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${this.token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(body ? { "Content-Type": "application/json" } : {})
      },
      body: body ? JSON.stringify(body) : undefined
    });
    if (!res.ok) {
      let msg = `${res.status}`;
      try { msg += ` ${(await res.json()).message ?? ""}`; } catch { /* ignore */ }
      const err = new Error(`GitHub ${method} ${path}: ${msg}`);
      err.status = res.status;
      throw err;
    }
    return res.status === 204 ? null : res.json();
  }

  async head() {
    const ref = await this.req(`/git/ref/heads/${encodeURIComponent(this.branch)}`);
    const commit = await this.req(`/git/commits/${ref.object.sha}`);
    return { commit: ref.object.sha, tree: commit.tree.sha };
  }

  async tree(sha) {
    const t = await this.req(`/git/trees/${sha}?recursive=1`);
    const map = new Map();
    for (const e of t.tree ?? []) if (e.type === "blob") map.set(e.path, e.sha);
    return map;
  }

  async blobText(sha) {
    const b = await this.req(`/git/blobs/${sha}`);
    return dec.decode(unb64(b.content));
  }

  async blob(bytes) {
    const r = await this.req(`/git/blobs`, { method: "POST", body: { content: b64(bytes), encoding: "base64" } });
    return r.sha;
  }
}

/**
 * Publish one session. files: Map(imageFile → Blob).
 * Uploads only what changed (images are content-addressed, viewer files compared by git sha).
 */
export async function publishSession(session, files, onStep) {
  const token = getSetting("token"), repo = getSetting("repo");
  if (!token || !repo) throw new Error("RUTZCHR.Errors.NoRepo");
  const gh = new GitHub({ token, repo, branch: getSetting("branch") });

  onStep?.("head");
  let head;
  try { head = await gh.head(); } catch (err) {
    if (err.status === 409 || err.status === 404) throw new Error("RUTZCHR.Errors.EmptyRepo");
    throw err;
  }
  const tree = await gh.tree(head.tree);
  const P = (p) => SITE_DIR + p;
  const entries = [];

  // Repos with the site at the root: move sessions/images under public/ (same blobs) and drop the rest.
  const present = new Map(tree);
  for (const [path, sha] of tree) {
    if (path.startsWith(SITE_DIR)) continue;
    const isData = path.startsWith("data/s/") || path.startsWith("data/img/");
    if (isData && !tree.has(P(path))) {
      entries.push({ path: P(path), mode: "100644", type: "blob", sha });
      present.set(P(path), sha);
    }
    if (path.startsWith("data/") || SITE_FILES.includes(path)) {
      entries.push({ path, mode: "100644", type: "blob", sha: null });
      present.delete(path);
    }
  }

  let catalog = null;
  const catPath = [P("data/catalog.json"), "data/catalog.json"].find((p) => tree.has(p));
  if (catPath) {
    try { catalog = JSON.parse(await gh.blobText(tree.get(catPath))); } catch { catalog = null; }
  }
  catalog = mergeCatalog(catalog, session);

  const want = []; // { path, bytes }
  for (const name of SITE_FILES) want.push({ path: P(name), bytes: await siteFile(name) });
  for (const name of SITE_ONCE) if (!tree.has(name)) want.push({ path: name, bytes: await siteFile(name) });
  want.push({ path: "wrangler.jsonc", bytes: enc.encode(wranglerConfig(workerName())) });
  want.push({ path: P(sessionPath(session)), bytes: enc.encode(sessionScript(session)) });
  want.push({ path: P("data/catalog.js"), bytes: enc.encode(catalogScript(catalog)) });
  want.push({ path: P("data/catalog.json"), bytes: enc.encode(JSON.stringify(catalog, null, 1)) });

  const todo = [];
  for (const w of want) {
    const sha = await gitBlobSha(w.bytes);
    if (present.get(w.path) !== sha) todo.push(w);
  }
  for (const [file, blob] of files) {
    const path = P(`data/img/${file}`);
    if (!present.has(path)) todo.push({ path, bytes: new Uint8Array(await blob.arrayBuffer()) });
  }

  let done = 0;
  const queue = [...todo];
  const worker = async () => {
    while (queue.length) {
      const w = queue.shift();
      const sha = await gh.blob(w.bytes);
      entries.push({ path: w.path, mode: "100644", type: "blob", sha });
      onStep?.("upload", ++done, todo.length);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);

  if (!entries.length) return { changed: 0, catalog };
  onStep?.("commit");
  const newTree = await gh.req(`/git/trees`, { method: "POST", body: { base_tree: head.tree, tree: entries } });
  const label = `${session.campaign.name} #${session.no ?? ""} ${session.title ?? ""}`.trim();
  const commit = await gh.req(`/git/commits`, { method: "POST", body: { message: `Session: ${label}`, tree: newTree.sha, parents: [head.commit] } });
  await gh.req(`/git/refs/heads/${encodeURIComponent(gh.branch)}`, { method: "PATCH", body: { sha: commit.sha } });
  return { changed: entries.length, catalog };
}

/* ---------- Single HTML file ---------- */

function blobToDataUrl(blob) {
  return new Promise((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => resolve(null);
    r.readAsDataURL(blob);
  });
}

export async function buildStandalone(session, files) {
  const [css, js] = await Promise.all(["style.css", "app.js"].map(async (n) => dec.decode(await siteFile(n))));
  const images = {};
  for (const [file, blob] of files) images[file] = await blobToDataUrl(blob);
  const catalog = mergeCatalog(null, session);
  const embed = { catalog, sessions: { [`${session.campaign.id}/${session.id}`]: session }, images, open: [session.campaign.id, session.id] };
  const title = `${session.campaign.name} — ${session.no ? `#${session.no} ` : ""}${session.title ?? ""}`;
  const escT = title.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escT}</title><style>${css}</style></head>
<body><script>window.CHRONICLE_EMBED=${safeJson(embed)};</script>
<script>${js.replace(/<\/script/gi, "<\\/script")}</script></body></html>`;
}
