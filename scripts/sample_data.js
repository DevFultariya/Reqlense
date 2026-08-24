// sample_data.js - Official PDF Assignment Transcript for Simulation

const PDF_ASSIGNMENT_SCENARIO = {
  id: "pdf-resume-analyzer",
  title: "AI-Based Resume Analyzer (Assignment PDF Scenario)",
  description: "Live meeting between Hiring Manager and ML Engineer specifying requirements for automated resume shortlisting.",
  dialogue: [
    {
      id: 1,
      speaker: "Hiring Manager",
      text: "We need to build an AI-based resume analyzer that can automatically shortlist candidates for our software engineering roles."
    },
    {
      id: 2,
      speaker: "ML Engineer",
      text: "Okay. How should the system decide which candidates to shortlist?"
    },
    {
      id: 3,
      speaker: "Hiring Manager",
      text: "It should rank them based on relevance to the job description."
    },
    {
      id: 4,
      speaker: "ML Engineer",
      text: "How are we defining relevance?"
    },
    {
      id: 5,
      speaker: "Hiring Manager",
      text: "Mainly skills and experience. And overall profile strength."
    },
    {
      id: 6,
      speaker: "ML Engineer",
      text: "What does overall profile strength include?"
    },
    {
      id: 7,
      speaker: "Hiring Manager",
      text: "Things like good companies, solid projects, impactful work."
    },
    {
      id: 8,
      speaker: "ML Engineer",
      text: "Should we prioritize years of experience?"
    },
    {
      id: 9,
      speaker: "Hiring Manager",
      text: "Yes, but not strictly. Sometimes a strong fresher is better than someone with 5 average years."
    },
    {
      id: 10,
      speaker: "ML Engineer",
      text: "Do we have historical hiring data to train the system?"
    },
    {
      id: 11,
      speaker: "Hiring Manager",
      text: "We have past resumes and hiring decisions, but they’re not very structured."
    },
    {
      id: 12,
      speaker: "ML Engineer",
      text: "How accurate should the system be?"
    },
    {
      id: 13,
      speaker: "Hiring Manager",
      text: "It should be good enough so that HR trusts it."
    },
    {
      id: 14,
      speaker: "ML Engineer",
      text: "Do we need explainability? For example, why a candidate was ranked higher?"
    },
    {
      id: 15,
      speaker: "Hiring Manager",
      text: "Yes, that would be useful."
    },
    {
      id: 16,
      speaker: "ML Engineer",
      text: "Are there any constraints regarding bias or fairness?"
    },
    {
      id: 17,
      speaker: "Hiring Manager",
      text: "Yes, we must avoid bias, especially related to gender or college background."
    },
    {
      id: 18,
      speaker: "ML Engineer",
      text: "Should the system process resumes in real-time or batch mode?"
    },
    {
      id: 19,
      speaker: "Hiring Manager",
      text: "It shouldn’t be slow."
    },
    {
      id: 20,
      speaker: "ML Engineer",
      text: "What is the expected response time per resume?"
    },
    {
      id: 21,
      speaker: "Hiring Manager",
      text: "Ideally quick."
    },
    {
      id: 22,
      speaker: "ML Engineer",
      text: "What is the timeline for delivery?"
    },
    {
      id: 23,
      speaker: "Hiring Manager",
      text: "We need an MVP soon."
    }
  ]
};

if (typeof window !== "undefined") {
  window.PDF_ASSIGNMENT_SCENARIO = PDF_ASSIGNMENT_SCENARIO;
}
