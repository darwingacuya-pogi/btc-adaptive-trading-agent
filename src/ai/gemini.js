const API_BASE_URL =
  "https://generativelanguage.googleapis.com/v1beta/models/";

const DEFAULT_MODEL = "gemini-2.5-flash";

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

export async function requestGemini(payload, env) {
  if (!env.GEMINI_API_KEY) {
    const error = new Error(
      "GEMINI_API_KEY is not configured"
    );

    error.provider = "GEMINI";
    error.status = 0;

    throw error;
  }

  const model = env.GEMINI_MODEL || DEFAULT_MODEL;

  const response = await fetch(
    `${API_BASE_URL}${model}:generateContent`,
    {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": env.GEMINI_API_KEY
      },

      body: JSON.stringify({
        systemInstruction: {
          parts: [
            {
              text: SYSTEM_INSTRUCTIONS
            }
          ]
        },

        contents: [
          {
            role: "user",
            parts: [
              {
                text: JSON.stringify({
                  marketAnalysis: payload.marketAnalysis,
                  riskContext: payload.riskContext || {},
                  currentPosition: payload.position || null
                })
              }
            ]
          }
        ],

        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 300,
          responseMimeType: "application/json"
        }
      })
    }
  );

  if (!response.ok) {
    const errorText = await response.text();

    const error = new Error(
      `Gemini API error ${response.status}: ${errorText}`
    );

    error.provider = "GEMINI";
    error.status = response.status;

    throw error;
  }

  const result = await response.json();

  const content =
    result.candidates?.[0]?.content?.parts
      ?.map(part => part.text || "")
      .join("")
      .trim();

  if (!content) {
    const error = new Error(
      "Gemini returned an empty or invalid response"
    );

    error.provider = "GEMINI";
    error.status = 502;

    throw error;
  }

  return content;
}
