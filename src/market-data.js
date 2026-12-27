
const BINANCE_API = "https://fapi.binance.com";

async function binanceRequest(endpoint) {
  const response = await fetch(`${BINANCE_API}${endpoint}`);

  if (!response.ok) {
    throw new Error(`Binance API error: ${response.status}`);
  }

  return response.json();
}

export async function getMarketOverview() {
  const [ticker, rawCandles] = await Promise.all([
    binanceRequest("/fapi/v1/ticker/24hr?symbol=BTCUSDT"),
    binanceRequest("/fapi/v1/klines?symbol=BTCUSDT&interval=15m&limit=100")
  ]);

  const now = Date.now();

  // Only use fully closed candles.
  const candles = rawCandles
    .filter(candle => Number(candle[6]) <= now)
    .map(candle => ({
      time: Number(candle[0]),
      closeTime: Number(candle[6]),
      open: Number(candle[1]),
      high: Number(candle[2]),
      low: Number(candle[3]),
      close: Number(candle[4]),
      volume: Number(candle[5])
    }));

  if (candles.length < 50) {
    throw new Error("Not enough completed candles for analysis");
  }

  const latestClosedCandle = candles[candles.length - 1];

  return {
    symbol: "BTCUSDT",

    // Strategy price comes from the latest completed candle.
    price: latestClosedCandle.close,

    // Live ticker is provided separately for dashboard display.
    livePrice: Number(ticker.lastPrice),

    priceChange24h: Number(ticker.priceChangePercent),
    high24h: Number(ticker.highPrice),
    low24h: Number(ticker.lowPrice),
    volume24h: Number(ticker.volume),

    timeframe: "15m",
    candles,
    lastCandleTime: latestClosedCandle.time,
    lastCandleCloseTime: latestClosedCandle.closeTime
  };
}
