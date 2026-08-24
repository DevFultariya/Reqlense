// transcript_engine.js - Handles live Zoom/Meet ingestion and Interactive Meeting Simulator

class TranscriptEngine {
  constructor() {
    this.dialogue = [];
    this.currentIndex = 0;
    this.isPlaying = false;
    this.playbackTimer = null;
    this.speed = 1500; // ms per utterance
    this.listeners = {
      onLine: [],
      onComplete: [],
      onReset: []
    };
    this.loadDefaultScenario();
  }

  loadDefaultScenario() {
    if (typeof window !== "undefined" && window.PDF_ASSIGNMENT_SCENARIO) {
      this.dialogue = JSON.parse(JSON.stringify(window.PDF_ASSIGNMENT_SCENARIO.dialogue));
    }
  }

  loadCustomTranscript(rawText) {
    this.reset();
    const lines = rawText.split("\n").map(l => l.trim()).filter(l => l.length > 0);
    this.dialogue = lines.map((line, idx) => {
      let speaker = "Stakeholder";
      let text = line;
      if (line.includes(":")) {
        const parts = line.split(":");
        speaker = parts[0].trim();
        text = parts.slice(1).join(":").trim();
      }
      return {
        id: idx + 1,
        speaker,
        text,
        isVague: false
      };
    });
  }

  addEventListener(event, callback) {
    if (this.listeners[event]) {
      this.listeners[event].push(callback);
    }
  }

  _notify(event, data) {
    if (this.listeners[event]) {
      this.listeners[event].forEach(cb => cb(data));
    }
  }

  setSpeed(speedOption) {
    if (speedOption === "fast") this.speed = 700;
    else if (speedOption === "instant") this.speed = 50;
    else this.speed = 1500;
  }

  start() {
    if (this.isPlaying) return;
    this.isPlaying = true;
    this._tick();
  }

  pause() {
    this.isPlaying = false;
    if (this.playbackTimer) {
      clearTimeout(this.playbackTimer);
      this.playbackTimer = null;
    }
  }

  reset() {
    this.pause();
    this.currentIndex = 0;
    this._notify("onReset", {});
  }

  stepForward() {
    if (this.currentIndex < this.dialogue.length) {
      const line = this.dialogue[this.currentIndex];
      this.currentIndex++;
      this._notify("onLine", {
        line,
        index: this.currentIndex,
        total: this.dialogue.length,
        isLast: this.currentIndex >= this.dialogue.length
      });
      if (this.currentIndex >= this.dialogue.length) {
        this.isPlaying = false;
        this._notify("onComplete", { total: this.dialogue.length });
      }
    }
  }

  _tick() {
    if (!this.isPlaying) return;

    if (this.currentIndex < this.dialogue.length) {
      this.stepForward();
      if (this.isPlaying && this.currentIndex < this.dialogue.length) {
        this.playbackTimer = setTimeout(() => this._tick(), this.speed);
      }
    } else {
      this.isPlaying = false;
      this._notify("onComplete", { total: this.dialogue.length });
    }
  }

  ingestLiveChunk(speaker, text) {
    const newEntry = {
      id: this.dialogue.length + 1,
      speaker: speaker || "Live Speaker",
      text,
      isVague: false,
      isLive: true
    };
    this.dialogue.push(newEntry);
    this._notify("onLine", {
      line: newEntry,
      index: this.dialogue.length,
      total: this.dialogue.length,
      isLive: true
    });
  }
}

if (typeof window !== "undefined") {
  window.TranscriptEngine = TranscriptEngine;
}
