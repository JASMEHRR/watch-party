// OnePieceIt Camera FX: keyboard shortcuts. Alt+Shift+V vanishes or brings you back; Alt+Shift+2 switches
// Afterimage on or off; Alt+Shift+3 the hand figure. All go to the call tab.
chrome.commands.onCommand.addListener(async (command) => {
  const type = command === 'toggle-vanish' ? 'toggle' : command === 'toggle-afterimage' ? 'afterimage' : command === 'toggle-figure' ? 'figure' : null;
  if (!type) return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.id === undefined) return;
  try {
    await chrome.tabs.sendMessage(tab.id, { type });
  } catch {
    // The tab is not a call site the extension runs on.
  }
});
