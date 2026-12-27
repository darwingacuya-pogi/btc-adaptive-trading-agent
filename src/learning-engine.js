
export function evaluatePerformance(trades, startingCapital = 40) {
  if (!Array.isArray(trades)) {
    throw new Error("Trades must be an array");
  }

  const closedTrades = trades.filter(trade =>
    Number.isFinite(trade.pnl)
  );

  if (closedTrades.length === 0) {
    return {
      totalTrades: 0,
      winningTrades: 0,
      losingTrades: 0,
      winRate: 0,
      totalPnl: 0,
      currentCapital: startingCapital,
      profitFactor: 0,
      status: "COLLECTING_DATA",
      recommendation: "Continue paper trading to collect results."
    };
  }

  const winningTrades = closedTrades.filter(trade => trade.pnl > 0);
  const losingTrades = closedTrades.filter(trade => trade.pnl < 0);

  const totalPnl = closedTrades.reduce(
    (sum, trade) => sum + trade.pnl,
    0
  );

  const grossProfit = winningTrades.reduce(
    (sum, trade) => sum + trade.pnl,
    0
  );

  const grossLoss = Math.abs(
    losingTrades.reduce((sum, trade) => sum + trade.pnl, 0)
  );

  const winRate =
    (winningTrades.length / closedTrades.length) * 100;

  const profitFactor = grossLoss > 0
    ? grossProfit / grossLoss
    : grossProfit > 0 ? Infinity : 0;

  let cumulativePnl = 0;
  let peakPnl = 0;
  let maximumDrawdown = 0;

  for (const trade of closedTrades) {
    cumulativePnl += trade.pnl;
    peakPnl = Math.max(peakPnl, cumulativePnl);

    const drawdown = peakPnl - cumulativePnl;

    maximumDrawdown = Math.max(maximumDrawdown, drawdown);
  }

  let status = "COLLECTING_DATA";
  let recommendation = "Collect more completed trades.";

  if (closedTrades.length >= 30) {
    if (totalPnl > 0 && profitFactor > 1) {
      status = "POSITIVE_PERFORMANCE";
      recommendation =
        "Strategy shows positive historical performance. Continue validation.";
    } else {
      status = "NEEDS_REVIEW";
      recommendation =
        "Review strategy performance before considering any changes.";
    }
  }

  return {
    totalTrades: closedTrades.length,
    winningTrades: winningTrades.length,
    losingTrades: losingTrades.length,
    winRate: Number(winRate.toFixed(2)),
    totalPnl: Number(totalPnl.toFixed(4)),
    currentCapital: Number(
      (startingCapital + totalPnl).toFixed(4)
    ),
    profitFactor: Number.isFinite(profitFactor)
      ? Number(profitFactor.toFixed(2))
      : "Infinity",
    maximumDrawdown: Number(maximumDrawdown.toFixed(4)),
    status,
    recommendation,
    evaluatedAt: new Date().toISOString()
  };
}
