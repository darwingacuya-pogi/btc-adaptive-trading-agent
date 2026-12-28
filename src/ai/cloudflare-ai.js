
const DEFAULT_MODEL = "@cf/openai/gpt-oss-20b";

const SYSTEM_INSTRUCTIONS = `
You are the analytical decision engine of a BTCUSDT
USDT-M Futures paper-trading system.

Analyze the supplied market data and return exactly one decision.

Available actions:
- LONG: Consider opening a simulated long position.
- SHORT: Consider opening a simulated short position.
- HOLD: Maintain an existing simulated position.
- WAIT: Do not enter a trade.

Rules:
1. Analyze trend, momentum, market regime and volatility.
2. Never invent missing market information.
3. Never force a trade when conditions are unclear.
4. Be conservative when indicators conflict.
5. High volatility requires extra caution.
6. Never recommend increasing leverage.
7. Never override the risk manager.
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

export async function requestCloudflare(payload, env) {
  if (!env.AI) {
    const error = new Error(
      "Cloudflare AI binding is not configured"
    );

    error.provider = "CLOUDFLARE";
    error.status = 0;

    throw error;
  }

  const result = await env.AI.run(
    env.CLOUDFLARE_MODEL || DEFAULT_MODEL,
    {
      messages: [
        {
          role: "system",
          content: SYSTEM_INSTRUCTIONS
        },
        {
          role: "user",
          content: JSON.stringify({
            marketAnalysis: payload.marketAnalysis,
            riskContext: payload.riskContext || {},
            currentPosition: payload.position || null
          })
        }
      ],

      max_tokens: 300,
      temperature: 0.2,

      response_format: {
        type: "json_object"
      }
    }
  );

  const content =
    typeof result === "string"
      ? result
      : result?.response;

  if (typeof content !== "string" || !content.trim()) {
    const error = new Error(
      "Cloudflare AI returned an empty or invalid response"
    );

    error.provider = "CLOUDFLARE";
    error.status = 502;

    throw error;
  }

  return content;
}
