// Clicking the extension icon opens the app in a new tab (an extension page is a top-level window, so the Prompt API works).
chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: chrome.runtime.getURL("panel.html") }));
