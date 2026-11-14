// Bấm icon extension → mở trang thử trong tab mới (trang extension là top-level window, Prompt API dùng được).
chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: chrome.runtime.getURL("panel.html") }));
