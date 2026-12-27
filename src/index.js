
import { getMarketOverview } from "./market-data.js";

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
