import { MOD } from "./constants.js";
import { ExportMenu } from "./apps/export-app.js";
import { OnlineMenu } from "./apps/online-app.js";

/* Foundry's settings list shows the export window, the online window and one switch; the online fields live in the online window. */

export function registerSettings() {
  const reg = (key, data) => game.settings.register(MOD, key, data);
  const L = (k) => `RUTZCHR.Settings.${k}`;

  game.settings.registerMenu(MOD, "exportMenu", {
    name: L("Menu.Name"),
    label: L("Menu.Label"),
    hint: L("Menu.Hint"),
    icon: "fa-solid fa-book-open",
    type: ExportMenu,
    restricted: true
  });

  game.settings.registerMenu(MOD, "onlineMenu", {
    name: "RUTZCHR.Online.Menu.Name",
    label: "RUTZCHR.Online.Menu.Label",
    hint: "RUTZCHR.Online.Menu.Hint",
    icon: "fa-solid fa-cloud",
    type: OnlineMenu,
    restricted: true
  });

  reg("repo", { name: L("Repo.Name"), hint: L("Repo.Hint"), scope: "world", config: false, type: String, default: "" });
  reg("branch", { name: L("Branch.Name"), scope: "world", config: false, type: String, default: "main" });
  reg("cfName", { name: L("CfName.Name"), hint: L("CfName.Hint"), scope: "world", config: false, type: String, default: "" });
  reg("siteUrl", { name: L("SiteUrl.Name"), hint: L("SiteUrl.Hint"), scope: "world", config: false, type: String, default: "" });
  reg("token", { name: L("Token.Name"), hint: L("Token.Hint"), scope: "client", config: false, type: String, default: "" });
  reg("stamp", { name: L("Stamp.Name"), hint: L("Stamp.Hint"), scope: "world", config: true, type: Boolean, default: true });

  // Internal state
  reg("campaignName", { scope: "world", config: false, type: String, default: "" });
  reg("campaignId", { scope: "world", config: false, type: String, default: "" });
  reg("lastExport", { scope: "world", config: false, type: Number, default: 0 });
  reg("lastSessionNo", { scope: "world", config: false, type: Number, default: 0 });
  reg("history", { scope: "world", config: false, type: Object, default: { list: [] } });
  reg("crops", { scope: "world", config: false, type: Object, default: {} });
  reg("aliases", { scope: "world", config: false, type: Object, default: {} });
  // true once the GM was pointed to the setup guide (chat card posted or guide opened)
  reg("guideShown", { scope: "world", config: false, type: Boolean, default: false });
  reg("profile", { scope: "client", config: false, type: Object, default: {} });
}
