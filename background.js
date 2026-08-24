// background.js - Service Worker for AI Requirement Analyzer Chrome Extension

// Enable Side Panel on all tabs
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((error) => console.error("Error setting panel behavior:", error));

chrome.runtime.onInstalled.addListener((details) => {
  console.log("AI Requirement Analyzer Extension installed:", details.reason);
  // Initialize default storage settings
  chrome.storage.local.get(["aiProvider", "autoDetect", "playbackSpeed"], (res) => {
    if (!res.aiProvider) {
      chrome.storage.local.set({
        aiProvider: "smart-builtin", // smart built-in engine (no API key needed, zero latency/rate limit)
        autoDetect: true,
        playbackSpeed: "normal",
        theme: "dark"
      });
    }
  });
});

// Relay messages between content scripts and side panel
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "TRANSCRIPT_CHUNK") {
    // Broadcast received live caption to active side panel views
    chrome.runtime.sendMessage({
      type: "LIVE_TRANSCRIPT_RECEIVED",
      speaker: message.speaker,
      text: message.text,
      timestamp: message.timestamp || new Date().toLocaleTimeString(),
      sourceTabId: sender.tab ? sender.tab.id : null
    }).catch(() => {
      // Side panel may not be open, silently ignore
    });
    sendResponse({ status: "relayed" });
  }

  if (message.type === "OPEN_SIDE_PANEL") {
    if (sender.tab && sender.tab.id) {
      chrome.sidePanel.open({ tabId: sender.tab.id }).catch(err => {
        console.warn("Could not open side panel for tab:", err);
      });
    }
    sendResponse({ status: "opened" });
  }

  return true;
});
