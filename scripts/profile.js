import { MOD, t, esc, getSetting, setSetting } from "./constants.js";

/*
 * Connection settings are per world; the last working set is kept in this browser (or a JSON file) so other worlds can reuse it.
 * The GitHub token is a client setting, already shared by every world in this browser.
 */

const KIND = "rutz-chronicle-connection";
const STR_KEYS = ["repo", "branch", "cfName", "siteUrl"];
const { DialogV2 } = foundry.applications.api;

const current = () => Object.fromEntries([...STR_KEYS, "stamp"].map((k) => [k, getSetting(k)]));
const label = (c) => (c?.repo ? [c.repo, c.cfName].filter(Boolean).join(" · ") : t("Transfer.None"));
const same = (a, b) => STR_KEYS.every((k) => (a?.[k] || "") === (b?.[k] || ""));

export function savedConn() {
  const p = getSetting("profile");
  return p && typeof p.repo === "string" && p.repo ? p : null;
}

/** Store this world's working connection in the browser (GM only, only when set). */
export async function rememberConn() {
  if (!game.user.isGM) return;
  const c = current();
  if (!c.repo || same(c, savedConn())) return;
  await setSetting("profile", c);
}

async function applyConn(p) {
  for (const k of STR_KEYS) if (typeof p[k] === "string") await setSetting(k, p[k].trim());
  if (typeof p.stamp === "boolean") await setSetting("stamp", p.stamp);
  if (typeof p.token === "string" && p.token.trim()) await setSetting("token", p.token.trim());
  await rememberConn();
  ui.notifications.info(t("Transfer.Applied", { repo: p.repo }));
  if (!getSetting("token")) ui.notifications.warn(t("Transfer.NoToken"));
  for (const id of ["rutz-chronicle-export", "rutz-chronicle-online"]) foundry.applications.instances?.get?.(id)?.render?.();
}

function exportFile(withToken) {
  const data = { kind: KIND, v: 1, ...current() };
  if (withToken && getSetting("token")) data.token = getSetting("token");
  const save = foundry.utils.saveDataToFile ?? globalThis.saveDataToFile;
  save(JSON.stringify(data, null, 2), "application/json", "chronicle-connection.json");
}

function importFile() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".json,application/json";
  input.onchange = async () => {
    const f = input.files?.[0];
    if (!f) return;
    let data = null;
    try { data = JSON.parse(await f.text()); } catch { data = null; }
    if (!data || data.kind !== KIND || typeof data.repo !== "string" || !data.repo) {
      ui.notifications.error(t("Transfer.BadFile"));
      return;
    }
    await applyConn(data);
  };
  input.click();
}

export async function openTransfer() {
  const cur = current();
  const saved = savedConn();
  const buttons = [];
  if (saved && !same(saved, cur)) buttons.push({ action: "saved", icon: "fa-solid fa-plug", label: t("Transfer.UseSaved") });
  buttons.push({ action: "import", icon: "fa-solid fa-file-import", label: t("Transfer.Import"), default: !buttons.length });
  if (cur.repo) {
    buttons.push({
      action: "export", icon: "fa-solid fa-file-export", label: t("Transfer.Export"),
      callback: (_ev, button) => ({ export: true, token: !!button.form?.elements?.withToken?.checked })
    });
  }
  const content = `<div class="rutz-chr-transfer">
      <p class="hint">${t("Transfer.Hint")}</p>
      <dl>
        <dt>${t("Transfer.World")}</dt><dd>${esc(label(cur))}</dd>
        <dt>${t("Transfer.Browser")}</dt><dd>${esc(label(saved))}</dd>
      </dl>
      ${cur.repo ? `<label class="check"><input type="checkbox" name="withToken"> ${t("Transfer.WithToken")}</label>` : ""}
    </div>`;
  const res = await DialogV2.wait({
    window: { title: t("Transfer.Title"), icon: "fa-solid fa-right-left" },
    position: { width: 440 },
    content,
    buttons,
    rejectClose: false
  });
  if (res === "saved") await applyConn(saved);
  else if (res === "import") importFile();
  else if (res?.export) exportFile(res.token);
}
