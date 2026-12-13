/* GM-only book button in the sidebar chat log's control row, beside Foundry's export / clear-chat buttons. */

export const BTN_CLASS = "rutz-chr-open";
const CORE_BTN = '[data-action="export"], [data-action="flush"]';

const inMessage = (el) => !!el.closest(".chat-message, .chat-log");

/**
 * Control row inside the chat log's own element → { box, ref } or null.
 * V13 markup first (#chat-controls holding the export / flush buttons), then any export / flush button of the chat log.
 */
export function findChatControls(root) {
  if (!root?.querySelector) return null;
  const controls = root.querySelector("#chat-controls");
  const scope = controls ? [...controls.querySelectorAll(CORE_BTN)] : [];
  const any = scope.length ? scope : [...root.querySelectorAll(CORE_BTN)].filter((el) => !inMessage(el));
  const ref = any.find((el) => el.dataset.action === "export") ?? any[0];
  return ref?.parentElement ? { box: ref.parentElement, ref } : null;
}

/** Button styled like the reference control: its non-icon classes plus a book icon. */
export function makeButton(ref, label, onClick) {
  const doc = ref.ownerDocument;
  const isFa = (c) => /^fa[srbl]?$|^fa-/.test(c);
  const cls = [...ref.classList];
  const iconOnButton = cls.some(isFa);
  const btn = doc.createElement("button");
  btn.type = "button";
  btn.className = [...cls.filter((c) => !isFa(c)), ...(iconOnButton ? ["fa-solid", "fa-book-open"] : []), BTN_CLASS].join(" ");
  if (!iconOnButton) {
    const i = doc.createElement("i");
    i.className = "fa-solid fa-book-open";
    btn.append(i);
  }
  btn.dataset.tooltip = label;
  btn.setAttribute("aria-label", label);
  btn.addEventListener("click", (ev) => { ev.preventDefault?.(); ev.stopPropagation?.(); onClick(); });
  return btn;
}

/**
 * Put exactly one button into the sidebar chat log `app` (never a popout, never another app).
 * ctx: { isGM, chatApp, label, onClick }. Returns the button or null.
 */
export function syncChatButton(app, ctx) {
  if (!ctx?.isGM || !app || app.isPopout) return null;
  if (ctx.chatApp && app !== ctx.chatApp) return null;
  const root = app.element;
  if (!root?.querySelectorAll) return null;
  const old = [...root.querySelectorAll(`.${BTN_CLASS}`)];
  const found = findChatControls(root);
  const keep = found ? old.find((b) => b.parentElement === found.box) : null;
  for (const b of old) if (b !== keep) b.remove();
  if (!found) return null;
  if (keep) return keep;
  const btn = makeButton(found.ref, ctx.label, ctx.onClick);
  if (found.ref.dataset.action === "export") found.ref.after(btn);
  else found.ref.before(btn);
  return btn;
}

/** Hooks the chat log's own render and the sidebar's collapse / tab change; the chat commands open the window when no button can be placed. */
export function installChatButton(getLabel, onClick) {
  const sync = (app) => {
    try {
      syncChatButton(app, { isGM: !!game.user?.isGM, chatApp: ui.chat, label: getLabel(), onClick });
    } catch (err) {
      console.warn("rutz-chronicle | chat button", err);
    }
  };
  const again = () => setTimeout(() => { if (ui.chat?.rendered) sync(ui.chat); }, 50);
  Hooks.on("renderChatLog", (app) => sync(app));
  // Foundry moves the control row out of the chat log while the sidebar is collapsed or on another tab; it comes back without a render.
  Hooks.on("collapseSidebar", again);
  Hooks.on("changeSidebarTab", again);
  Hooks.once("ready", () => { if (ui.chat?.rendered) sync(ui.chat); });
}
