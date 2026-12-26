/**
 * Rolling opens the chat (owner 2026-12-23): when this user's own dice reach the chat, the sidebar opens on it. Off per
 * player in My settings (pref `chatOnRoll`). Never for someone else's roll, a card without dice, or the GM's initiative
 * rolls (the number is in the Combat tab they are looking at). A chat popped out in its own window is left alone.
 * Verified V14: hook createChatMessage(doc, options, userId); Combat#rollInitiative sets flags.core.initiativeRoll;
 * Sidebar#changeTab / #expanded / #expand (client/applications/sidebar/sidebar.mjs:113, 247, 273).
 */
export function opensChat(message, { byMe, isGM }) {
  if (!byMe || !(message.rolls?.length > 0)) return false;
  return !(isGM && (message.flags?.core?.initiativeRoll === true));
}

export function installChatOnRoll({ env, enabled }) {
  env.Hooks.on("createChatMessage", (message, _options, userId) => {
    if (!enabled() || !opensChat(message, { byMe: userId === env.game.user.id, isGM: env.game.user.isGM === true })) return;
    const { sidebar, chat } = env.ui ?? {};
    if (!sidebar || chat?.popout?.rendered) return;
    if (sidebar.tabGroups?.primary !== "chat") sidebar.changeTab("chat", "primary");
    if (!sidebar.expanded) sidebar.expand();
  });
}
