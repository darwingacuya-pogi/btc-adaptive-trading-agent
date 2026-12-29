
const RISK_PER_TRADE = 0.01; // 1% of account equity
const MAX_DAILY_LOSS = 0.03; // 3% of starting daily balance
const MAX_LEVERAGE = 1;

export function calculatePositionRisk({
  equity,
  startingDailyBalance,
  dailyRealizedPnl,
  entryPrice,
  stopPrice,
  side,
  leverage = 1
}) {
  if (
    !Number.isFinite(equity) ||
    !Number.isFinite(startingDailyBalance) ||
    !Number.isFinite(dailyRealizedPnl) ||
    !Number.isFinite(entryPrice) ||
    !Number.isFinite(stopPrice) ||
    !Number.isFinite(leverage) ||
    equity <= 0 ||
    startingDailyBalance <= 0 ||
    entryPrice <= 0 ||
    stopPrice <= 0 ||
    leverage <= 0
  ) {
    return {
      allowed: false,
      reason: "Invalid account, leverage or price data"
    };
  }

  if (side !== "LONG" && side !== "SHORT") {
    return {
      allowed: false,
      reason: "Invalid trade direction"
    };
  }

  if (
    (side === "LONG" && stopPrice >= entryPrice) ||
    (side === "SHORT" && stopPrice <= entryPrice)
  ) {
    return {
      allowed: false,
      reason: "Stop-loss is on the wrong side of entry"
    };
  }

  const dailyLossLimit =
    startingDailyBalance * MAX_DAILY_LOSS;

  const remainingDailyLossCapacity =
    dailyLossLimit + dailyRealizedPnl;

  if (remainingDailyLossCapacity <= 0) {
    return {
      allowed: false,
      reason: "Daily loss limit reached"
    };
  }

  const effectiveLeverage = Math.min(
    leverage,
    MAX_LEVERAGE
  );

  const normalRiskBudget = equity * RISK_PER_TRADE;

  // Never allocate more than the remaining daily loss capacity.
  const riskBudget = Math.min(
    normalRiskBudget,
    remainingDailyLossCapacity
  );

  const stopDistance = Math.abs(
    entryPrice - stopPrice
  );

  const riskBasedQuantity =
    riskBudget / stopDistance;

  const maximumNotional =
    equity * effectiveLeverage;

  const maximumQuantity =
    maximumNotional / entryPrice;

  const quantity = Math.min(
    riskBasedQuantity,
    maximumQuantity
  );

  if (!Number.isFinite(quantity) || quantity <= 0) {
    return {
      allowed: false,
      reason: "Unable to calculate safe position size"
    };
  }

  const notional = quantity * entryPrice;

  const estimatedRisk =
    quantity * stopDistance;

  if (
    !Number.isFinite(notional) ||
    !Number.isFinite(estimatedRisk)
  ) {
    return {
      allowed: false,
      reason: "Invalid calculated position values"
    };
  }

  return {
    allowed: true,
    side,
    entryPrice,
    stopPrice,
    quantity,
    notional,
    leverage: effectiveLeverage,
    riskBudget,
    estimatedRisk,
    dailyLossLimit,
    remainingDailyLossCapacity
  };
}
