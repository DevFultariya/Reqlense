// config.js - Global Developer AI Configuration
// Put your free Gemini or Groq API key here. It is used automatically across the entire extension.

const CONFIG = {
  // Provider options: "gemini" (recommended, free & fast) or "groq"
  AI_PROVIDER: "gemini",

  // Model: gemini-2.0-flash / gemini-1.5-flash
  GEMINI_MODEL: "gemini-2.0-flash",

  // Developer API Key: Paste your key here once
  // Get free key at: https://aistudio.google.com/app/apikey
  GEMINI_API_KEY: "",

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
