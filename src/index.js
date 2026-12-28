
import { getMarketOverview } from "./market-data.js";
import { loadPaperAccount } from "./database.js";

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
        const account = await loadPaperAccount(env.DB);

        return Response.json({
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
