
import { getMarketOverview } from "./market-data.js";

const STARTING_CAPITAL = 40;

async function initializePaperAccount(db) {
  const now = new Date().toISOString();

  await db.prepare(`
    INSERT OR IGNORE INTO paper_accounts (
      id,
      starting_balance,
      balance,
      daily_starting_balance,
      daily_realized_pnl,
      daily_date,
      created_at,
      updated_at
    )
    VALUES (1, ?, ?, ?, 0, ?, ?, ?)
  `).bind(
    STARTING_CAPITAL,
    STARTING_CAPITAL,
    STARTING_CAPITAL,
    now.slice(0, 10),
    now,
    now
  ).run();

  return db.prepare(`
    SELECT *
    FROM paper_accounts
    WHERE id = 1
  `).first();
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return Response.json({
        success: true,
        app: "BTC Adaptive Trading Agent",
        mode: "PAPER_TRADING",
        market: "BTCUSDT",
        exchange: "Binance USD-M Futures",
        timestamp: new Date().toISOString()
      });
    }

    if (url.pathname === "/api/database") {
      try {
        const account = await initializePaperAccount(env.DB);

        return Response.json({
          success: true,
          database: "CONNECTED",
          account: {
            startingBalance: account.starting_balance,
            balance: account.balance,
            dailyRealizedPnl: account.daily_realized_pnl,
            dailyDate: account.daily_date
          }
        });
      } catch (error) {
        return Response.json({
          success: false,
          database: "ERROR",
          error: error.message
        }, { status: 500 });
      }
    }

    if (url.pathname === "/api/market") {
      try {
        const market = await getMarketOverview();

        return Response.json({
          success: true,
          market
        });
      } catch (error) {
        return Response.json({
          success: false,
          error: error.message
        }, { status: 502 });
      }
    }

    return new Response(
      "BTC Adaptive Trading Agent is running.",
      { status: 200 }
    );
  }
};
