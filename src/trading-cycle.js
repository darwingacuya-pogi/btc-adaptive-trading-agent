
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

  const market = await getMarketOverview();

  const indicators = calculateIndicators(market.candles);

  const marketAnalysis = analyzeMarket(market, indicators);

  let positionUpdate = null;
  let positionClosedThisCycle = false;

  // Monitor an existing position using only new completed candles.
  if (account.position) {
    const position = account.position;

    // Initialize tracking for positions created by an older version.
    if (!Number.isFinite(position.lastProcessedCandleTime)) {
      position.lastProcessedCandleTime = market.lastCandleTime;
    }

    const newCandles = market.candles.filter(candle =>
      candle.time > position.lastProcessedCandleTime &&
      candle.time > position.openedAtMs
    );

    for (const candle of newCandles) {
      positionUpdate = updatePaperPosition(account, candle);

      if (!positionUpdate.success) {
        throw new Error(positionUpdate.reason);
      }

      if (!account.position) {
        positionClosedThisCycle = true;
        break;
      }

      account.position.lastProcessedCandleTime = candle.time;
    }
  }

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

  if (positionClosedThisCycle) {
    execution = {
      success: true,
      action: "POSITION_CLOSED",
      reason: "Position closed. New entries are blocked for this cycle."
    };
  }

  else if (account.position) {
    execution = {
      success: true,
      action: "HOLD",
      reason: "An existing position is open."
    };
  }

  else if (
    ["LONG", "SHORT"].includes(decision.action) &&
    decision.confidence >= MIN_CONFIDENCE
  ) {
    const atr = indicators.atr14;
    const price = market.price;
    const atrPercent = (atr / price) * 100;

    if (atrPercent >= MAX_ATR_PERCENT) {
      execution.reason = "High volatility: entry blocked";
    } else {
      const side = decision.action;

      const directionIsValid =
        (side === "LONG" &&
          marketAnalysis.regime === "TRENDING_BULLISH") ||
        (side === "SHORT" &&
          marketAnalysis.regime === "TRENDING_BEARISH");

      if (!directionIsValid) {
        execution.reason =
          "AI decision does not match market trend";
      } else {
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

        if (execution.success) {
          execution.action = `OPEN_${side}`;

          // Do not process the candle that generated this entry.
          account.position.lastProcessedCandleTime =
            market.lastCandleTime;
        } else {
          execution.action = "BLOCKED";
        }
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
