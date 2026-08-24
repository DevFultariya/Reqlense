// popup.js - Launches side panel on current tab

document.addEventListener("DOMContentLoaded", () => {
  const launchBtn = document.getElementById("launch-sidepanel-btn");

  launchBtn.addEventListener("click", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab) {
        await chrome.sidePanel.open({ tabId: tab.id });
        window.close();
      }
    } catch (err) {
      console.warn("Side panel open error:", err);
      // Fallback: Open sidepanel.html in a tab if sidePanel API is restricted
      chrome.tabs.create({ url: chrome.runtime.getURL("sidepanel.html") });
    }
  });
});
