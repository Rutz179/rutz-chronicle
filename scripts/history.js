/* Export history: the newest exports, kept in the hidden world setting "history" as { list: [entry, …] }, newest first.
   entry: { at: ms, no: number|null, title, file, via: "site"|"html", txt?: true } */

export const HISTORY_MAX = 20;

const isEntry = (e) => e && typeof e === "object" && Number.isFinite(e.at);

export function readHistory(raw) {
  const list = Array.isArray(raw?.list) ? raw.list : [];
  return list.filter(isEntry);
}

export function addExport(list, entry, max = HISTORY_MAX) {
  return [entry, ...readHistory({ list })].slice(0, max);
}

/** What one export is remembered as; the file is the HTML file name or the published "campaign/session" id. */
export function exportEntry(session, via, at = Date.now()) {
  const no = Number(session.no);
  return {
    at,
    no: Number.isInteger(no) && no > 0 ? no : null,
    title: String(session.title ?? ""),
    file: via === "html" ? `${session.campaign.id}-${session.id}.html` : `${session.campaign.id}/${session.id}`,
    via,
    ...(session.legacy ? { txt: true } : {})
  };
}

/** The campaign id inside a remembered export's file ("rusthenge-s005.html", "rusthenge/s005"), or "". */
export function campaignOfFile(file) {
  const m = /^(.+)(?:-(?:s\d+|d\d{8})\.html|\/(?:s\d+|d\d{8}))$/.exec(String(file ?? ""));
  return m ? m[1] : "";
}

/** The campaign id of the newest chat export, for a world where none is remembered yet; "" when the list has none. */
export function lastCampaignId(list) {
  for (const e of readHistory({ list })) if (!e.txt && campaignOfFile(e.file)) return campaignOfFile(e.file);
  return "";
}

/** Default session number: the newest chat export's number + 1, else `fallback`. */
export function nextNumber(list, fallback) {
  const last = readHistory({ list }).find((e) => !e.txt);
  return Number.isInteger(last?.no) && last.no > 0 ? last.no + 1 : fallback;
}

export function shortDate(ts, locale) {
  try { return new Date(ts).toLocaleDateString(locale || undefined, { dateStyle: "short" }); }
  catch { return new Date(ts).toLocaleDateString(); }
}

/** Lines for the export window: the last two exports, or only the remembered last export time. */
export function historyLines(list, lastExport, locale) {
  const items = readHistory({ list }).slice(0, 2);
  if (items.length) {
    return items.map((e) => ({
      date: shortDate(e.at, locale),
      no: Number.isInteger(e.no) ? `#${e.no}` : "",
      title: e.title || "",
      file: e.file || "",
      via: e.via === "html" ? "html" : "site"
    }));
  }
  return lastExport ? [{ date: shortDate(lastExport, locale), only: true }] : [];
}
