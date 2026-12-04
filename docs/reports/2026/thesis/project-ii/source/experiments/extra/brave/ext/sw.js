globalThis.__focusEvents = 0;
chrome.windows.onFocusChanged.addListener(id => { globalThis.__focusEvents++; });
