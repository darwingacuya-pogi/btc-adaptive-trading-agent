
const BINANCE_API = "https://fapi.binance.com";

async function binanceRequest(endpoint) {
  const response = await fetch(`${BINANCE_API}${endpoint}`);

  if (!response.ok) {
    throw new Error(`Binance API error: ${response.status}`);
  }

  return response.json();
}

export async function getMarketOverview() {
  const [ticker, candles] = await Promise.all([
    binanceRequest("/fapi/v1/ticker/24hr?symbol=BTCUSDT"),
    binanceRequest("/fapi/v1/klines?symbol=BTCUSDT&interval=15m&limit=50")
  ]);

  return {
    symbol: "BTCUSDT",
    price: Number(ticker.lastPrice),
    priceChange24h: Number(ticker.priceChangePercent),
    high24h: Number(ticker.highPrice),
    low24h: Number(ticker.lowPrice),
    volume24h: Number(ticker.volume),

    timeframe: "15m",

    candles: candles.map(candle => ({
      time: candle[0],
      open: Number(candle[1]),
      high: Number(candle[2]),
      low: Number(candle[3]),
      close: Number(candle[4]),
      volume: Number(candle[5])
    }))
  };
}
