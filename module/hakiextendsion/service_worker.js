const NATIVE_HOST_NAME = "com.hakinet.kids.browser";
// Chromium browsers normally expose the Chrome API. Cốc Cốc can expose the
// equivalent extension API through `browser`, so prefer the namespace that
// actually provides runtime/nativeMessaging support.
const browserApi = globalThis.chrome?.runtime
  ? globalThis.chrome
  : globalThis.browser;
const INTERNAL_SCHEME_PREFIXES = [
  "chrome://",
  "edge://",
  "about:",
  "file://",
  "chrome-extension://",
  "extension://",
  "devtools://"
];

let nativePort = null;
const lastSentUrlByTab = new Map();

function isTrackableUrl(url) {
  if (typeof url !== "string" || url.length === 0) {
    return false;
  }

  const lowerUrl = url.toLowerCase();
  return !INTERNAL_SCHEME_PREFIXES.some(prefix => lowerUrl.startsWith(prefix));
}

function disconnectNativePort() {
  if (!nativePort) {
    return;
  }

  try {
    nativePort.disconnect();
  } catch (_) {
    // The browser may already have closed the port.
  }

  nativePort = null;
}

function ensureNativePort() {
  if (nativePort) {
    return nativePort;
  }

  try {
    const port = browserApi.runtime.connectNative(NATIVE_HOST_NAME);
    nativePort = port;
    port.onDisconnect.addListener(() => {
      if (nativePort === port) {
        nativePort = null;
      }
    });
    return nativePort;
  } catch (error) {
    console.warn("Hakinet native host connection failed", error);
    nativePort = null;
    return null;
  }
}

function sendActiveTab(tab) {
  if (!tab || !isTrackableUrl(tab.url)) {
    return;
  }

  const previousUrl = lastSentUrlByTab.get(tab.id);
  if (previousUrl === tab.url) {
    return;
  }

  const port = ensureNativePort();
  if (!port) {
    return;
  }

  try {
    port.postMessage({
      type: "activeTab",
      url: tab.url,
      title: tab.title || "",
      tabId: Number.isInteger(tab.id) ? tab.id : -1,
      windowId: Number.isInteger(tab.windowId) ? tab.windowId : -1,
      browser: "chromium",
      timestamp: Date.now()
    });
    // Only the most recent delivery is remembered, so returning to a URL seen
    // earlier (A -> B -> A) is reported again. Remembered after a successful
    // post so a failed send can be retried.
    lastSentUrlByTab.clear();
    lastSentUrlByTab.set(tab.id, tab.url);
  } catch (error) {
    console.warn("Hakinet native host send failed", error);
    disconnectNativePort();
  }
}

async function sendTabById(tabId) {
  try {
    const tab = await browserApi.tabs.get(tabId);
    if (tab && tab.active) {
      sendActiveTab(tab);
    }
  } catch (_) {
    // The tab may have been closed between the event and tabs.get().
  }
}

function sendFocusLost() {
  // The browser lost OS focus: the previous tab is no longer being viewed.
  // Forget the last URL so the same tab is reported again on return.
  lastSentUrlByTab.clear();
  const port = ensureNativePort();
  if (!port) {
    return;
  }

  try {
    port.postMessage({
      type: "focusLost",
      browser: "chromium",
      timestamp: Date.now()
    });
  } catch (error) {
    console.warn("Hakinet native host send failed", error);
    disconnectNativePort();
  }
}

async function sendFocusedTab(windowId) {
  if (windowId === browserApi.windows.WINDOW_ID_NONE) {
    sendFocusLost();
    return;
  }

  try {
    const tabs = await browserApi.tabs.query({ active: true, windowId });
    if (tabs.length > 0) {
      sendActiveTab(tabs[0]);
    }
  } catch (_) {
    // Browser shutdown can reject a query; there is nothing to recover here.
  }
}

async function scanFocusedWindow() {
  try {
    const windows = await browserApi.windows.getAll({ windowTypes: ["normal"] });
    const focusedWindow = windows.find(window => window.focused);
    if (focusedWindow) {
      await sendFocusedTab(focusedWindow.id);
    }
  } catch (_) {
    // The browser may be closing.
  }
}

browserApi.tabs.onActivated.addListener(activeInfo => {
  sendTabById(activeInfo.tabId);
});

browserApi.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (tab.active && (changeInfo.url !== undefined || changeInfo.status === "complete")) {
    sendActiveTab(tab);
  }
});

browserApi.tabs.onReplaced.addListener((addedTabId, removedTabId) => {
  lastSentUrlByTab.delete(removedTabId);
  sendTabById(addedTabId);
});

browserApi.tabs.onRemoved.addListener(tabId => {
  lastSentUrlByTab.delete(tabId);
});

browserApi.windows.onFocusChanged.addListener(windowId => {
  sendFocusedTab(windowId);
});

browserApi.webNavigation.onCommitted.addListener(details => {
  if (details.frameId === 0) {
    sendTabById(details.tabId);
  }
});

browserApi.webNavigation.onHistoryStateUpdated.addListener(details => {
  if (details.frameId === 0) {
    sendTabById(details.tabId);
  }
});

browserApi.runtime.onInstalled.addListener(() => {
  scanFocusedWindow();
});

browserApi.runtime.onStartup.addListener(() => {
  scanFocusedWindow();
});

scanFocusedWindow();
