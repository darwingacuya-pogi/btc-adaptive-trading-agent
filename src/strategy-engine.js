
export function analyzeMarket(market, indicators) {
  const price = market.price;
  const ema20 = indicators.ema20;
  const ema50 = indicators.ema50;
  const rsi = indicators.rsi14;
  const atr = indicators.atr14;

  if (
    !price ||
    !ema20 ||
    !ema50 ||
    rsi === null ||
    atr === null
  ) {
    throw new Error("Invalid market indicators");
  }

  const atrPercent = (atr / price) * 100;

  let regime = "SIDEWAYS";

  if (atrPercent >= 0.8) {
    regime = "HIGH_VOLATILITY";
  } else if (ema20 > ema50 && price > ema20) {
    regime = "TRENDING_BULLISH";
  } else if (ema20 < ema50 && price < ema20) {
    regime = "TRENDING_BEARISH";
  }

  let momentum = "NEUTRAL";

  if (rsi >= 60) momentum = "BULLISH";
  if (rsi <= 40) momentum = "BEARISH";

  return {
    symbol: market.symbol,
    price,
    regime,
    momentum,
    indicators: {
      ema20,
      ema50,
      rsi14: rsi,
      atr14: atr,
      atrPercent
    },
    analyzedAt: new Date().toISOString()
  };
}
