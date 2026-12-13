import { MOD, esc, getSetting } from "./constants.js";
import { registerSettings } from "./settings.js";
import { ExportApp } from "./apps/export-app.js";
import { GuideApp } from "./apps/guide-app.js";
import { OnlineApp } from "./apps/online-app.js";
import { rememberConn } from "./profile.js";
import { maybePostCard, installCard } from "./online-card.js";
import { stampedImage, imageForSpeaker } from "./images.js";
import { installChatButton } from "./chat-button.js";

Hooks.once("init", () => {
  registerSettings();
  game.keybindings.register(MOD, "open", {
    name: "RUTZCHR.Open",
    editable: [],
    restricted: true,
    onDown: () => { ExportApp.open(); return true; }
  });
  game.modules.get(MOD).api = {
    open: (opts) => ExportApp.open(opts),
    guide: (lang) => GuideApp.open(lang),
    online: () => OnlineApp.open(),
    mark: (title) => createMark(title)
  };
});

/* Nothing online is asked at start-up: a connected world keeps its connection in the browser,
   any other world gets one whispered card that opens the setup guide. */
Hooks.once("ready", async () => {
  if (!game.user.isGM) return;
  try {
    if (getSetting("repo")) await rememberConn();
    else await maybePostCard();
  } catch (err) {
    console.warn(`${MOD} | ready`, err);
  }
});
installCard(() => GuideApp.open());

/* Remember the speaker's picture on every new message, so later exports still
   find it after tokens or actors are deleted. */
Hooks.on("preCreateChatMessage", (message) => {
  try {
    if (!getSetting("stamp") || stampedImage(message)) return;
    const sp = message.speaker ?? {};
    const actor = ChatMessage.getSpeakerActor(sp);
    const scene = sp.scene ? game.scenes.get(sp.scene) : null;
    const token = scene && sp.token ? scene.tokens.get(sp.token) : null;
    if (!actor && !token) return;
    const cand = imageForSpeaker({ token, actor });
    if (!cand) return;
    message.updateSource({ [`flags.${MOD}`]: { img: cand.src, mode: cand.mode, scale: cand.scale } });
  } catch (err) {
    console.warn(`${MOD} | stamp failed`, err);
  }
});

/* /장면 제목  or  /scene Title  → chapter marker (shows up as a table of contents on the site) */
const MARK_CMD = /^\/(장면|scene|chapter)\s+(.+)$/is;

async function createMark(title) {
  const tl = String(title ?? "").trim().slice(0, 120);
  if (!tl) return;
  return ChatMessage.create({
    content: `<div class="rutz-chr-mark"><span>${esc(tl)}</span></div>`,
    speaker: { alias: game.i18n.localize("RUTZCHR.Mark.Speaker") },
    flags: { [MOD]: { mark: tl } }
  });
}

Hooks.on("chatMessage", (_log, text) => {
  const m = String(text ?? "").trim().match(MARK_CMD);
  if (!m) return true;
  createMark(m[2]);
  return false;
});

/* Book button in the chat log's control row. */
installChatButton(() => game.i18n.localize("RUTZCHR.Open"), () => ExportApp.open());

/* /기록, /chronicle, /記録 → open the export window */
const OPEN_CMD = /^\/(기록|chronicle|記録)\s*$/i;
Hooks.on("chatMessage", (_log, text) => {
  if (!OPEN_CMD.test(String(text ?? "").trim())) return true;
  ExportApp.open();
  return false;
});
