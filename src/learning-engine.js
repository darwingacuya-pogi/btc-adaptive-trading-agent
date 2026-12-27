
export function evaluatePerformance(trades, startingCapital = 40) {
  if (!Array.isArray(trades)) {
    throw new Error("Trades must be an array");
  }

  if (!Number.isFinite(startingCapital) || startingCapital <= 0) {
    throw new Error("Invalid starting capital");
  }

  // Prefer netPnl because it includes trading fees.
  const closedTrades = trades
    .map(trade => ({
      ...trade,
      performancePnl: Number.isFinite(trade.netPnl)
        ? trade.netPnl
        : trade.pnl
    }))
    .filter(trade => Number.isFinite(trade.performancePnl));

  const totalTrades = closedTrades.length;

  if (totalTrades === 0) {
    return {
      totalTrades: 0,
      winningTrades: 0,
      losingTrades: 0,
      winRate: 0,
      totalPnl: 0,
      currentCapital: startingCapital,
      profitFactor: 0,
      maximumDrawdown: 0,
      status: "COLLECTING_DATA",
      recommendation: "Continue paper trading to collect results.",
      evaluatedAt: new Date().toISOString()
    };
  }

  const winningTrades = closedTrades.filter(
    trade => trade.performancePnl > 0
  );

  const losingTrades = closedTrades.filter(
    trade => trade.performancePnl < 0
  );

  const totalPnl = closedTrades.reduce(
    (sum, trade) => sum + trade.performancePnl,
    0
  );

  const grossProfit = winningTrades.reduce(
    (sum, trade) => sum + trade.performancePnl,
    0
  );

  const grossLoss = Math.abs(
    losingTrades.reduce(
      (sum, trade) => sum + trade.performancePnl,
      0
    )
  );

  const winRate = (winningTrades.length / totalTrades) * 100;

  const profitFactor = grossLoss > 0
    ? grossProfit / grossLoss
    : grossProfit > 0 ? "Infinity" : 0;

  let cumulativePnl = 0;
  let peakEquity = startingCapital;
  let maximumDrawdown = 0;

  for (const trade of closedTrades) {
    cumulativePnl += trade.performancePnl;

    const equity = startingCapital + cumulativePnl;
    peakEquity = Math.max(peakEquity, equity);

    const drawdown = peakEquity - equity;
    maximumDrawdown = Math.max(maximumDrawdown, drawdown);
  }

  let status = "COLLECTING_DATA";
  let recommendation = "Collect more completed trades.";

  if (totalTrades >= 30) {
    if (
      totalPnl > 0 &&
      profitFactor !== 0 &&
      (profitFactor === "Infinity" || profitFactor > 1)
    ) {
      status = "POSITIVE_PERFORMANCE";
      recommendation =
        "Historical results are positive. Continue validation without automatically changing strategy settings.";
    } else {
      status = "NEEDS_REVIEW";
      recommendation =
        "Review strategy performance before considering any changes.";
    }
  }

  return {
    totalTrades,
    winningTrades: winningTrades.length,
    losingTrades: losingTrades.length,
    winRate: Number(winRate.toFixed(2)),
    totalPnl: Number(totalPnl.toFixed(4)),
    currentCapital: Number(
      (startingCapital + totalPnl).toFixed(4)
    ),
    profitFactor: profitFactor === "Infinity"
      ? "Infinity"
      : Number(profitFactor.toFixed(2)),
    maximumDrawdown: Number(maximumDrawdown.toFixed(4)),
    status,
    recommendation,
    evaluatedAt: new Date().toISOString()
  };
}
