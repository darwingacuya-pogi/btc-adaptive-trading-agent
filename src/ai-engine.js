
const OPENAI_API_URL = "https://api.openai.com/v1/responses";

const SYSTEM_INSTRUCTIONS = `
You are the analytical decision engine of a BTCUSDT
USDT-M Futures paper-trading system.

Your task is to analyze supplied market data and return
one trading decision.

Available actions:
- LONG: Consider opening a simulated long position.
- SHORT: Consider opening a simulated short position.
- HOLD: Maintain an existing simulated position.
- WAIT: Do not enter a trade.

Rules:
1. Analyze the market regime, trend, momentum and volatility.
2. Do not invent missing market information.
3. Do not force a trade when conditions are unclear.
4. High volatility requires extra caution.
5. Never recommend increasing leverage.
6. Never override the risk manager.
7. Be conservative when signals conflict.
8. Confidence must be between 0 and 1.
9. Return valid JSON only.

Required JSON format:
{
  "action": "LONG | SHORT | HOLD | WAIT",
  "confidence": 0.0,
  "reason": "Short explanation",
  "marketCondition": "TRENDING | SIDEWAYS | HIGH_VOLATILITY | UNCLEAR"
}
`;

function extractOutputText(response) {
  if (typeof response.output_text === "string") {
    return response.output_text;
  }

  for (const item of response.output || []) {
    if (item.type !== "message") continue;

    for (const content of item.content || []) {
      if (content.type === "output_text") {
        return content.text;
      }
    }
  }

  throw new Error("No text returned by OpenAI");
}

function safeDecision(reason) {
  return {
    action: "WAIT",
    confidence: 0,
    reason,
    marketCondition: "UNCLEAR"
  };
}

export async function getAIDecision({
  marketAnalysis,
  riskContext = {},
  position = null
}, env) {
  if (!env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY is not configured");
  }

  if (!env.OPENAI_MODEL) {
    throw new Error("OPENAI_MODEL is not configured");
  }

  const response = await fetch(OPENAI_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${env.OPENAI_API_KEY}`
    },
    body: JSON.stringify({
      model: env.OPENAI_MODEL,
      instructions: SYSTEM_INSTRUCTIONS,
      input: JSON.stringify({
        marketAnalysis,
        riskContext,
        currentPosition: position
      }),
      max_output_tokens: 300
    })
  });

  if (!response.ok) {
    const errorText = await response.text();

    throw new Error(
      `OpenAI API error ${response.status}: ${errorText}`
    );
  }

  const result = await response.json();
  const outputText = extractOutputText(result);

  let decision;

  try {
    decision = JSON.parse(outputText);
  } catch {
    return safeDecision("AI returned invalid JSON");
  }

  const validActions = ["LONG", "SHORT", "HOLD", "WAIT"];
  const validConditions = [
    "TRENDING",
    "SIDEWAYS",
    "HIGH_VOLATILITY",
    "UNCLEAR"
  ];

  if (
    !validActions.includes(decision.action) ||
    !Number.isFinite(decision.confidence) ||
    decision.confidence < 0 ||
    decision.confidence > 1 ||
    typeof decision.reason !== "string" ||
    !validConditions.includes(decision.marketCondition)
  ) {
    return safeDecision("AI returned an invalid decision");
  }

  return {
    action: decision.action,
    confidence: decision.confidence,
    reason: decision.reason,
    marketCondition: decision.marketCondition,
    analyzedAt: new Date().toISOString()
  };
}
