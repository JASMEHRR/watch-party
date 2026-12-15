// OnePieceIt Camera FX: the keyboard shortcut (Alt+Shift+V) tells the open call tab to vanish or come back.
chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-vanish') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.id === undefined) return;
  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'toggle' });
  } catch {
    // The tab is not a call site the extension runs on.
  }
});
