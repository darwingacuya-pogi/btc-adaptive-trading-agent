
const GROQ_API_URL =
  "https://api.groq.com/openai/v1/chat/completions";

const DEFAULT_MODEL = "openai/gpt-oss-20b";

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

export async function requestGroq(payload, env) {
  if (!env.GROQ_API_KEY) {
    throw new Error("GROQ_API_KEY is not configured");
  }

  const response = await fetch(GROQ_API_URL, {
    method: "POST",

    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${env.GROQ_API_KEY}`
    },

    body: JSON.stringify({
      model: env.GROQ_MODEL || DEFAULT_MODEL,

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

      temperature: 0.2,
      max_completion_tokens: 300,

      response_format: {
        type: "json_object"
      }
    })
  });

  if (!response.ok) {
    const errorText = await response.text();

    const error = new Error(
      `Groq API error ${response.status}: ${errorText}`
    );

    error.provider = "GROQ";
    error.status = response.status;

    throw error;
  }

  const result = await response.json();

  const content =
    result.choices?.[0]?.message?.content;

  if (typeof content !== "string" || !content.trim()) {
    const error = new Error(
      "Groq returned an empty or invalid response"
    );

    error.provider = "GROQ";
    error.status = 502;

    throw error;
  }

  return content;
}
