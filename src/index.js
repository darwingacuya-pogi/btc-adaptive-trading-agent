
import { getMarketOverview } from "./market-data.js";
import {
  loadPaperAccount,
  savePaperAccount,
  acquireCycleLock,
  releaseCycleLock
} from "./database.js";

import { getAIDecision } from "./ai-engine.js";
import { runTradingCycle } from "./trading-cycle.js";

function json(data, status = 200) {
  return Response.json(data, { status });
}

function isAuthorized(request, env) {
  const secret = env.TRADING_CYCLE_SECRET;

  if (!secret) {
    return false;
  }

  return request.headers.get("Authorization") ===
    `Bearer ${secret}`;
}

async function recordCycle(db, {
  success,
  action = null,
  marketPrice = null,
  error = null
}) {
  await db.prepare(`
    INSERT INTO cycle_runs (
      success,
      action,
      market_price,
      error,
      completed_at
    )
    VALUES (?, ?, ?, ?, ?)
  `).bind(
    success ? 1 : 0,
    action,
    marketPrice,
    error,
    new Date().toISOString()
  ).run();
}

async function recordAIDecision(db, result) {
  if (!result?.decision) return;

  const decision = result.decision;

  await db.prepare(`
    INSERT INTO ai_decisions (
      action,
      confidence,
      reason,
      market_condition,
      market_price,
      created_at
    )
    VALUES (?, ?, ?, ?, ?, ?)
  `).bind(
    decision.action,
    decision.confidence,
    decision.reason,
    decision.marketCondition,
    result.market?.price ?? null,
    decision.analyzedAt || new Date().toISOString()
  ).run();
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Health check.
    if (
      url.pathname === "/api/health" &&
      request.method === "GET"
    ) {
      return json({
        success: true,
        app: "BTC Adaptive Trading Agent",
        mode: "PAPER_TRADING",
        market: "BTCUSDT",
        exchange: "Binance USD-M Futures",
        timestamp: new Date().toISOString()
      });
    }

    // Database account status.
    if (
      url.pathname === "/api/database" &&
      request.method === "GET"
    ) {
      try {
        const account = await loadPaperAccount(env.DB);

        return json({
          success: true,
          database: "CONNECTED",
          account: {
            startingBalance: account.startingBalance,
            balance: account.balance,
            dailyStartingBalance: account.dailyStartingBalance,
            dailyRealizedPnl: account.dailyRealizedPnl,
            dailyDate: account.dailyDate,
            hasOpenPosition: Boolean(account.position),
            totalTrades: account.trades.length
          }
        });
      } catch (error) {
        return json({
          success: false,
          database: "ERROR",
          error: error.message
        }, 500);
      }
    }

    // AI provider connection test.
    if (url.pathname === "/api/ai-test") {
      if (request.method !== "POST") {
        return json({
          success: false,
          error: "POST method required"
        }, 405);
      }

      if (!isAuthorized(request, env)) {
        return json({
          success: false,
          error: "Unauthorized"
        }, 401);
      }

      try {
        const decision = await getAIDecision({
          marketAnalysis: {
            symbol: "BTCUSDT",
            price: 90000,
            regime: "SIDEWAYS",
            momentum: "NEUTRAL",
            indicators: {
              ema20: 90000,
              ema50: 90000,
              rsi14: 50,
              atr14: 300,
              atrPercent: 0.33
            }
          },
          riskContext: {
            balance: 40,
            dailyRealizedPnl: 0,
            dailyStartingBalance: 40
          },
          position: null
        }, env);

        const aiConnected =
          decision.provider !== "NONE";

        return json({
          success: aiConnected,
          test: "AI_PROVIDER_CONNECTION",
          aiConnected,
          decision
        }, aiConnected ? 200 : 502);

      } catch (error) {
        return json({
          success: false,
          test: "AI_PROVIDER_CONNECTION",
          aiConnected: false,
          error: error.message
        }, 502);
      }
    }

    // Market data.
    if (
      url.pathname === "/api/market" &&
      request.method === "GET"
    ) {
      try {
        const market = await getMarketOverview();

        return json({
          success: true,
          market
        });
      } catch (error) {
        return json({
          success: false,
          error: error.message
        }, 502);
      }
    }

    // Execute one protected paper-trading cycle.
    if (url.pathname === "/api/trading-cycle") {
      if (request.method !== "POST") {
        return json({
          success: false,
          error: "POST method required"
        }, 405);
      }

      if (!isAuthorized(request, env)) {
        return json({
          success: false,
          error: "Unauthorized"
        }, 401);
      }

      if (!env.DB) {
        return json({
          success: false,
          error: "D1 database binding is missing"
        }, 500);
      }

      const ownerToken = crypto.randomUUID();
      let lockAcquired = false;
      let cycleResult = null;

      try {
        // Acquire the lock before loading account state.
        const lock = await acquireCycleLock(
          env.DB,
          ownerToken
        );

        if (!lock.acquired) {
          return json({
            success: false,
            error: "Another trading cycle is already running"
          }, 409);
        }

        lockAcquired = true;

        // Load the latest persisted account.
        const account = await loadPaperAccount(env.DB);

        // Execute the existing paper-trading engine.
        cycleResult = await runTradingCycle(account, env);

        if (!cycleResult?.success) {
          throw new Error(
            "Trading cycle did not complete successfully"
          );
        }

        // Persist the account before reporting success.
        await savePaperAccount(env.DB, account);

        // Record AI decision and cycle history.
        try {
          await recordAIDecision(env.DB, cycleResult);

          await recordCycle(env.DB, {
            success: true,
            action: cycleResult.execution?.action || "NONE",
            marketPrice: cycleResult.market?.price ?? null
          });
        } catch (logError) {
          // Logging failure must not hide a successfully
          // persisted paper-trading cycle.
          console.error(
            "Cycle logging failed:",
            logError.message
          );
        }

        return json({
          success: true,
          message: "Paper-trading cycle completed",
          result: cycleResult
        });

      } catch (error) {
        console.error(
          "Trading cycle failed:",
          error.message
        );

        if (lockAcquired) {
          try {
            await recordCycle(env.DB, {
              success: false,
              action: null,
              marketPrice: null,
              error: error.message
            });
          } catch (logError) {
            console.error(
              "Failed to record cycle error:",
              logError.message
            );
          }
        }

        return json({
          success: false,
          error: error.message
        }, 500);

      } finally {
        if (lockAcquired) {
          try {
            await releaseCycleLock(
              env.DB,
              ownerToken
            );
          } catch (lockError) {
            console.error(
              "Cycle lock release failed:",
              lockError.message
            );
          }
        }
      }
    }

    return json({
      success: false,
      error: "Endpoint not found"
    }, 404);
  }
};
