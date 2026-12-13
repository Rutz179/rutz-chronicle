/* One whispered chat card per world that points the GM to the setup guide for keeping logs online. */
import { MOD, t, getSetting, setSetting } from "./constants.js";

export const CARD_BTN = "rutz-chr-card-guide";

/** Post only for the active GM, once per world, and only while nothing online is set up. */
export function shouldPostCard({ isGM, isActiveGM, repo, shown }) {
  return !!isGM && isActiveGM !== false && !repo && !shown;
}

export function cardHtml() {
  return `<div class="rutz-chr-card"><p>${t("Card.Text")}</p>`
    + `<button type="button" class="${CARD_BTN}"><i class="fa-solid fa-signs-post"></i> ${t("Card.Button")}</button></div>`;
}

const activeGM = () => {
  try {
    const a = game.users?.activeGM;
    return a ? a.id === game.user.id : true;
  } catch { return true; }
};

export async function maybePostCard() {
  const ok = shouldPostCard({ isGM: game.user?.isGM, isActiveGM: activeGM(), repo: getSetting("repo"), shown: getSetting("guideShown") });
  if (!ok) return false;
  await setSetting("guideShown", true);
  const gms = (game.users?.filter?.((u) => u.isGM) ?? []).map((u) => u.id);
  await ChatMessage.create({
    content: cardHtml(),
    speaker: { alias: t("Card.Speaker") },
    whisper: gms.length ? gms : [game.user.id],
    flags: { [MOD]: { card: true } }
  });
  return true;
}

/** Connect the card's button each time Foundry draws the message. */
export function wireCard(message, html, open) {
  if (!message?.flags?.[MOD]?.card || !html?.querySelector) return false;
  const btn = html.querySelector(`.${CARD_BTN}`);
  if (!btn) return false;
  btn.addEventListener("click", (ev) => { ev.preventDefault?.(); ev.stopPropagation?.(); open(); });
  return true;
}

export function installCard(open) {
  Hooks.on("renderChatMessageHTML", (message, html) => {
    try { wireCard(message, html, open); } catch (err) { console.warn(`${MOD} | card`, err); }
  });
}
