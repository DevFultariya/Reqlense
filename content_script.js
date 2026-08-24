// content_script.js - Sentence-Level Delta Extractor for Google Meet & Zoom
// Solves: Meet's cumulative caption element + speech recognition rewrites

(function () {
  console.log("ReqLens AI: Sentence extractor active on", window.location.hostname);

  let isContextValid = true;
  let sentFingerprints = new Set();   // fingerprints of sentences already sent as FINAL
  let lastRawText = "";               // last raw cumulative text seen
  let pauseTimer = null;              // timer for speaker pause detection
  let activeObservers = [];

  // ── Extension Lifecycle Guard ──
  function alive() {
    if (!isContextValid) return false;
    try {
      return !!(window.chrome && window.chrome.runtime && window.chrome.runtime.id
                && typeof window.chrome.runtime.sendMessage === "function");
    } catch (e) {
      kill();
      return false;
    }
  }

  function kill() {
    isContextValid = false;
    activeObservers.forEach(o => { try { o.disconnect(); } catch (e) {} });
    activeObservers = [];
  }

  function send(msg) {
    if (!alive()) return;
    try {
      window.chrome.runtime.sendMessage(msg, () => {
        try { void window.chrome.runtime.lastError; } catch (e) {}
      });
    } catch (e) { kill(); }
  }

  // ── Sentence Utilities ──
  function splitSentences(text) {
    // Split on sentence-ending punctuation, keeping the delimiter with the sentence
    return text
      .split(/(?<=[.?!])\s+/)
      .map(s => s.trim())
      .filter(s => s.length > 1);
  }

  function fingerprint(sentence) {
    // Lowercase, strip punctuation, collapse spaces → first 40 chars as fingerprint
    return sentence.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
  }

  // ── Core Caption Processor ──
  // Called every time Meet/Zoom's caption DOM changes
  function onCaptionChange(speaker, fullCumulativeText) {
    if (!alive() || !fullCumulativeText) return;

    const text = fullCumulativeText.trim().replace(/\s+/g, " ");
    if (!text || text.length < 2 || text === lastRawText) return;
    lastRawText = text;

    const cleanSpeaker = (speaker && speaker.trim()) ? speaker.trim() : "Meet Speaker";
    const sentences = splitSentences(text);
    if (sentences.length === 0) return;

    // Find new sentences that haven't been finalized yet
    const newSentences = [];
    for (let i = 0; i < sentences.length; i++) {
      const fp = fingerprint(sentences[i]);
      if (fp.length < 3) continue;
      if (!sentFingerprints.has(fp)) {
        newSentences.push(sentences[i]);
      }
    }

    if (newSentences.length === 0) return;

    // The LAST new sentence might still be incomplete (speaker is mid-word)
    // Send it as INTERIM (will update in-place in sidepanel)
    const activeSentence = newSentences[newSentences.length - 1];

    // Any sentences BEFORE the last one are complete → finalize them immediately
    for (let i = 0; i < newSentences.length - 1; i++) {
      finalizeSentence(cleanSpeaker, newSentences[i]);
    }

    // Send the active (possibly incomplete) sentence as interim
    send({
      type: "TRANSCRIPT_INTERIM",
      speaker: cleanSpeaker,
      text: activeSentence,
      timestamp: now()
    });

    // When speaker pauses for 1.2s, finalize the active sentence too
    clearTimeout(pauseTimer);
    pauseTimer = setTimeout(() => {
      finalizeSentence(cleanSpeaker, activeSentence);
    }, 1200);
  }

  function finalizeSentence(speaker, sentence) {
    if (!sentence || sentence.length < 2) return;
    const fp = fingerprint(sentence);
    if (fp.length < 3 || sentFingerprints.has(fp)) return;

    sentFingerprints.add(fp);
    console.log(`[ReqLens AI] ${speaker}: "${sentence}"`);

    send({
      type: "TRANSCRIPT_FINAL",
      speaker: speaker,
      text: sentence,
      timestamp: now()
    });
  }

  function now() {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  // ── Floating Status Badge ──
  function injectBadge() {
    if (document.getElementById("reqlens-badge")) return;
    const el = document.createElement("div");
    el.id = "reqlens-badge";
    el.innerHTML = `<div style="
      position:fixed; bottom:24px; left:24px; z-index:999999;
      background:rgba(15,23,42,0.94); color:#f8fafc;
      border:1px solid #38bdf8; border-radius:24px; padding:7px 14px;
      font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;
      font-size:12px; font-weight:600; display:flex; align-items:center; gap:8px;
      box-shadow:0 8px 24px rgba(0,0,0,0.45); backdrop-filter:blur(10px);
      cursor:pointer; user-select:none;">
      <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#22c55e;box-shadow:0 0 10px #22c55e;"></span>
      <span>ReqLens AI: Listening</span>
    </div>`;
    el.addEventListener("click", () => send({ type: "OPEN_SIDE_PANEL" }));
    document.body.appendChild(el);
  }

  // ── Google Meet Observer ──
  function observeMeet() {
    const obs = new MutationObserver(() => {
      if (!alive()) return;
      const nodes = document.querySelectorAll(".iTTPOb, div[jsname='YS77Ge'], .VbkSUe");
      nodes.forEach(node => {
        const textEl = node.querySelector(".nMepEd, .bh4Kkd, span:last-child");
        const spkEl  = node.querySelector(".zs75Bi, .NWadxf, .CNusmb, span:first-child");
        const text = textEl ? textEl.innerText : node.innerText;
        const speaker = spkEl ? spkEl.innerText : "Meet Speaker";
        if (text && text.trim().length > 1) onCaptionChange(speaker, text);
      });
    });
    obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    activeObservers.push(obs);
  }

  // ── Zoom Observer ──
  function observeZoom() {
    const obs = new MutationObserver(() => {
      if (!alive()) return;
      [".caption-text", ".meeting-app__subtitles", ".cc-text-item",
       ".transcript-item", "div[aria-live='polite']"].forEach(sel => {
        document.querySelectorAll(sel).forEach(el => {
          const text = el.innerText || el.textContent;
          if (text && text.trim().length > 1) {
            let speaker = "Zoom Participant";
            const se = el.closest(".transcript-item")?.querySelector(".speaker-name")
                     || el.parentElement?.querySelector(".name");
            if (se) speaker = se.innerText.trim();
            onCaptionChange(speaker, text);
          }
        });
      });
    });
    obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    activeObservers.push(obs);
  }

  // ── Init ──
  function init() {
    const host = window.location.hostname;
    if (host.includes("meet.google.com")) observeMeet();
    else if (host.includes("zoom.us")) observeZoom();
    injectBadge();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
