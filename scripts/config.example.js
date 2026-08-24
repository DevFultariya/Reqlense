// config.example.js - Template Developer AI Configuration
// Copy this file to scripts/config.js and paste your Gemini or Groq API key.

const CONFIG = {
  // Provider options: "gemini" (recommended, free & fast) or "groq"
  AI_PROVIDER: "gemini",

  // Model: gemini-2.0-flash / gemini-1.5-flash
  GEMINI_MODEL: "gemini-2.0-flash",

  // Developer API Key: Paste your key here
  // Get free key at: https://aistudio.google.com/app/apikey
  GEMINI_API_KEY: "YOUR_GEMINI_API_KEY_HERE",

  // Groq API Key (Optional alternative)
  GROQ_API_KEY: "",
  GROQ_MODEL: "llama-3.3-70b-versatile"
};

if (typeof window !== "undefined") {
  window.CONFIG = CONFIG;
}
if (typeof globalThis !== "undefined") {
  globalThis.CONFIG = CONFIG;
}
