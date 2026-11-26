// Clicking the extension icon opens the app in a new tab (an extension page is a top-level window, so the Prompt API works).
// Right-click on selected text → "Check with Second Look": the selection is handed over in chrome.storage.session
// (memory only, cleared when the browser closes), never in a URL, and checked on the device as soon as the page opens.
const PANEL = () => chrome.runtime.getURL("panel.html");

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: "second-look", title: "Check with Second Look", contexts: ["selection"] });
});

chrome.contextMenus.onClicked.addListener(async (info) => {
  if (info.menuItemId !== "second-look" || !info.selectionText) return;
  await chrome.storage.session.set({ pending: info.selectionText.slice(0, 8000) });
  await chrome.tabs.create({ url: PANEL() });
});

chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: PANEL() }));
