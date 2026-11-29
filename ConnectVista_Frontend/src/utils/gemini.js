import API from "../services/api";

/**
 * AI features are proxied through the backend (/ai/*) so no API key ships in the browser bundle.
 */

let aiStatusPromise = null;
/** Whether the backend has an AI key configured. Cached; resolves false on any error (never throws, never logs). */
export const isAIAvailable = () => {
  if (!aiStatusPromise) {
    aiStatusPromise = API.get("/ai/status")
      .then((res) => !!res.data?.data?.available)
      .catch(() => false);
  }
  return aiStatusPromise;
};

/**
 * Generate a review comment based on stars and optional tags
 * @param {number} rating - Star rating (1-5)
 * @param {string[]} tags - Optional quality tags (e.g., "Punctual", "Clean")
 * @param {string} serviceName - Name of the service provided
 * @returns {Promise<string>} - Generated review text ("" on failure)
 */
export const generateAIReview = async (rating, tags = [], serviceName = "") => {
  try {
    const res = await API.post("/ai/review-suggestion", {
      rating: Math.min(5, Math.max(1, Math.round(Number(rating) || 0))),
      tags: (tags || []).slice(0, 10).map(String),
      serviceName: String(serviceName || "").slice(0, 100),
    });
    return (res.data?.data?.review || "").trim();
  } catch (error) {
    void error; // AI is optional: the caller shows a friendly message
    return "";
  }
};

/**
 * Chat with the ConnectVista assistant via the backend proxy.
 * @param {string} message
 * @param {{role: string, content: string}[]} history
 * @returns {Promise<string>} reply text
 */
export const sendAIChat = async (message, history = []) => {
  const res = await API.post("/ai/chat", {
    message: String(message).slice(0, 2000),
    history: history.slice(-20).map((h) => ({ role: h.role, content: String(h.content).slice(0, 2000) })),
  });
  return res.data?.data?.reply || res.data?.reply || "";
};

/**
 * Get suggested tags based on service type
 * @param {string} serviceType - Type of service
 * @returns {string[]} - Array of suggested tags
 */
export const getReviewTags = (serviceType = "") => {
  const commonTags = ["Professional", "Punctual", "Great Value", "Polite", "Expert", "Reliable"];
  
  const specializedTags = {
    "plumbing": ["Clean work", "Fast leak fix", "Knowledgable"],
    "cleaning": ["Spotless", "Deep cleaning", "Attentive to detail"],
    "electrical": ["Safety focused", "Quick diagnosis", "Professional tools"],
    "tutoring": ["Patient", "Clear explanations", "Effective"],
    "beauty": ["Talented", "Used good products", "Relaxing"]
  };

  const type = (serviceType || "").toLowerCase();
  for (const key in specializedTags) {
    if (type.includes(key)) {
      return [...commonTags, ...specializedTags[key]];
    }
  }

  return commonTags;
};
