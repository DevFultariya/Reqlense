// ai_service.js - Context-Aware LLM Inference & Ambiguity Resolution Engine for ReqLens AI

class AIService {
  constructor() {
    this.provider = (typeof CONFIG !== "undefined" && CONFIG.AI_PROVIDER) ? CONFIG.AI_PROVIDER : "gemini";
    this.geminiKey = (typeof CONFIG !== "undefined" && CONFIG.GEMINI_API_KEY) ? CONFIG.GEMINI_API_KEY : "";
    this.groqKey = (typeof CONFIG !== "undefined" && CONFIG.GROQ_API_KEY) ? CONFIG.GROQ_API_KEY : "";
    this.geminiModel = (typeof CONFIG !== "undefined" && CONFIG.GEMINI_MODEL) ? CONFIG.GEMINI_MODEL : "gemini-2.0-flash";
    this.groqModel = (typeof CONFIG !== "undefined" && CONFIG.GROQ_MODEL) ? CONFIG.GROQ_MODEL : "llama-3.3-70b-versatile";

    // Dynamic Conversation Domain Tracker
    this.sessionContext = {
      detectedDomain: "Software System",
      primarySubject: "the system",
      keyEntities: [],
      stakeholders: []
    };

    this._loadStorageKey();
  }

  async _loadStorageKey() {
    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(["geminiApiKey", "groqApiKey", "aiProvider"], (res) => {
        if (res.geminiApiKey) this.geminiKey = res.geminiApiKey;
        if (res.groqApiKey) this.groqKey = res.groqApiKey;
        if (res.aiProvider) this.provider = res.aiProvider;
      });
    }
  }

  get hasActiveKey() {
    if (this.provider === "gemini") return Boolean(this.geminiKey && this.geminiKey.trim().length > 10);
    if (this.provider === "groq") return Boolean(this.groqKey && this.groqKey.trim().length > 10);
    return false;
  }

  // ═══════════════════════════════════════════════════════════
  // CONVERSATION CONTEXT & DOMAIN INFERENCE
  // ═══════════════════════════════════════════════════════════
  _updateSessionContext(transcriptList = []) {
    if (!transcriptList || transcriptList.length === 0) return;

    const fullText = transcriptList.map(t => t.text || "").join(" ").toLowerCase();

    // 1. Domain Detection
    if (/\b(resume|candidate|candidates|shortlist|hiring|recruiter|hr|job description|applicants|screen resumes)\b/i.test(fullText)) {
      this.sessionContext.detectedDomain = "AI Resume Analyzer & Candidate Screening Platform";
      this.sessionContext.primarySubject = "candidate resume parser and ranking engine";
      this.sessionContext.keyEntities = ["Candidate Resumes", "Job Description Matcher", "Candidate Ranking Model", "HR Recruiter Portal"];
      this.sessionContext.stakeholders = ["HR Team", "Hiring Managers", "Technical Recruiters"];
    } else if (/\b(ecommerce|cart|checkout|payment|stripe|order|products|inventory|catalog)\b/i.test(fullText)) {
      this.sessionContext.detectedDomain = "E-Commerce & Payment Checkout System";
      this.sessionContext.primarySubject = "checkout and payment processing engine";
      this.sessionContext.keyEntities = ["Shopping Cart", "Payment Gateway", "Order Fulfillment", "Inventory Service"];
      this.sessionContext.stakeholders = ["Shoppers", "Payment Ops", "Store Administrators"];
    } else if (/\b(patient|doctor|hospital|clinic|emr|ehr|medical|health|diagnosis|hipaa)\b/i.test(fullText)) {
      this.sessionContext.detectedDomain = "Healthcare & Patient Clinical Management System";
      this.sessionContext.primarySubject = "clinical record and patient diagnostic platform";
      this.sessionContext.keyEntities = ["Patient Records", "Diagnostic Scans", "Doctor Scheduler", "HIPAA Audit Trail"];
      this.sessionContext.stakeholders = ["Physicians", "Patients", "Compliance Officers"];
    } else if (/\b(video|stream|streaming|transcode|encoding|playback|media|camera)\b/i.test(fullText)) {
      this.sessionContext.detectedDomain = "Real-Time Video Streaming & Processing Pipeline";
      this.sessionContext.primarySubject = "video transcoding and live streaming pipeline";
      this.sessionContext.keyEntities = ["Video Stream", "Transcoding Worker", "CDN Edge Delivery", "Live Playback Player"];
      this.sessionContext.stakeholders = ["Viewers", "Content Creators", "Infrastructure Ops"];
    } else if (/\b(chat|messaging|notification|websocket|bot|agent|support ticket)\b/i.test(fullText)) {
      this.sessionContext.detectedDomain = "Real-Time Messaging & AI Support Agent System";
      this.sessionContext.primarySubject = "conversational AI and live messaging service";
      this.sessionContext.keyEntities = ["Live Chat Stream", "AI Agent Router", "Customer Support Ticket", "Notification Service"];
      this.sessionContext.stakeholders = ["Customers", "Support Agents", "System Admins"];
    } else {
      // Generic software extraction
      const firstStatement = transcriptList[0]?.text || "";
      const match = firstStatement.match(/\b(?:build|create|implement|develop|make)\s+(?:a|an|the)?\s*([a-zA-Z0-9\s]{4,35}?)(?:\s+(?:that|which|to|for|with)|\.|$)/i);
      if (match && match[1]) {
        this.sessionContext.detectedDomain = match[1].trim();
        this.sessionContext.primarySubject = match[1].trim();
      }
    }
  }

  // ═══════════════════════════════════════════════════════════
  // PUBLIC: Ambiguity Detection for Live Utterance
  // ═══════════════════════════════════════════════════════════
  async detectAmbiguity(speaker, utterance, transcriptContext = []) {
    if (!utterance || utterance.trim().length < 4) return { isVague: false };
    const cleanText = utterance.trim().replace(/\s+/g, " ");

    // Filter casual small talk, greetings, meeting coordination
    if (this._isCasualBanter(cleanText)) {
      return { isVague: false, isRequirement: false };
    }

    // Update conversation context
    this._updateSessionContext(transcriptContext);

    // Format recent dialogue history (last 6 turns)
    const recentHistory = transcriptContext.slice(-6).map(t => `${t.speaker}: "${t.text}"`).join("\n");

    // 1. Try Gemini 2.0 Flash
    if (this.provider === "gemini" && this.hasActiveKey) {
      try {
        const result = await this._callGeminiAmbiguityAPI(speaker, cleanText, recentHistory);
        if (result) return result;
      } catch (err) {
        console.warn("Gemini API call failed, falling back to smart contextual engine:", err);
      }
    }

    // 2. Try Groq (Llama 3.3 70B)
    if (this.provider === "groq" && this.hasActiveKey) {
      try {
        const result = await this._callGroqAmbiguityAPI(speaker, cleanText, recentHistory);
        if (result) return result;
      } catch (err) {
        console.warn("Groq API call failed, falling back to smart contextual engine:", err);
      }
    }

    // 3. High-Quality Context-Aware Local Engine Fallback
    return this._contextualLocalAnalysis(speaker, cleanText, transcriptContext);
  }

  // ═══════════════════════════════════════════════════════════
  // BANTER & NON-TECHNICAL FILTER
  // ═══════════════════════════════════════════════════════════
  _isCasualBanter(text) {
    const t = text.toLowerCase().trim();
    // Social pleasantries & mic checks
    if (/^(hello|hi|hey|good morning|good afternoon|good evening|how are you|thanks|thank you|bye|goodbye|okay|ok|sure|alright|yes|no|yeah|yep|nope|got it|sounds good|let'?s start|let'?s begin|over to you|next slide|can you hear me|am i audible|testing 1 2 3|test)[.!?,\s]*$/i.test(t)) {
      return true;
    }
    // Very short fragments that contain no action or quality terms
    if (t.length < 12 && !/\b(must|should|need|want|require|build|fast|slow|secure|reliable|accurate|fair|bias|sla|latency|scale)\b/i.test(t)) {
      return true;
    }
    return false;
  }

  // ═══════════════════════════════════════════════════════════
  // GEMINI 2.0 FLASH PROMPT (Principal Architect Persona)
  // ═══════════════════════════════════════════════════════════
  async _callGeminiAmbiguityAPI(speaker, utterance, recentHistory) {
    const prompt = `You are ReqLens AI, a world-class Principal Software Architect and Lead Requirements Engineer analyzing a live technical design meeting.

MEETING CONTEXT / RECENT TURNS:
${recentHistory || "Meeting just started."}

CURRENT SPEAKER: "${speaker}"
CURRENT UTTERANCE: "${utterance}"

INFERRED SYSTEM DOMAIN: "${this.sessionContext.detectedDomain}"

YOUR TASK:
Determine if the CURRENT UTTERANCE states or implies an ambiguous, subjective, or unquantified software requirement or constraint that needs engineering clarification.

CRITICAL RULES:
1. CONTEXTUAL COREFERENCE RESOLUTION:
   - When the speaker uses pronouns like "it", "they", "this", or "system" (e.g. "It shouldn't be slow", "It should be good enough so that HR trust it"), resolve "it" to the specific capability being discussed in the meeting context (e.g. Resume Parsing, Candidate Ranking, Shortlist Generation).
   - NEVER formulate generic questions. Ground all questions and options in the actual domain of the application.

2. QUESTIONS FROM STAKEHOLDERS ARE NOT REQUIREMENTS:
   - If the speaker is ASKING a question to the team (e.g. "How should we define relevance?", "Should we use batch or real-time?"), this is an exploratory inquiry, NOT a vague requirement.
   - Return: {"isRequirement": false, "isVague": false}

3. WHEN VAGUE:
   - Vague words: Subjective adjectives without measurable metrics ("good enough", "fast", "reliable", "accurate", "fair", "scalable", "user-friendly", "modern", "solid", "quick", "clean").
   - Ambiguity reason: Clearly explain what technical trade-off or acceptance test is missing.
   - Clarification question: A crisp, professional question tailored to the exact feature being discussed.
   - 3 Suggested Answers: Formulate 3 distinct, realistic engineering choices with explicit numbers/SLAs:
     * Option 1: High-Performance / Strict SLA approach with exact numbers
     * Option 2: Scalable / Asynchronous / Batch approach with exact numbers
     * Option 3: Balanced / Human-in-the-Loop / Heuristic approach with exact thresholds

Return STRICT JSON:
{
  "isRequirement": true/false,
  "isVague": true/false,
  "vaguePhrases": ["exact vague words spoken"],
  "domain": "Performance & Latency | Security & Privacy | Reliability & Accuracy | Scalability | UX & Usability | Fairness & Ethics | Functional Specification",
  "ambiguityReason": "Why this specific statement lacks testable engineering precision",
  "clarificationQuestion": "Direct, professional architectural question for this specific feature",
  "suggestedAnswers": [
    "Option 1: Specific engineering approach with concrete numbers",
    "Option 2: Alternative engineering approach with concrete numbers",
    "Option 3: Third architectural option with clear trade-off"
  ]
}`;

    return this._executeGeminiJsonPrompt(prompt);
  }

  async _executeGeminiJsonPrompt(prompt) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${this.geminiModel}:generateContent?key=${this.geminiKey}`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.1
        }
      })
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(`Gemini API Error (${response.status}): ${err?.error?.message || response.statusText}`);
    }

    const data = await response.json();
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;
    let cleaned = rawText.trim();
    if (cleaned.startsWith("```json")) {
      cleaned = cleaned.replace(/^```json\s*/i, "").replace(/\s*```$/, "").trim();
    } else if (cleaned.startsWith("```")) {
      cleaned = cleaned.replace(/^```\s*/, "").replace(/\s*```$/, "").trim();
    }
    return JSON.parse(cleaned);
  }

  // ═══════════════════════════════════════════════════════════
  // GROQ INFERENCE PROMPT
  // ═══════════════════════════════════════════════════════════
  async _callGroqAmbiguityAPI(speaker, utterance, recentHistory) {
    const prompt = `You are ReqLens AI, a Lead Software Requirements Architect.
Context: ${recentHistory}
Speaker: "${speaker}"
Utterance: "${utterance}"
System Domain: "${this.sessionContext.detectedDomain}"

Determine if the utterance has ambiguous, subjective, or unquantified software requirements.
- Skip pure stakeholder questions (they are clarifying).
- Resolve "it"/"this" to the actual feature in context.
- Provide 3 distinct, realistic engineering options with numbers.

Return STRICT JSON:
{
  "isRequirement": boolean,
  "isVague": boolean,
  "vaguePhrases": [string],
  "domain": string,
  "ambiguityReason": string,
  "clarificationQuestion": string,
  "suggestedAnswers": [string, string, string]
}`;

    const endpoint = "https://api.groq.com/openai/v1/chat/completions";
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${this.groqKey}`
      },
      body: JSON.stringify({
        model: this.groqModel,
        messages: [{ role: "user", content: prompt }],
        response_format: { type: "json_object" },
        temperature: 0.1
      })
    });

    if (!response.ok) throw new Error(`Groq API Error (${response.status})`);
    const data = await response.json();
    let text = data.choices[0].message.content.trim();
    if (text.startsWith("```json")) text = text.replace(/^```json\s*/i, "").replace(/\s*```$/, "").trim();
    return JSON.parse(text);
  }

  // ═══════════════════════════════════════════════════════════
  // ADVANCED CONTEXT-AWARE LOCAL FALLBACK ENGINE
  // Dynamically uses session domain + intent analysis
  // ═══════════════════════════════════════════════════════════
  _contextualLocalAnalysis(speaker, utterance, transcriptContext) {
    const lower = utterance.toLowerCase();

    // 1. Skip stakeholder questions
    if (lower.trim().endsWith("?") && /^(how|what|which|where|when|who|why|can we|should we|do we|are there|shall we)\b/.test(lower)) {
      return { isVague: false, isRequirement: false };
    }

    const domainName = this.sessionContext.detectedDomain;
    const isResumeDomain = domainName.toLowerCase().includes("resume") || domainName.toLowerCase().includes("candidate");

    // 2. Performance & Latency ("slow", "fast", "quick", "real-time", "latency", "speed")
    if (/\b(slow|quick|fast|speed|latency|response time|throughput|real-time|instant|performance)\b/i.test(lower)) {
      const vagueTerms = this._extractMatchedTerms(lower, ["slow", "quick", "fast", "speed", "real-time", "instant", "latency"]);
      
      if (isResumeDomain) {
        return {
          isVague: true,
          isRequirement: true,
          vaguePhrases: vagueTerms,
          domain: "Performance & Latency",
          ambiguityReason: `Statement describes resume processing speed as "${vagueTerms.join(', ')}" without defining exact parsing SLA per resume or batch throughput limits.`,
          clarificationQuestion: `What is the target turnaround time for parsing and ranking candidate resumes?`,
          suggestedAnswers: [
            `Real-time Interactive: Single resume parsed & ranked within <= 2.0s (P95) with live score display`,
            `High-Throughput Batch: Process up to 200 resumes per batch in <= 3 minutes with async progress notification`,
            `Progressive Loading: Instant preliminary skill match in < 800ms, full deep semantic extraction in < 8s`
          ]
        };
      }

      return {
        isVague: true,
        isRequirement: true,
        vaguePhrases: vagueTerms,
        domain: "Performance & Latency",
        ambiguityReason: `Statement mentions "${vagueTerms.join(', ')}" for ${domainName} without specifying quantitative response latency (ms/s) or concurrency limits.`,
        clarificationQuestion: `For ${domainName}, what is the maximum acceptable latency SLA (P95/P99) and peak concurrent traffic?`,
        suggestedAnswers: [
          `P95 latency <= 500ms under 1,000 concurrent requests with auto-scaling`,
          `P99 latency <= 1.5s under peak load with automated retry on timeout`,
          `Asynchronous queue processing with status polling and maximum 10s completion window`
        ]
      };
    }

    // 3. Reliability, Trust & Accuracy ("good enough", "accurate", "trust", "reliable", "precision")
    if (/\b(good enough|trust|accurate|accuracy|reliable|reliability|precision|recall|quality|solid)\b/i.test(lower)) {
      const vagueTerms = this._extractMatchedTerms(lower, ["good enough", "trust", "accurate", "reliable", "solid", "quality"]);

      if (isResumeDomain) {
        return {
          isVague: true,
          isRequirement: true,
          vaguePhrases: vagueTerms,
          domain: "Reliability & Accuracy",
          ambiguityReason: `Statement expects the AI ranking to be "${vagueTerms.join(', ')}" for HR trust, but lacks benchmark validation thresholds and false-negative limits.`,
          clarificationQuestion: `What validation accuracy or agreement threshold with senior recruiters defines success for the ranking model?`,
          suggestedAnswers: [
            `Recruiter Benchmark Agreement: >= 90% top-20 candidate match compared to expert human recruiter shortlists`,
            `Low False-Negative Guarantee: <= 3% false negative rate (ensure no top-tier qualified engineer is mistakenly discarded)`,
            `Confidence-Threshold Routing: Minimum 85% model confidence required, flagging borderline candidates (65-84%) for human review`
          ]
        };
      }

      return {
        isVague: true,
        isRequirement: true,
        vaguePhrases: vagueTerms,
        domain: "Reliability & Accuracy",
        ambiguityReason: `Subjective accuracy expectation ("${vagueTerms.join(', ')}") for ${domainName} without concrete benchmark test suites or uptime SLAs.`,
        clarificationQuestion: `What measurable accuracy benchmark or service availability SLA defines success for ${domainName}?`,
        suggestedAnswers: [
          `System availability >= 99.9% uptime with automated multi-zone failover (< 30s recovery)`,
          `Validation benchmark accuracy >= 95% verified against a golden test suite in CI/CD`,
          `Error rate < 0.2% with automated dead-letter queue and administrative alerting`
        ]
      };
    }

    // 4. Fairness, Bias & Compliance ("bias", "fair", "fairness", "ethical", "diversity", "buyers", "demographic")
    if (/\b(bias|fair|fairness|ethical|diversity|demographic|discrimination|buyers|unbiased|compliance|gdpr)\b/i.test(lower)) {
      const vagueTerms = this._extractMatchedTerms(lower, ["bias", "fair", "fairness", "ethical", "diversity", "unbiased"]);

      if (isResumeDomain) {
        return {
          isVague: true,
          isRequirement: true,
          vaguePhrases: vagueTerms.length ? vagueTerms : ["fairness constraint"],
          domain: "Fairness & Ethics",
          ambiguityReason: `General fairness objective mentioned without specifying concrete de-biasing protocols, PII masking rules, or statistical disparity audits.`,
          clarificationQuestion: `What specific algorithmic fairness protocols and de-biasing rules should govern candidate resume scoring?`,
          suggestedAnswers: [
            `Demographic Blind Scoring: Automatic redaction of candidate PII, name, age, gender, photo, and graduation year before scoring`,
            `Four-Fifths (80%) Parity Rule: Continuous statistical parity audit ensuring selection rate across demographic cohorts >= 80%`,
            `Explainable Skill Attribution: Ranking score derived strictly from verified technical skills and project scope, with SHAP explainability breakdown`
          ]
        };
      }

      return {
        isVague: true,
        isRequirement: true,
        vaguePhrases: vagueTerms.length ? vagueTerms : ["fairness constraint"],
        domain: "Fairness & Ethics",
        ambiguityReason: `Vague ethical/fairness goal without defined compliance frameworks or verifiable audit procedures.`,
        clarificationQuestion: `What specific regulatory compliance standards and statistical audit protocols must be enforced?`,
        suggestedAnswers: [
          `Enforce Four-Fifths (80%) Disparate Impact rule across all cohorts with automated audit logs`,
          `Automated PII masking and demographic sanitization pipeline before model evaluation`,
          `Quarterly automated algorithmic compliance audits with exportable audit certificates`
        ]
      };
    }

    // 5. Security & Privacy ("secure", "privacy", "confidential", "protect", "encrypt")
    if (/\b(secure|security|privacy|confidential|safe|protect|encrypt|auth|permission|mfa)\b/i.test(lower)) {
      const vagueTerms = this._extractMatchedTerms(lower, ["secure", "privacy", "confidential", "safe", "protect"]);

      if (isResumeDomain) {
        return {
          isVague: true,
          isRequirement: true,
          vaguePhrases: vagueTerms,
          domain: "Security & Privacy",
          ambiguityReason: `Statement mentions data security for candidate resumes without specifying encryption standards, storage retention, or recruiter access controls.`,
          clarificationQuestion: `What data privacy and access control policies apply to candidate resumes and profile data?`,
          suggestedAnswers: [
            `Enterprise Encryption & RBAC: TLS 1.3 in transit, AES-256 at rest, with strict role-based access for recruiters vs hiring managers`,
            `GDPR / CCPA Candidate Consent: Automated candidate data anonymization after 90 days and one-click 'Right to be Forgotten' data deletion`,
            `Zero-Data Retention for AI: Resumes processed in-memory only without persisting raw documents on third-party model servers`
          ]
        };
      }

      return {
        isVague: true,
        isRequirement: true,
        vaguePhrases: vagueTerms,
        domain: "Security & Privacy",
        ambiguityReason: `Generic security statement without defined encryption standards (TLS/AES) or authentication protocols.`,
        clarificationQuestion: `What exact encryption protocols and authentication policies are required for ${domainName}?`,
        suggestedAnswers: [
          `Enforce TLS 1.3 in transit and AES-256 at rest with role-based access control (RBAC)`,
          `Mandatory Multi-Factor Authentication (MFA) with JWT token expiration after 15 minutes`,
          `SOC 2 Type II compliant logging with immutable audit trails for all data access`
        ]
      };
    }

    // 6. Scalability & Load ("scale", "scalable", "capacity", "growth", "high load")
    if (/\b(scale|scalable|load|capacity|volume|growth|concurrent)\b/i.test(lower)) {
      const vagueTerms = this._extractMatchedTerms(lower, ["scale", "scalable", "load", "capacity"]);

      return {
        isVague: true,
        isRequirement: true,
        vaguePhrases: vagueTerms,
        domain: "Scalability",
        ambiguityReason: `Scalability expectation for ${domainName} without target user concurrency, data volume, or infrastructure scaling policies.`,
        clarificationQuestion: `What peak scale and concurrent capacity must ${domainName} support?`,
        suggestedAnswers: [
          `Auto-scale to support 5,000 concurrent active users with horizontal container elasticity`,
          `Handle database volume of 1,000,000+ records with indexed search queries under 300ms`,
          `Asynchronous task architecture supporting burst traffic up to 10x normal load`
        ]
      };
    }

    // 7. Generic Subjective Adjectives ("good", "modern", "easy", "clean", "flexible", "powerful")
    if (/\b(good|modern|clean|better|nice|powerful|flexible|easy|seamless|simple|mvp soon|soon)\b/i.test(lower)) {
      const vagueTerms = this._extractMatchedTerms(lower, ["good", "modern", "clean", "better", "powerful", "flexible", "easy", "soon"]);

      return {
        isVague: true,
        isRequirement: true,
        vaguePhrases: vagueTerms,
        domain: "Functional Specification",
        ambiguityReason: `Qualitative statement ("${vagueTerms.join(', ')}") regarding ${domainName} that lacks explicit acceptance criteria and milestone definitions.`,
        clarificationQuestion: `What specific feature scope and verification criteria define completion for this capability?`,
        suggestedAnswers: [
          `MVP Scope: Deliver core capability with automated unit/integration test coverage >= 85%`,
          `Standardized UI Workflow: Complete workflow in <= 3 clicks with WCAG 2.1 AA accessibility compliance`,
          `Phased Rollout: Release initial beta to internal stakeholders within 2 weeks, followed by full deployment`
        ]
      };
    }

    // Non-vague requirement or conversational statement
    const hasReqIntent = /\b(need|should|must|want|require|build|implement|provide|support|allow|generate|rank|shortlist)\b/i.test(lower);
    return { isVague: false, isRequirement: hasReqIntent };
  }

  _extractMatchedTerms(text, termsList) {
    const found = [];
    termsList.forEach(term => {
      if (text.includes(term)) found.push(term);
    });
    return found.length ? found : ["subjective term"];
  }

  // ═══════════════════════════════════════════════════════════
  // REQUIREMENT EXTRACTION (LLM)
  // ═══════════════════════════════════════════════════════════
  async extractRequirementsWithLLM(transcriptList) {
    if (!transcriptList || transcriptList.length === 0) return { functional: [], nonFunctional: [] };
    if (!this.hasActiveKey) return null;

    const conversation = transcriptList.map(t => `${t.speaker}: "${t.text}"`).join("\n");

    const prompt = `You are a Principal Requirements Architect extracting formal software requirements from a live meeting transcript.

MEETING TRANSCRIPT:
${conversation}

INFERRED SYSTEM DOMAIN: "${this.sessionContext.detectedDomain}"

EXTRACTION RULES:
1. Functional Requirements (FRs): Concrete capabilities discussed (e.g. Resume ingestion, Job description matching, Shortlist filtering, Export).
   - Write in professional IEEE-830 style: "The system shall [action] [details]."
   - Do NOT just copy raw transcript dialogue. Synthesize clean, actionable requirement statements.
2. Non-Functional Requirements (NFRs): Quality attributes discussed (Performance, Fairness, Reliability, Security, Scalability).
   - Categorize by ISO-25010 standards.
   - If unquantified, mark "isVague": true and state the missing criteria.
3. SKIP stakeholder questions and casual chatter. Only extract agreed/proposed system features.

Return STRICT JSON:
{
  "functional": [
    {
      "id": "FR-01",
      "title": "Short Title",
      "category": "Core Feature / Data Ingestion / Ranking / UI",
      "description": "The system shall...",
      "isVague": boolean,
      "vagueFactors": "Missing criteria or null"
    }
  ],
  "nonFunctional": [
    {
      "id": "NFR-PERF-01",
      "category": "Performance & Latency | Fairness & Ethics | Reliability & Accuracy | Security & Privacy | Scalability",
      "title": "Short Title",
      "description": "The system shall...",
      "isVague": boolean,
      "vagueFactors": "Missing metric or null"
    }
  ]
}`;

    if (this.provider === "gemini") return this._executeGeminiJsonPrompt(prompt);
    if (this.provider === "groq") return this._executeGroqJsonPrompt(prompt);
    return null;
  }

  // ═══════════════════════════════════════════════════════════
  // REQUIREMENT REFINEMENT (LLM)
  // ═══════════════════════════════════════════════════════════
  async refineRequirementsWithLLM(baselineReqs, clarifications) {
    if (!this.hasActiveKey || !clarifications || Object.keys(clarifications).length === 0) return null;

    const answers = Object.entries(clarifications).map(([id, ans]) => `- [${id}]: ${ans}`).join("\n");
    const baseline = JSON.stringify(baselineReqs, null, 2);

    const prompt = `You are a Senior Requirements Engineer. Transform baseline requirements into unambiguous, verified IEEE-830 specifications by incorporating stakeholder clarification decisions.

BASELINE REQUIREMENTS:
${baseline}

STAKEHOLDER CLARIFICATIONS:
${answers}

TASK:
1. Rewrite requirements to incorporate the concrete numbers, SLAs, and policies from stakeholder answers.
2. For each FR, provide 2-3 specific acceptance criteria.
3. For each NFR, include measurableSLA and verificationMethod.
4. Mark all refined requirements with "isVague": false and "status": "Refined & Quantified".

Return STRICT JSON:
{
  "functional": [
    {
      "id": "FR-01",
      "title": "string",
      "category": "string",
      "description": "Unambiguous quantified requirement",
      "acceptanceCriteria": ["AC 1", "AC 2", "AC 3"],
      "isVague": false,
      "status": "Refined & Quantified"
    }
  ],
  "nonFunctional": [
    {
      "id": "NFR-01",
      "category": "string",
      "title": "string",
      "description": "Unambiguous quality requirement",
      "measurableSLA": "Exact quantitative SLA",
      "verificationMethod": "Automated verification method",
      "isVague": false,
      "status": "Refined (IEEE-830 Compliant)"
    }
  ]
}`;

    if (this.provider === "gemini") return this._executeGeminiJsonPrompt(prompt);
    if (this.provider === "groq") return this._executeGroqJsonPrompt(prompt);
    return null;
  }
}

if (typeof window !== "undefined") {
  window.AIService = AIService;
}
