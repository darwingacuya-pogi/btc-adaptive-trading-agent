import { requestGroq } from "./ai/groq.js";
import { requestCloudflare } from "./ai/cloudflare-ai.js";
import { requestGemini } from "./ai/gemini.js";

// Provider priority.
// Groq is always attempted first on every new request.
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

export async function requestAI(payload, env) {
  const errors = [];

  for (const provider of PROVIDERS) {
    try {
      const content = await provider.request(payload, env);

      if (typeof content !== "string" || !content.trim()) {
        throw new Error("Provider returned an empty response");
      }

      return {
        success: true,
        provider: provider.name,
        content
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
    "All AI providers are unavailable. Safe WAIT required."
  );

  finalError.provider = "ALL";
  finalError.errors = errors;

  throw finalError;
}
