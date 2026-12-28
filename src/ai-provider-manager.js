import { requestGroq } from "./ai/groq.js";
import { requestCloudflare } from "./ai/cloudflare-ai.js";
import { requestGemini } from "./ai/gemini.js";

const PROVIDERS = [
  {
    name: "GROQ",
    request: requestGroq
  },
  {
    name: "CLOUDFLARE",
    request: requestCloudflare
  },
  {
    name: "GEMINI",
    request: requestGemini
  }
];

function validateDecision(content) {
  const decision = JSON.parse(content);

  const validActions = [
    "LONG",
    "SHORT",
    "HOLD",
    "WAIT"
  ];

  const validConditions = [
    "TRENDING",
    "SIDEWAYS",
    "HIGH_VOLATILITY",
    "UNCLEAR"
  ];

  if (!validActions.includes(decision.action)) {
    throw new Error("Invalid AI action");
  }

  if (
    typeof decision.confidence !== "number" ||
    !Number.isFinite(decision.confidence) ||
    decision.confidence < 0 ||
    decision.confidence > 1
  ) {
    throw new Error("Invalid AI confidence");
  }

  if (
    typeof decision.reason !== "string" ||
    !decision.reason.trim()
  ) {
    throw new Error("Invalid AI reason");
  }

  if (!validConditions.includes(decision.marketCondition)) {
    throw new Error("Invalid AI market condition");
  }

  return decision;
}

export async function requestAI(payload, env) {
  const errors = [];

  for (const provider of PROVIDERS) {
    try {
      const content = await provider.request(payload, env);

      if (typeof content !== "string" || !content.trim()) {
        throw new Error("Provider returned an empty response");
      }

      const decision = validateDecision(content);

      return {
        success: true,
        provider: provider.name,
        decision
      };

    } catch (error) {
      errors.push({
        provider: provider.name,
        status: error.status || 0,
        message: error.message || "Unknown provider error"
      });

      console.error(
        `${provider.name} failed:`,
        error.message
      );
    }
  }

  const finalError = new Error(
    "All AI providers failed. Safe WAIT required."
  );

  finalError.provider = "ALL";
  finalError.errors = errors;

  throw finalError;
}
