// sidepanel.js - Real-Time AI Meeting Copilot Controller for ReqLens AI

document.addEventListener("DOMContentLoaded", async () => {
  // Initialize Services
  const aiService = new AIService();
  const reqParser = new RequirementParser();
  const evaluator = new QualityEvaluator();

  // ── App State ──
  let activeTranscript = [];          // Finalized sentence objects
  let detectedClarifications = [];
  let userAnswers = {};
  let currentFilter = "all";
  let isMicActive = false;
  let recognition = null;

  // Sentence dedup: fingerprints of sentences already rendered as FINAL bubbles
  let sentFingerprints = new Set();
  // Interim: one live-typing bubble that gets updated in place
  let interimBubble = null;
  let interimSpeaker = null;

  // Mic sentence tracking
  let micPauseTimer = null;
  let micCumulativeText = "";   // full cumulative text from Web Speech API
  let micSentFingerprints = new Set();  // fingerprints of mic sentences already finalized

  // ── DOM Elements ──
  const navTabs = document.querySelectorAll(".nav-tab");
  const tabPanes = document.querySelectorAll(".tab-pane");
  const themeToggleBtn = document.getElementById("theme-toggle-btn");
  const micToggleBtn = document.getElementById("mic-toggle-btn");
  const clearStreamBtn = document.getElementById("clear-stream-btn");
  const liveSpeakerInput = document.getElementById("live-speaker-input");
  const liveUtteranceInput = document.getElementById("live-utterance-input");
  const sendLiveChunkBtn = document.getElementById("send-live-chunk-btn");
  const connectionStatusLabel = document.getElementById("connection-status-label");
  const badgeStream = document.getElementById("badge-stream");
  const badgeClarify = document.getElementById("badge-clarify");
  const badgeSpecs = document.getElementById("badge-specs");
  const transcriptFeed = document.getElementById("transcript-feed");
  const clarificationsFeed = document.getElementById("clarifications-feed");
  const resolveAllBtn = document.getElementById("resolve-all-btn");
  const frList = document.getElementById("fr-list");
  const nfrList = document.getElementById("nfr-list");
  const frContainer = document.getElementById("fr-container");
  const nfrContainer = document.getElementById("nfr-container");
  const reqFilterBtns = document.querySelectorAll(".req-filter-btn");
  const overallRefinedScore = document.getElementById("overall-refined-score");
  const overallBaselineScore = document.getElementById("overall-baseline-score");
  const overallDeltaBadge = document.getElementById("overall-delta-badge");
  const baselineStatusLabel = document.getElementById("baseline-status-label");
  const metricBarsContainer = document.getElementById("metric-bars-container");
  const diffCardsContainer = document.getElementById("diff-cards-container");

  // ── Utilities ──
  function fp(text) {
    return text.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
  }

  function splitSentences(text) {
    return text.split(/(?<=[.?!])\s+/).map(s => s.trim()).filter(s => s.length > 1);
  }

  function nowTime() {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  // ── Tab Navigation ──
  navTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      navTabs.forEach((t) => t.classList.remove("active"));
      tabPanes.forEach((p) => p.classList.remove("active"));
      tab.classList.add("active");
      const targetPane = document.getElementById(tab.dataset.tab);
      if (targetPane) targetPane.classList.add("active");
    });
  });

  // ── Theme Toggle ──
  themeToggleBtn.addEventListener("click", () => {
    const cur = document.body.getAttribute("data-theme") || "dark";
    const next = cur === "dark" ? "light" : "dark";
    document.body.setAttribute("data-theme", next);
    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set({ theme: next });
    }
  });

  // ═══════════════════════════════════════════════════════════
  // ── LIVE MICROPHONE (Web Speech API) ──
  // Web Speech API also gives cumulative text. We use the same
  // sentence-fingerprint approach to extract only new sentences.
  // ═══════════════════════════════════════════════════════════
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SpeechRecognition) {
    recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    recognition.onresult = (event) => {
      // Build full cumulative text from all results
      let fullText = "";
      for (let i = 0; i < event.results.length; i++) {
        fullText += event.results[i][0].transcript;
      }
      fullText = fullText.trim().replace(/\s+/g, " ");
      if (!fullText || fullText.length < 2) return;

      micCumulativeText = fullText;

      // Split into sentences, find new ones
      const sentences = splitSentences(fullText);
      // Incomplete trailing text (no sentence-ending punctuation)
      const trailing = fullText.replace(/.*[.?!]\s*/g, "").trim();

      // Finalize completed sentences we haven't sent yet
      for (const s of sentences) {
        const f = fp(s);
        if (f.length >= 3 && !micSentFingerprints.has(f)) {
          micSentFingerprints.add(f);
          commitFinalSentence("Live Speaker", s);
        }
      }

      // Show trailing incomplete text as interim
      if (trailing && trailing.length > 1) {
        showInterim("Live Speaker", trailing);
      }

      // If speaker pauses for 1.2s, finalize the trailing text too
      clearTimeout(micPauseTimer);
      micPauseTimer = setTimeout(() => {
        if (trailing && trailing.length > 2) {
          const f = fp(trailing);
          if (f.length >= 3 && !micSentFingerprints.has(f)) {
            micSentFingerprints.add(f);
            commitFinalSentence("Live Speaker", trailing);
          }
        }
      }, 1200);
    };

    recognition.onerror = (err) => {
      const error = err.error || "";
      // "no-speech" and "aborted" are normal during pauses — just let onend restart
      if (error === "no-speech" || error === "aborted") return;
      // Fatal errors: stop the mic
      console.warn("Speech recognition error:", error, err.message || "");
      micToggleBtn.textContent = "🎤 Live Mic: Off";
      micToggleBtn.style.color = "#fda4af";
      isMicActive = false;
      if (error === "not-allowed") {
        connectionStatusLabel.textContent = "⚠️ Microphone permission denied";
      } else if (error === "audio-capture") {
        connectionStatusLabel.textContent = "⚠️ No microphone detected";
      }
    };

    recognition.onend = () => {
      if (isMicActive) {
        try { recognition.start(); } catch (e) {}
      }
    };
  }

  micToggleBtn.addEventListener("click", () => {
    if (!SpeechRecognition) {
      alert("Web Speech API is not supported. Use Google Meet/Zoom captions or type manually.");
      return;
    }
    if (isMicActive) {
      isMicActive = false;
      recognition.stop();
      micToggleBtn.textContent = "🎤 Live Mic: Off";
      micToggleBtn.style.color = "#fda4af";
      connectionStatusLabel.textContent = "Listening: Google Meet / Zoom Captions";
    } else {
      isMicActive = true;
      micCumulativeText = "";
      micSentFingerprints.clear();
      try {
        recognition.start();
        micToggleBtn.textContent = "🔴 Live Mic: Listening";
        micToggleBtn.style.color = "#34d399";
        connectionStatusLabel.textContent = "Listening: Active Microphone";
      } catch (err) {
        console.warn("Could not start mic:", err);
      }
    }
  });

  // ═══════════════════════════════════════════════════════════
  // ── MANUAL TEXT INPUT ──
  // ═══════════════════════════════════════════════════════════
  function sendManualStatement() {
    const speaker = liveSpeakerInput.value.trim() || "Speaker";
    const rawText = liveUtteranceInput.value.trim();
    if (!rawText) return;
    commitFinalSentence(speaker, rawText);
    liveUtteranceInput.value = "";
    liveUtteranceInput.focus();
  }
  sendLiveChunkBtn.addEventListener("click", sendManualStatement);
  liveUtteranceInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") sendManualStatement();
  });

  // ═══════════════════════════════════════════════════════════
  // ── MESSAGES FROM CONTENT SCRIPT (Google Meet / Zoom) ──
  // Content script now sends TRANSCRIPT_INTERIM (live typing)
  // and TRANSCRIPT_FINAL (completed sentence) messages.
  // ═══════════════════════════════════════════════════════════
  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener(async (msg) => {
      if (msg.type === "TRANSCRIPT_INTERIM") {
        connectionStatusLabel.textContent = "🟢 Capturing Meeting Speech...";
        showInterim(msg.speaker || "Meeting Participant", msg.text);
      } else if (msg.type === "TRANSCRIPT_FINAL" || msg.type === "TRANSCRIPT_CHUNK") {
        connectionStatusLabel.textContent = "🟢 Capturing Meeting Speech";
        const f = fp(msg.text || "");
        if (f.length >= 3 && !sentFingerprints.has(f)) {
          commitFinalSentence(msg.speaker || "Meeting Participant", msg.text);
        }
      }
    });
  }

  // ═══════════════════════════════════════════════════════════
  // ── INTERIM: Updates a single live-typing bubble in place ──
  // ═══════════════════════════════════════════════════════════
  function showInterim(speaker, text) {
    if (!text || text.length < 2) return;

    // Clear placeholder on first use
    if (activeTranscript.length === 0 && !interimBubble) {
      transcriptFeed.innerHTML = "";
    }

    // Different speaker → drop old interim bubble
    if (interimBubble && interimSpeaker !== speaker) {
      interimBubble = null;
    }

    if (!interimBubble) {
      interimSpeaker = speaker;
      interimBubble = document.createElement("div");
      interimBubble.className = "transcript-bubble live-typing";
      interimBubble.innerHTML = `
        <div class="speaker-meta">
          <span class="speaker-tag live"><span>●</span> ${speaker}</span>
          <span class="timestamp">${nowTime()}</span>
        </div>
        <div class="bubble-text">${text}</div>
      `;
      transcriptFeed.appendChild(interimBubble);
    } else {
      const el = interimBubble.querySelector(".bubble-text");
      if (el) el.textContent = text;
    }
    transcriptFeed.scrollTop = transcriptFeed.scrollHeight;
  }

  // ═══════════════════════════════════════════════════════════
  // ── FINAL: Locks a sentence as a permanent dialogue bubble ──
  // Runs LLM analysis once per finalized sentence.
  // ═══════════════════════════════════════════════════════════
  async function commitFinalSentence(speaker, text) {
    if (!text || text.length < 2) return;
    const cleaned = text.trim().replace(/\s+/g, " ");
    const f = fp(cleaned);
    if (f.length < 3 || sentFingerprints.has(f)) return;
    sentFingerprints.add(f);

    const lineObj = {
      id: Date.now() + Math.random(),
      speaker: speaker,
      text: cleaned,
      timestamp: nowTime()
    };
    activeTranscript.push(lineObj);
    badgeStream.textContent = activeTranscript.length;

    // LLM Ambiguity Detection with Full Meeting History Context
    const analysis = await aiService.detectAmbiguity(speaker, cleaned, activeTranscript);
    const isVague = analysis && analysis.isVague && analysis.isRequirement !== false;

    // Convert interim bubble to final, or create a new one
    if (interimBubble) {
      interimBubble.classList.remove("live-typing");
      const el = interimBubble.querySelector(".bubble-text");
      if (el) el.textContent = cleaned;
      if (isVague) {
        interimBubble.classList.add("is-vague");
        const pill = document.createElement("div");
        pill.className = "vague-alert-pill";
        pill.innerHTML = `<span>⚠️ Ambiguity:</span> <span>${analysis.domain || 'Unquantified Requirement'}</span>`;
        interimBubble.appendChild(pill);
      }
      interimBubble = null;
      interimSpeaker = null;
    } else {
      renderBubble(lineObj, isVague, analysis);
    }

    if (isVague) handleNewClarification(lineObj, analysis);
    await runDynamicPipeline();
  }

  function renderBubble(line, isVague, analysis) {
    if (activeTranscript.length === 1) transcriptFeed.innerHTML = "";
    const bubble = document.createElement("div");
    bubble.className = `transcript-bubble ${isVague ? "is-vague" : ""}`;
    bubble.innerHTML = `
      <div class="speaker-meta">
        <span class="speaker-tag live"><span>●</span> ${line.speaker}</span>
        <span class="timestamp">${line.timestamp}</span>
      </div>
      <div class="bubble-text">${line.text}</div>
      ${isVague ? `<div class="vague-alert-pill"><span>⚠️ Ambiguity:</span> <span>${analysis.domain || 'Unquantified Requirement'}</span></div>` : ""}
    `;
    transcriptFeed.appendChild(bubble);
    transcriptFeed.scrollTop = transcriptFeed.scrollHeight;
  }

  // ── Clear All ──
  clearStreamBtn.addEventListener("click", () => {
    activeTranscript = [];
    detectedClarifications = [];
    userAnswers = {};
    sentFingerprints.clear();
    micSentFingerprints.clear();
    micCumulativeText = "";
    interimBubble = null;
    interimSpeaker = null;

    transcriptFeed.innerHTML = `
      <div class="transcript-bubble" style="text-align: center; color: var(--text-muted); font-size: 12px; padding: 28px;">
        🟢 <strong>ReqLens AI Ready</strong><br/>
        Turn on Closed Captions in <strong>Google Meet</strong> or <strong>Zoom</strong>, or click <strong>"🎤 Live Mic"</strong> or type a statement above to analyze any real meeting live.
      </div>
    `;
    clarificationsFeed.innerHTML = `
      <div style="text-align:center; padding: 30px; color: var(--text-muted); font-size: 12px;">
        No vague statements detected yet. As participants speak, AI will generate clarification questions here.
      </div>
    `;
    frList.innerHTML = `<div style="text-align:center; padding: 20px; color: var(--text-muted); font-size: 12px;">No Functional Requirements extracted yet.</div>`;
    nfrList.innerHTML = `<div style="text-align:center; padding: 20px; color: var(--text-muted); font-size: 12px;">No Non-Functional Requirements extracted yet.</div>`;
    metricBarsContainer.innerHTML = `<div style="text-align:center; padding: 15px; color: var(--text-muted); font-size: 12px;">Awaiting meeting transcript.</div>`;
    diffCardsContainer.innerHTML = `<div style="text-align: center; color: var(--text-muted); font-size: 12px; padding: 16px;">Awaiting requirements to render diffs.</div>`;
    badgeStream.textContent = "0";
    badgeClarify.textContent = "0";
    badgeSpecs.textContent = "0";
    overallRefinedScore.innerHTML = `0<span style="font-size: 15px; color: var(--text-muted);">/100</span>`;
    overallBaselineScore.textContent = `0/100`;
    overallDeltaBadge.textContent = `▲ +0% Net Efficiency Gain`;
    baselineStatusLabel.textContent = "Awaiting Ingestion";
  });

  // ═══════════════════════════════════════════════════════════
  // ── CLARIFICATION HUB ──
  // ═══════════════════════════════════════════════════════════
  function handleNewClarification(line, analysis) {
    if (detectedClarifications.length === 0) clarificationsFeed.innerHTML = "";
    const questionObj = {
      id: `CLARIFY-${line.id || Date.now()}`,
      lineId: line.id,
      speaker: line.speaker,
      utterance: line.text,
      domain: analysis.domain || "Requirement Specification",
      reason: analysis.ambiguityReason || "Lacks quantifiable metrics.",
      question: analysis.clarificationQuestion || "Please provide exact specification numbers.",
      suggestedAnswers: analysis.suggestedAnswers || ["Define measurable acceptance criteria", "Specify exact SLA numbers"]
    };
    if (!detectedClarifications.some(c => c.question === questionObj.question)) {
      detectedClarifications.push(questionObj);
      renderClarificationCard(questionObj);
      badgeClarify.textContent = detectedClarifications.length;
    }
  }

  function renderClarificationCard(q) {
    const card = document.createElement("div");
    card.className = "question-card";
    card.id = `card-${q.id}`;
    const chipsHtml = q.suggestedAnswers.map((ans, idx) => `
      <div class="answer-chip" data-qid="${q.id}" data-answer="${ans.replace(/"/g, '&quot;')}">
        <strong>Option ${idx + 1}:</strong> ${ans}
      </div>
    `).join("");
    card.innerHTML = `
      <div class="question-header">
        <span class="question-category">${q.domain}</span>
        <span style="font-size: 10px; color: var(--text-muted);">Speaker: ${q.speaker}</span>
      </div>
      <div class="ambiguity-context">
        <strong>Context:</strong> "${q.utterance}"<br/>
        <span style="color: #fda4af;"><strong>Why Vague:</strong> ${q.reason}</span>
      </div>
      <div class="question-prompt">❓ ${q.question}</div>
      <div class="chips-wrapper">
        <span class="suggested-chips-label">Select Stakeholder Clarification:</span>
        ${chipsHtml}
      </div>
      <div class="custom-answer-row">
        <input type="text" class="custom-input" placeholder="Or type stakeholder reply..." id="input-${q.id}" />
        <button class="btn-primary apply-answer-btn" data-qid="${q.id}" style="padding: 5px 10px; font-size: 11px;">Apply</button>
      </div>
    `;
    card.querySelectorAll(".answer-chip").forEach(chip => {
      chip.addEventListener("click", () => {
        const qid = chip.dataset.qid;
        const answer = chip.dataset.answer;
        card.querySelectorAll(".answer-chip").forEach(c => c.classList.remove("selected"));
        chip.classList.add("selected");
        document.getElementById(`input-${qid}`).value = answer;
        userAnswers[qid] = answer;
        runDynamicPipeline();
      });
    });
    card.querySelector(".apply-answer-btn").addEventListener("click", () => {
      const customVal = document.getElementById(`input-${q.id}`).value.trim();
      if (customVal) { userAnswers[q.id] = customVal; runDynamicPipeline(); }
    });
    clarificationsFeed.appendChild(card);
  }

  resolveAllBtn.addEventListener("click", () => {
    detectedClarifications.forEach(q => {
      if (q.suggestedAnswers && q.suggestedAnswers.length > 0) {
        const ans = q.suggestedAnswers[0];
        userAnswers[q.id] = ans;
        const card = document.getElementById(`card-${q.id}`);
        if (card) {
          const chip = card.querySelector(".answer-chip");
          if (chip) chip.classList.add("selected");
          const input = card.querySelector(".custom-input");
          if (input) input.value = ans;
        }
      }
    });
    runDynamicPipeline();
  });

  // ═══════════════════════════════════════════════════════════
  // ── DYNAMIC AI PIPELINE ──
  // ═══════════════════════════════════════════════════════════
  async function runDynamicPipeline() {
    let baseline = null;
    if (aiService.hasActiveKey) {
      try { baseline = await aiService.extractRequirementsWithLLM(activeTranscript); } catch (err) { console.warn("LLM extraction fallback:", err); }
    }
    if (!baseline || !baseline.functional) baseline = reqParser.extractFromTranscript(activeTranscript);

    let refined = null;
    if (aiService.hasActiveKey && Object.keys(userAnswers).length > 0) {
      try { refined = await aiService.refineRequirementsWithLLM(baseline, userAnswers); } catch (err) { console.warn("LLM refinement fallback:", err); }
    }
    if (!refined || !refined.functional) refined = reqParser.refineWithClarifications(baseline, userAnswers);

    const baselineEval = evaluator.evaluate(baseline, false);
    const refinedEval = evaluator.evaluate(refined, Object.keys(userAnswers).length > 0);
    const comparison = evaluator.generateComparison(baselineEval, refinedEval);

    // Render FRs
    frList.innerHTML = refined.functional.length === 0
      ? `<div style="text-align:center; padding: 20px; color: var(--text-muted); font-size: 12px;">No Functional Requirements extracted yet.</div>`
      : refined.functional.map(fr => `
        <div class="req-card">
          <div class="req-card-top"><span class="req-id">${fr.id}</span><span class="req-category-tag">${fr.category || 'Core Capability'}</span></div>
          <div class="req-title">${fr.title}</div>
          <div class="req-desc">${fr.description}</div>
          ${fr.vagueFactors ? `<div style="font-size:10.5px; color:#fda4af;">⚠️ ${fr.vagueFactors}</div>` : ""}
          ${fr.acceptanceCriteria ? `<ul class="ac-list" style="margin-top:3px;">${fr.acceptanceCriteria.map(ac => `<li>${ac}</li>`).join("")}</ul>` : ""}
        </div>
      `).join("");

    // Render NFRs
    nfrList.innerHTML = refined.nonFunctional.length === 0
      ? `<div style="text-align:center; padding: 20px; color: var(--text-muted); font-size: 12px;">No Non-Functional Requirements extracted yet.</div>`
      : refined.nonFunctional.map(nfr => `
        <div class="req-card">
          <div class="req-card-top"><span class="req-id">${nfr.id}</span><span class="req-category-tag" style="background:rgba(6,182,212,0.15);color:#38bdf8;">${nfr.category}</span></div>
          <div class="req-title">${nfr.title}</div>
          <div class="req-desc">${nfr.description}</div>
          ${nfr.measurableSLA ? `<div class="req-sla-box"><strong>⚡ SLA:</strong> ${nfr.measurableSLA}<br/><span style="color:var(--text-muted);font-size:10px;">Verification: ${nfr.verificationMethod}</span></div>`
            : (nfr.vagueFactors ? `<div style="font-size:10.5px;color:#fda4af;">⚠️ ${nfr.vagueFactors}</div>` : "")}
        </div>
      `).join("");

    badgeSpecs.textContent = refined.functional.length + refined.nonFunctional.length;
    overallRefinedScore.innerHTML = `${refinedEval.overallQualityIndex}<span style="font-size:15px;color:var(--text-muted);">/100</span>`;
    overallBaselineScore.textContent = `${baselineEval.overallQualityIndex}/100`;
    overallDeltaBadge.textContent = `▲ +${comparison.deltaOverall}% Net Efficiency Gain`;
    baselineStatusLabel.textContent = baselineEval.overallQualityIndex > 0 ? "High Ambiguity / Raw" : "Awaiting Meeting Ingestion";

    if (refinedEval.breakdown && refinedEval.breakdown.length > 0) {
      metricBarsContainer.innerHTML = refinedEval.breakdown.map((item, idx) => {
        const baseItem = baselineEval.breakdown[idx] || { score: 0 };
        const delta = Math.max(0, item.score - baseItem.score);
        return `
          <div class="metric-bar-item">
            <div class="metric-label-row">
              <span><strong>${item.name}</strong> (${item.status})</span>
              <span>${baseItem.score}% &rarr; <strong>${item.score}%</strong> <span style="color:#10b981;">(+${delta}%)</span></span>
            </div>
            <div class="progress-track"><div class="progress-fill refined" style="width:${item.score}%;"></div></div>
            <div style="font-size:9.5px;color:var(--text-muted);">${item.rationale}</div>
          </div>
        `;
      }).join("");
    }

    // Only show diff section AFTER stakeholder answers are provided
    if (Object.keys(userAnswers).length > 0) {
      renderOldVsNewDiff(baseline, refined);
    } else {
      diffCardsContainer.innerHTML = `
        <div style="text-align:center;color:var(--text-muted);font-size:12px;padding:24px;">
          <div style="font-size:24px;margin-bottom:8px;">📋</div>
          <strong>Waiting for Stakeholder Clarifications</strong><br/>
          <span style="font-size:11px;">Answer the clarification questions in the "Clarify" tab to see the Old (Baseline) vs. New (Refined) requirement diff here.</span>
        </div>
      `;
    }
  }

  function renderOldVsNewDiff(baseline, refined) {
    const allBase = [...(baseline.functional || []), ...(baseline.nonFunctional || [])];
    const allRef = [...(refined.functional || []), ...(refined.nonFunctional || [])];

    // Filter to ONLY items that were actually transformed by stakeholder decisions!
    const diffPairs = [];
    allBase.forEach((baseItem, idx) => {
      const refItem = allRef[idx] || baseItem;
      const isRefined = Boolean(refItem.measurableSLA || (refItem.acceptanceCriteria && refItem.acceptanceCriteria.length > 0));
      const oldDesc = (baseItem.description || baseItem.rawStatement || "").trim();
      const newDesc = (refItem.description || refItem.rawStatement || "").trim();
      const hasChanged = oldDesc !== newDesc || isRefined;

      if (hasChanged && (oldDesc !== newDesc || isRefined)) {
        diffPairs.push({ baseItem, refItem, isRefined, oldDesc, newDesc });
      }
    });

    if (diffPairs.length === 0) {
      diffCardsContainer.innerHTML = `
        <div style="text-align:center;color:var(--text-muted);font-size:12px;padding:24px;">
          <div style="font-size:24px;margin-bottom:8px;">💡</div>
          <strong>No Transformed Requirements Yet</strong><br/>
          <span style="font-size:11px;">Select an option in the "Clarify" tab to quantify a vague requirement and view the before-and-after transformation here.</span>
        </div>
      `;
      return;
    }

    diffCardsContainer.innerHTML = diffPairs.map(({ baseItem, refItem, isRefined, oldDesc, newDesc }, idx) => {
      return `
        <div class="req-card" style="border-left: 3px solid #10b981;">
          <div class="req-card-top">
            <span class="req-id">${baseItem.id || `REQ-${idx+1}`}</span>
            <span class="req-category-tag" style="background:rgba(56,189,248,0.12);color:#38bdf8;">${baseItem.category || 'General'}</span>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:5px;">
            <!-- Old Baseline Column -->
            <div style="background:rgba(244,63,94,0.06);border:1px solid rgba(244,63,94,0.2);border-radius:6px;padding:8px;">
              <div style="font-size:10px;font-weight:700;color:#fda4af;text-transform:uppercase;">❌ Old Baseline (Untestable)</div>
              <div style="font-size:11.5px;color:var(--text-primary);margin-top:4px;line-height:1.4;">${oldDesc}</div>
              ${baseItem.vagueFactors ? `<div style="font-size:10px;color:#fda4af;margin-top:4px;">⚠️ <strong>Ambiguity:</strong> ${baseItem.vagueFactors}</div>` : `<div style="font-size:10px;color:var(--text-muted);margin-top:4px;">Unquantified baseline</div>`}
            </div>
            <!-- New Refined Column -->
            <div style="background:rgba(16,185,129,0.06);border:1px solid rgba(16,185,129,0.25);border-radius:6px;padding:8px;">
              <div style="font-size:10px;font-weight:700;color:#6ee7b7;text-transform:uppercase;">✅ New Refined (Quantified)</div>
              <div style="font-size:11.5px;color:var(--text-primary);margin-top:4px;line-height:1.4;">${newDesc}</div>
              ${refItem.measurableSLA ? `
                <div style="font-size:10px;color:#6ee7b7;margin-top:4px;background:rgba(16,185,129,0.12);padding:3px 6px;border-radius:4px;">
                  ⚡ <strong>SLA / Metric:</strong> ${refItem.measurableSLA}
                </div>
              ` : (refItem.acceptanceCriteria ? `
                <div style="font-size:10px;color:#6ee7b7;margin-top:4px;">
                  ✓ <strong>Criteria:</strong> ${refItem.acceptanceCriteria[0]}
                </div>
              ` : `<div style="font-size:10px;color:#6ee7b7;margin-top:4px;">✓ Quantified with stakeholder decision</div>`)}
            </div>
          </div>
        </div>
      `;
    }).join("");
  }

  // ── Filter Handlers ──
  reqFilterBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      reqFilterBtns.forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      currentFilter = btn.dataset.filter;
      frContainer.style.display = (currentFilter === "nfr") ? "none" : "flex";
      nfrContainer.style.display = (currentFilter === "fr") ? "none" : "flex";
    });
  });
});
