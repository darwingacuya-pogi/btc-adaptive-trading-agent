
import { getMarketOverview } from "./market-data.js";
import { calculateIndicators } from "./indicators.js";
import { analyzeMarket } from "./strategy-engine.js";
import { getAIDecision } from "./ai-engine.js";

import {
  openPaperPosition,
  updatePaperPosition
} from "./paper-trader.js";

const MIN_CONFIDENCE = 0.65;
const STOP_ATR_MULTIPLIER = 1.5;
const MAX_ATR_PERCENT = 0.8;

export async function runTradingCycle(account, env) {
  if (!account || !Number.isFinite(account.balance)) {
    throw new Error("Invalid paper-trading account");
  }

  // 1. Retrieve market data
  const market = await getMarketOverview();

  // 2. Calculate indicators
  const indicators = calculateIndicators(market.candles);

  // 3. Analyze market conditions
  const marketAnalysis = analyzeMarket(market, indicators);

  // 4. Update an existing paper position
  let positionUpdate = null;

  if (account.position) {
    const latestCandle = market.candles[
      market.candles.length - 1
    ];

    positionUpdate = updatePaperPosition(
      account,
      latestCandle
    );

    if (!positionUpdate.success) {
      throw new Error(positionUpdate.reason);
    }
  }

  // 5. Ask the AI for its decision
  const decision = await getAIDecision({
    marketAnalysis,
    riskContext: {
      balance: account.balance,
      dailyRealizedPnl: account.dailyRealizedPnl,
      dailyStartingBalance: account.dailyStartingBalance
    },
    position: account.position
  }, env);

  let execution = {
    success: false,
    action: "NONE",
    reason: "No trade executed"
  };

  // 6. Do not open another position
  if (account.position) {
    execution = {
      success: true,
      action: "HOLD",
      reason: "An existing position is open"
    };
  }

  // 7. Validate a new trade
  else if (
    ["LONG", "SHORT"].includes(decision.action) &&
    decision.confidence >= MIN_CONFIDENCE
  ) {
    const atr = indicators.atr14;
    const price = market.price;
    const atrPercent = (atr / price) * 100;

    if (atrPercent >= MAX_ATR_PERCENT) {
      execution.reason = "High volatility: entry blocked";
    }

    else {
      const side = decision.action;

      const directionIsValid =
        (side === "LONG" &&
          marketAnalysis.regime === "TRENDING_BULLISH") ||
        (side === "SHORT" &&
          marketAnalysis.regime === "TRENDING_BEARISH");

      if (!directionIsValid) {
        execution.reason =
          "AI decision does not match market trend";
      }

      else {
        const stopDistance = atr * STOP_ATR_MULTIPLIER;

        const stopPrice = side === "LONG"
          ? price - stopDistance
          : price + stopDistance;

        execution = openPaperPosition(account, {
          side,
          entryPrice: price,
          stopPrice,
          leverage: 1
        });

        execution.action = execution.success
          ? `OPEN_${side}`
          : "BLOCKED";
      }
    }
  }

  return {
    success: true,
    mode: "PAPER_TRADING",
    market,
    indicators,
    marketAnalysis,
    decision,
    execution,
    positionUpdate,
    account: {
      balance: account.balance,
      dailyRealizedPnl: account.dailyRealizedPnl,
      openPosition: account.position,
      totalTrades: account.trades.length
    },
    completedAt: new Date().toISOString()
  };
}
