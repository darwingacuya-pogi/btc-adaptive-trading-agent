
import { requestAI } from "./ai-provider-manager.js";

function safeDecision(reason) {
  return {
    action: "WAIT",
    confidence: 0,
    reason,
    marketCondition: "UNCLEAR",
    provider: "NONE",
    analyzedAt: new Date().toISOString()
  };
}

export async function getAIDecision({
  marketAnalysis,
  riskContext = {},
  position = null
}, env) {
  try {
    const result = await requestAI(
      {
        marketAnalysis,
        riskContext,
        position
      },
      env
    );

    return {
      action: result.decision.action,
      confidence: result.decision.confidence,
      reason: result.decision.reason,
      marketCondition: result.decision.marketCondition,
      provider: result.provider,
      analyzedAt: new Date().toISOString()
    };

  } catch (error) {
    console.error("AI decision failed:", error.message);

    return safeDecision(
      "All AI providers unavailable. Trading entry blocked."
    );
  }
}
