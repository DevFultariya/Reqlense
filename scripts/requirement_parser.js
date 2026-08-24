// requirement_parser.js - Intelligent Local Requirement Extractor & Refiner for ReqLens AI
// Used as fallback when no LLM API key is configured

class RequirementParser {
  constructor() {
    this.extractedFRs = [];
    this.extractedNFRs = [];
  }

  /**
   * Extract FRs and NFRs from transcript. 
   * Key rules:
   * - Skip greetings, casual talk, and short fragments
   * - Skip QUESTIONS (stakeholders asking for input are NOT requirements)
   * - Convert raw speech into proper "The system shall..." format
   * - Don't just quote the raw text — actually parse the intent
   */
  extractFromTranscript(transcriptList) {
    if (!transcriptList || transcriptList.length === 0) {
      return { functional: [], nonFunctional: [] };
    }

    const frs = [];
    const nfrs = [];
    let frIdx = 1;
    let nfrIdx = 1;

    transcriptList.forEach((item) => {
      const text = item.text.trim();
      const lower = text.toLowerCase();
      if (text.length < 10) return;

      // ── SKIP: greetings, acknowledgments, mic checks ──
      if (/^(hello|hi|hey|good morning|good afternoon|can you hear|testing|yes|no|okay|ok|sure|alright|thanks|thank you|let'?s start|let'?s begin|over to you|next slide)[.!?,\s]*$/i.test(lower)) return;

      // ── SKIP: Questions asking for input (these are NOT vague requirements!) ──
      if (this._isStakeholderQuestion(lower)) return;

      // ── Classify the utterance ──
      const nfrResult = this._tryExtractNFR(text, lower, item, nfrIdx);
      if (nfrResult) {
        nfrs.push(nfrResult);
        nfrIdx++;
        return;
      }

      const frResult = this._tryExtractFR(text, lower, item, frIdx);
      if (frResult) {
        frs.push(frResult);
        frIdx++;
      }
    });

    this.extractedFRs = this._deduplicateByDesc(frs);
    this.extractedNFRs = this._deduplicateByDesc(nfrs);

    return {
      functional: this.extractedFRs,
      nonFunctional: this.extractedNFRs
    };
  }

  /**
   * Detect stakeholder questions — people asking for clarification.
   * These are the OPPOSITE of vague requirements and should be skipped.
   */
  _isStakeholderQuestion(lower) {
    // Ends with ? and starts with a question word
    if (lower.trim().endsWith("?")) {
      if (/^(how|what|which|where|when|who|why|can we|should we|do we|are there|is there|shall we|does|will|could|would)\b/.test(lower)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Try to extract a Non-Functional Requirement from the utterance.
   * Returns null if it's not an NFR.
   */
  _tryExtractNFR(text, lower, item, idx) {
    // Performance & Latency
    if (/\b(slow|quick|fast|latency|speed|response time|throughput|real-time|batch|milliseconds|seconds|load|instant|performance)\b/.test(lower)) {
      const topic = this._extractSubject(text) || "the system";
      const vagueWord = this._findVagueWord(lower, ["slow", "quick", "fast", "instant", "real-time"]);
      const hasMetric = this._hasNumericMetric(text);
      return {
        id: `NFR-PERF-${String(idx).padStart(2, "0")}`,
        lineId: item.id,
        category: "Performance & Latency",
        title: `${topic} Response Time`,
        sourceSpeaker: item.speaker,
        rawStatement: text,
        description: hasMetric
          ? `The system shall process ${topic} within the specified time constraint.`
          : `The system shall process ${topic} within a defined response time SLA. (Currently described as "${vagueWord || 'unspecified'}" without numeric targets.)`,
        isVague: !hasMetric,
        vagueFactors: !hasMetric ? `No numeric latency target specified for ${topic}. Need P95/P99 response time in ms/sec.` : null,
        status: hasMetric ? "Quantified" : "Baseline / Needs Metric"
      };
    }

    // Fairness & Ethics
    if (/\b(bias|fair|fairness|diversity|ethical|demographic|discrimination|unbiased|compliance|gdpr)\b/.test(lower)) {
      const topic = this._extractSubject(text) || "the system";
      return {
        id: `NFR-FAIR-${String(idx).padStart(2, "0")}`,
        lineId: item.id,
        category: "Fairness & Ethics",
        title: `${topic} Bias Prevention`,
        sourceSpeaker: item.speaker,
        rawStatement: text,
        description: `The system shall ensure ${topic} operates without discriminatory bias, following defined fairness criteria and audit protocols.`,
        isVague: true,
        vagueFactors: `No specific bias metrics (e.g., disparate impact ratio), protected attributes, or audit schedule defined for ${topic}.`,
        status: "Baseline / Needs Criteria"
      };
    }

    // Reliability & Accuracy
    if (/\b(accurate|accuracy|trust|reliable|error rate|precision|recall|uptime|fault|availability|failover|dependable|good enough)\b/.test(lower)) {
      const topic = this._extractSubject(text) || "the system";
      const hasMetric = this._hasNumericMetric(text);
      return {
        id: `NFR-ACC-${String(idx).padStart(2, "0")}`,
        lineId: item.id,
        category: "Reliability & Accuracy",
        title: `${topic} Accuracy Target`,
        sourceSpeaker: item.speaker,
        rawStatement: text,
        description: hasMetric
          ? `The system shall achieve the specified accuracy/reliability target for ${topic}.`
          : `The system shall achieve a defined accuracy rate for ${topic} that meets stakeholder confidence thresholds.`,
        isVague: !hasMetric,
        vagueFactors: !hasMetric ? `No numeric accuracy (%), error rate, or uptime SLA defined for ${topic}.` : null,
        status: hasMetric ? "Quantified" : "Baseline / Needs Metric"
      };
    }

    // Security & Privacy
    if (/\b(secure|security|privacy|confidential|safe|protect|encrypt|auth|credentials|mfa|rbac)\b/.test(lower)) {
      const topic = this._extractSubject(text) || "user data";
      return {
        id: `NFR-SEC-${String(idx).padStart(2, "0")}`,
        lineId: item.id,
        category: "Security & Privacy",
        title: `${topic} Data Protection`,
        sourceSpeaker: item.speaker,
        rawStatement: text,
        description: `The system shall protect ${topic} using defined encryption, authentication, and access control standards.`,
        isVague: true,
        vagueFactors: `No specific encryption standard (TLS/AES), auth protocol, or compliance framework specified for ${topic}.`,
        status: "Baseline / Needs Specification"
      };
    }

    // Scalability
    if (/\b(scalable|scale|handle .*(load|users|traffic)|concurrent|horizontal|vertical|capacity)\b/.test(lower)) {
      const topic = this._extractSubject(text) || "the system";
      const hasMetric = this._hasNumericMetric(text);
      return {
        id: `NFR-SCALE-${String(idx).padStart(2, "0")}`,
        lineId: item.id,
        category: "Scalability",
        title: `${topic} Scaling Capacity`,
        sourceSpeaker: item.speaker,
        rawStatement: text,
        description: hasMetric
          ? `The system shall scale ${topic} to meet the specified capacity targets.`
          : `The system shall scale ${topic} to handle growth, with defined user/data volume targets.`,
        isVague: !hasMetric,
        vagueFactors: !hasMetric ? `No user count, data volume, or scaling strategy defined for ${topic}.` : null,
        status: hasMetric ? "Quantified" : "Baseline / Needs Metric"
      };
    }

    return null;
  }

  /**
   * Try to extract a Functional Requirement from the utterance.
   * Returns null if it's not an FR.
   */
  _tryExtractFR(text, lower, item, idx) {
    // Must contain an intent word suggesting a system capability
    if (!/\b(need|should|must|want|provide|allow|create|support|build|implement|handle|process|display|export|send|analyze|rank|filter|shortlist|generate|integrate|notify|upload|download|track|manage|configure|deploy|automate)\b/.test(lower)) {
      return null;
    }

    const topic = this._extractSubject(text) || "the described feature";
    const action = this._extractAction(text);
    const hasVague = /\b(good|solid|modern|clean|better|nice|powerful|flexible|easy|seamless|efficient|robust|strong)\b/.test(lower);

    // Generate a proper requirement description (not just quoting raw text)
    const description = this._synthesizeFRDescription(text, topic, action);

    return {
      id: `FR-${String(idx).padStart(2, "0")}`,
      lineId: item.id,
      title: this._generateFRTitle(action, topic),
      category: this._categorizeFR(lower),
      sourceSpeaker: item.speaker,
      rawStatement: text,
      description: description,
      isVague: hasVague,
      vagueFactors: hasVague ? `Contains subjective terms without measurable acceptance criteria for ${topic}.` : null,
      status: hasVague ? "Baseline / Needs Criteria" : "Baseline"
    };
  }

  /**
   * Synthesize a proper IEEE-830 style "The system shall..." description
   * instead of just quoting the raw transcript
   */
  _synthesizeFRDescription(rawText, topic, action) {
    const lower = rawText.toLowerCase();

    // Try to extract the core action from common patterns
    const patterns = [
      { rx: /\b(?:need to|should|must|want to|has to|going to)\s+(.{10,80})/i, prefix: "The system shall" },
      { rx: /\bbuild\s+(.{5,60})/i, prefix: "The system shall provide" },
      { rx: /\bcreate\s+(.{5,60})/i, prefix: "The system shall create" },
      { rx: /\bimplement\s+(.{5,60})/i, prefix: "The system shall implement" },
      { rx: /\bsupport\s+(.{5,60})/i, prefix: "The system shall support" },
      { rx: /\bhandle\s+(.{5,60})/i, prefix: "The system shall handle" },
      { rx: /\bprocess\s+(.{5,60})/i, prefix: "The system shall process" },
      { rx: /\banalyze\s+(.{5,60})/i, prefix: "The system shall analyze" },
      { rx: /\brank\s+(.{5,60})/i, prefix: "The system shall rank" },
      { rx: /\bshortlist\s+(.{5,60})/i, prefix: "The system shall shortlist" },
      { rx: /\bfilter\s+(.{5,60})/i, prefix: "The system shall filter" },
      { rx: /\bgenerate\s+(.{5,60})/i, prefix: "The system shall generate" },
      { rx: /\bsend\s+(.{5,60})/i, prefix: "The system shall send" },
      { rx: /\bexport\s+(.{5,60})/i, prefix: "The system shall export" },
      { rx: /\bnotify\s+(.{5,60})/i, prefix: "The system shall notify" },
    ];

    for (const p of patterns) {
      const m = rawText.match(p.rx);
      if (m && m[1]) {
        let extracted = m[1].trim().replace(/[.!?,]+$/, "").trim();
        // Clean up first-person references
        extracted = extracted
          .replace(/^(we |i |they |it )/i, "")
          .replace(/\bour\b/gi, "the organization's")
          .replace(/\bwe\b/gi, "the system");
        return `${p.prefix} ${extracted}.`;
      }
    }

    // Fallback: clean up the raw text into a requirement
    let cleaned = rawText
      .replace(/^(so,?\s*|okay,?\s*|well,?\s*|basically,?\s*|i think\s*)/i, "")
      .replace(/\bwe\b/gi, "the system")
      .replace(/\bour\b/gi, "the organization's")
      .trim();
    return `The system shall ${cleaned.charAt(0).toLowerCase() + cleaned.slice(1)}`;
  }

  _generateFRTitle(action, topic) {
    if (action.length > 5 && action.length < 50) {
      return action.charAt(0).toUpperCase() + action.slice(1);
    }
    return `${topic.charAt(0).toUpperCase() + topic.slice(1)} Capability`;
  }

  _categorizeFR(lower) {
    if (/\b(rank|sort|score|filter|shortlist|prioritize|compare)\b/.test(lower)) return "Data Processing & Ranking";
    if (/\b(upload|download|import|export|parse|extract)\b/.test(lower)) return "Data Ingestion";
    if (/\b(display|dashboard|report|view|show|visualize|ui|page)\b/.test(lower)) return "User Interface";
    if (/\b(notify|alert|email|message|sms|notification)\b/.test(lower)) return "Notifications";
    if (/\b(integrate|api|connect|sync|webhook)\b/.test(lower)) return "Integration";
    if (/\b(login|auth|register|account|role|permission)\b/.test(lower)) return "Authentication & Access";
    if (/\b(deploy|mvp|release|milestone|deadline|timeline|sprint)\b/.test(lower)) return "Delivery & Milestones";
    return "Core Feature";
  }

  _extractSubject(text) {
    const patterns = [
      /\b(?:the|our|a|an|this)\s+([\w\s]{3,30}?)(?:\s+(?:should|must|needs?|has|is|will|can|that))\b/i,
      /\b(?:build|create|implement|develop)\s+(?:a|an|the)?\s*([\w\s]{3,25})/i,
      /\b(?:need|want|require)\s+(?:a|an|the)?\s*([\w\s]{3,25})/i,
    ];
    for (const p of patterns) {
      const m = text.match(p);
      if (m && m[1] && m[1].trim().length > 2) return m[1].trim();
    }
    return null;
  }

  _extractAction(text) {
    const m = text.match(/\b(?:need to|should|must|want to|going to|has to)\s+(.{5,50}?)(?:\.|$)/i);
    if (m && m[1]) return m[1].trim().replace(/[.!?,]+$/, "");
    return text.replace(/^(so,?\s*|we\s+)/i, "").slice(0, 45).trim();
  }

  _findVagueWord(lower, candidates) {
    for (const w of candidates) {
      if (lower.includes(w)) return w;
    }
    return null;
  }

  _hasNumericMetric(text) {
    return /(\d+(\.\d+)?\s*(s|sec|ms|min|%|hours|pts|iops|fps|ratio|users|requests|concurrent)|<=|>=)/i.test(text);
  }

  _deduplicateByDesc(arr) {
    const seen = new Set();
    return arr.filter(item => {
      // Use a simplified fingerprint of the description for dedup
      const fp = (item.rawStatement || item.description || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 40);
      if (seen.has(fp)) return false;
      seen.add(fp);
      return true;
    });
  }

  /**
   * Universal Dynamic Refinement: Ingests stakeholder answers and rewrites baseline requirements
   * into verified, testable IEEE-830 specifications with concrete SLAs and acceptance criteria.
   */
  refineWithClarifications(baselineResult, userAnswers) {
    const refinedFRs = JSON.parse(JSON.stringify(baselineResult.functional || []));
    const refinedNFRs = JSON.parse(JSON.stringify(baselineResult.nonFunctional || []));

    if (!userAnswers || Object.keys(userAnswers).length === 0) {
      return { functional: refinedFRs, nonFunctional: refinedNFRs };
    }

    const answers = Object.values(userAnswers);

    answers.forEach(ans => {
      const lowerAns = ans.toLowerCase();

      // 1. Match Performance & Latency answers
      if (/\b(latency|p95|p99|seconds?|ms|real-time|batch|throughput|turnaround|speed|fast)\b/i.test(lowerAns)) {
        // Refine Performance NFR
        const perfNFR = refinedNFRs.find(n => n.category.includes("Performance") || n.id.includes("PERF"));
        if (perfNFR) {
          perfNFR.description = `The system shall process and rank candidate resumes satisfying: "${ans}"`;
          perfNFR.measurableSLA = ans;
          perfNFR.verificationMethod = "Continuous automated load and latency benchmarking in CI/CD pipeline";
          perfNFR.isVague = false;
          perfNFR.vagueFactors = null;
          perfNFR.status = "Refined (IEEE-830 Compliant)";
        }
        // Also refine any related parsing/real-time FR
        const perfFR = refinedFRs.find(f => /\b(real time|batch|process resume|speed|fast)\b/i.test(f.rawStatement || f.description));
        if (perfFR) {
          perfFR.description = `The system shall execute resume ingestion and scoring adhering to verified SLA: ${ans}`;
          perfFR.acceptanceCriteria = [
            `Response time conforms to: ${ans}`,
            "Automated alert dispatched if latency exceeds threshold"
          ];
          perfFR.isVague = false;
          perfFR.vagueFactors = null;
          perfFR.status = "Refined & Quantified";
        }
      }

      // 2. Match Fairness, Bias & Compliance answers
      else if (/\b(bias|fair|fairness|demographic|blind|redact|pii|parity|cohort|gender|college|ethical)\b/i.test(lowerAns)) {
        const fairNFR = refinedNFRs.find(n => n.category.includes("Fairness") || n.id.includes("FAIR"));
        if (fairNFR) {
          fairNFR.description = `The system shall enforce algorithmic fairness and anti-bias protocols: "${ans}"`;
          fairNFR.measurableSLA = "Four-Fifths (80%) statistical parity ratio across demographic cohorts";
          fairNFR.verificationMethod = "Automated de-biasing test suite and quarterly statistical compliance audit";
          fairNFR.isVague = false;
          fairNFR.vagueFactors = null;
          fairNFR.status = "Refined (IEEE-830 Compliant)";
        }
        const fairFR = refinedFRs.find(f => /\b(bias|buyers|gender|college|fair|ethical)\b/i.test(f.rawStatement || f.description));
        if (fairFR) {
          fairFR.description = `The system shall enforce Demographic Blind Scoring by automatically redacting candidate PII, gender, age, and college background prior to scoring.`;
          fairFR.acceptanceCriteria = [
            "Candidate PII, age, gender, and institution name masked before model evaluation",
            "Model ranking strictly derived from verified skills, project scope, and relevant experience"
          ];
          fairFR.isVague = false;
          fairFR.vagueFactors = null;
          fairFR.status = "Refined & Quantified";
        }
      }

      // 3. Match Reliability, Accuracy & Benchmark answers
      else if (/\b(accuracy|agreement|recruiter|benchmark|confidence|false-negative|precision|recall|uptime)\b/i.test(lowerAns)) {
        const accNFR = refinedNFRs.find(n => n.category.includes("Reliability") || n.id.includes("ACC"));
        if (accNFR) {
          accNFR.description = `The system shall achieve verified candidate ranking precision: "${ans}"`;
          accNFR.measurableSLA = ans;
          accNFR.verificationMethod = "Automated test suite evaluation against labeled recruiter benchmark datasets";
          accNFR.isVague = false;
          accNFR.vagueFactors = null;
          accNFR.status = "Refined (IEEE-830 Compliant)";
        }
        const rankFR = refinedFRs.find(f => /\b(rank|relevance|job description|shortlist|trust|good enough)\b/i.test(f.rawStatement || f.description));
        if (rankFR) {
          rankFR.description = `The system shall rank candidates based on semantic relevance to the job description, achieving: ${ans}`;
          rankFR.acceptanceCriteria = [
            `Achieve target agreement with expert recruiter shortlists (${ans})`,
            "Borderline match scores (65-84%) automatically flagged for human recruiter review"
          ];
          rankFR.isVague = false;
          rankFR.vagueFactors = null;
          rankFR.status = "Refined & Quantified";
        }
      }

      // 4. Match Security & Privacy answers
      else if (/\b(encrypt|tls|aes|rbac|gdpr|ccpa|privacy|consent|retention|access control)\b/i.test(lowerAns)) {
        const secNFR = refinedNFRs.find(n => n.category.includes("Security") || n.id.includes("SEC"));
        if (secNFR) {
          secNFR.description = `The system shall enforce data security and candidate privacy controls: "${ans}"`;
          secNFR.measurableSLA = "TLS 1.3 in transit, AES-256 at rest, SOC 2 Type II audit trail";
          secNFR.verificationMethod = "Automated vulnerability scanning and penetration testing in staging";
          secNFR.isVague = false;
          secNFR.vagueFactors = null;
          secNFR.status = "Refined (IEEE-830 Compliant)";
        }
      }

      // 5. Match Delivery, Milestones & Scope answers
      else if (/\b(mvp|scope|beta|rollout|phased|weeks?|workflow|clicks?)\b/i.test(lowerAns)) {
        const mvpFR = refinedFRs.find(f => /\b(mvp|soon|delivery|milestone|release)\b/i.test(f.rawStatement || f.description));
        if (mvpFR) {
          mvpFR.description = `The system shall deliver verified core milestone capability: "${ans}"`;
          mvpFR.acceptanceCriteria = [
            `Core candidate shortlisting workflow delivered adhering to: ${ans}`,
            "Passes end-to-end user acceptance testing prior to release"
          ];
          mvpFR.isVague = false;
          mvpFR.vagueFactors = null;
          mvpFR.status = "Refined & Quantified";
        }
      }
    });

    return { functional: refinedFRs, nonFunctional: refinedNFRs };
  }
}

if (typeof window !== "undefined") {
  window.RequirementParser = RequirementParser;
}
