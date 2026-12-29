
import { calculatePositionRisk } from "./risk-manager.js";

const STARTING_CAPITAL = 40;
const TRADING_FEE_RATE = 0.0005; // 0.05% per side
const MAX_DAILY_LOSS = 0.03;

function getGrossPnl(position, price) {
  const direction = position.side === "LONG" ? 1 : -1;

  return (
    (price - position.entryPrice) *
    position.quantity *
    direction
  );
}

function getEstimatedNetPositionPnl(position, price) {
  const grossPnl = getGrossPnl(position, price);
  const estimatedExitFee =
    price * position.quantity * TRADING_FEE_RATE;

  return grossPnl - position.entryFee - estimatedExitFee;
}

function getDailyLossLimit(account) {
  return account.dailyStartingBalance * MAX_DAILY_LOSS;
}

export function createPaperAccount() {
  return {
    balance: STARTING_CAPITAL,
    startingBalance: STARTING_CAPITAL,
    dailyStartingBalance: STARTING_CAPITAL,
    dailyRealizedPnl: 0,
    position: null,
    trades: []
  };
}

export function openPaperPosition(account, {
  side,
  entryPrice,
  stopPrice,
  leverage = 1
}) {
  if (!account || account.position) {
    return {
      success: false,
      reason: "A position is already open or account is invalid"
    };
  }

  if (
    !Number.isFinite(account.balance) ||
    !Number.isFinite(account.dailyStartingBalance) ||
    !Number.isFinite(account.dailyRealizedPnl) ||
    account.balance <= 0 ||
    account.dailyStartingBalance <= 0
  ) {
    return {
      success: false,
      reason: "Invalid account balance or daily risk data"
    };
  }

  const risk = calculatePositionRisk({
    equity: account.balance,
    startingDailyBalance: account.dailyStartingBalance,
    dailyRealizedPnl: account.dailyRealizedPnl,
    entryPrice,
    stopPrice,
    side,
    leverage
  });

  if (!risk.allowed) {
    return {
      success: false,
      reason: risk.reason
    };
  }

  const stopDistance = Math.abs(entryPrice - stopPrice);

  // Include both entry and estimated stop-exit fees
  // inside the risk budget.
  const totalRiskPerUnit =
    stopDistance +
    (entryPrice + stopPrice) * TRADING_FEE_RATE;

  const feeAdjustedQuantity =
    risk.riskBudget / totalRiskPerUnit;

  const quantity = Math.min(
    risk.quantity,
    feeAdjustedQuantity
  );

  const notional = quantity * entryPrice;

  const entryFee =
    notional * TRADING_FEE_RATE;

  const estimatedRisk =
    quantity * stopDistance + entryFee +
    stopPrice * quantity * TRADING_FEE_RATE;

  if (
    !Number.isFinite(quantity) ||
    !Number.isFinite(notional) ||
    !Number.isFinite(entryFee) ||
    !Number.isFinite(estimatedRisk) ||
    quantity <= 0 ||
    notional <= 0 ||
    estimatedRisk > risk.riskBudget
  ) {
    return {
      success: false,
      reason: "Fee-adjusted position risk is invalid"
    };
  }

  if (entryFee >= account.balance) {
    return {
      success: false,
      reason: "Insufficient simulated balance for fees"
    };
  }

  const nextBalance = account.balance - entryFee;

  if (!Number.isFinite(nextBalance) || nextBalance <= 0) {
    return {
      success: false,
      reason: "Insufficient balance after entry fee"
    };
  }

  account.balance = nextBalance;

  account.position = {
    side,
    entryPrice,
    currentPrice: entryPrice,
    stopPrice,
    quantity,
    notional,
    leverage: risk.leverage,
    estimatedRisk,
    entryFee,
    openedAt: new Date().toISOString(),
    openedAtMs: Date.now()
  };

  return {
    success: true,
    position: account.position,
    balance: account.balance
  };
}

export function closePaperPosition(
  account,
  exitPrice,
  reason = "MANUAL"
) {
  const position = account?.position;

  if (!position) {
    return {
      success: false,
      reason: "No open position"
    };
  }

  if (
    !Number.isFinite(exitPrice) ||
    exitPrice <= 0 ||
    !["LONG", "SHORT"].includes(position.side) ||
    !Number.isFinite(position.entryPrice) ||
    !Number.isFinite(position.quantity) ||
    !Number.isFinite(position.entryFee) ||
    position.entryPrice <= 0 ||
    position.quantity <= 0 ||
    position.entryFee < 0 ||
    !Number.isFinite(account.balance) ||
    !Number.isFinite(account.dailyRealizedPnl)
  ) {
    return {
      success: false,
      reason: "Invalid position or exit data"
    };
  }

  const grossPnl = getGrossPnl(position, exitPrice);

  const exitFee =
    exitPrice * position.quantity * TRADING_FEE_RATE;

  const netPnl =
    grossPnl - position.entryFee - exitFee;

  // Entry fee was already deducted when the position opened.
  const nextBalance =
    account.balance + grossPnl - exitFee;

  const nextDailyPnl =
    account.dailyRealizedPnl + netPnl;

  if (
    !Number.isFinite(nextBalance) ||
    !Number.isFinite(nextDailyPnl)
  ) {
    return {
      success: false,
      reason: "Invalid balance calculation"
    };
  }

  const trade = {
    side: position.side,
    entryPrice: position.entryPrice,
    exitPrice,
    quantity: position.quantity,
    grossPnl,
    entryFee: position.entryFee,
    exitFee,
    netPnl,
    pnl: netPnl,
    reason,
    openedAt: position.openedAt,
    closedAt: new Date().toISOString()
  };

  account.balance = nextBalance;
  account.dailyRealizedPnl = nextDailyPnl;

  if (!Array.isArray(account.trades)) {
    account.trades = [];
  }

  account.trades.push(trade);
  account.position = null;

  return {
    success: true,
    trade,
    balance: account.balance
  };
}

export function updatePaperPosition(account, candle) {
  const position = account?.position;

  if (!position) {
    return {
      success: true,
      hasPosition: false
    };
  }

  if (
    !candle ||
    !Number.isFinite(candle.open) ||
    !Number.isFinite(candle.high) ||
    !Number.isFinite(candle.low) ||
    !Number.isFinite(candle.close) ||
    candle.open <= 0 ||
    candle.high <= 0 ||
    candle.low <= 0 ||
    candle.close <= 0 ||
    candle.high < candle.low ||
    candle.open > candle.high ||
    candle.open < candle.low ||
    candle.close > candle.high ||
    candle.close < candle.low
  ) {
    return {
      success: false,
      reason: "Invalid candle data"
    };
  }

  if (
    !Number.isFinite(position.openedAtMs) ||
    !Number.isFinite(candle.time)
  ) {
    return {
      success: false,
      reason: "Invalid position or candle timestamp"
    };
  }

  const candleIsAfterEntry =
    candle.time > position.openedAtMs;

  position.currentPrice = candle.close;

  if (!candleIsAfterEntry) {
    return {
      success: true,
      hasPosition: true,
      currentPrice: candle.close
    };
  }

  // 1. Check stop-loss first.
  let stopTriggered = false;

  if (
    position.side === "LONG" &&
    candle.low <= position.stopPrice
  ) {
    stopTriggered = true;
  }

  if (
    position.side === "SHORT" &&
    candle.high >= position.stopPrice
  ) {
    stopTriggered = true;
  }

  if (stopTriggered) {
    // Simulate a worse fill if the candle opened beyond the stop.
    const stopFillPrice = position.side === "LONG"
      ? Math.min(position.stopPrice, candle.open)
      : Math.max(position.stopPrice, candle.open);

    return closePaperPosition(
      account,
      stopFillPrice,
      "STOP_LOSS"
    );
  }

  // 2. Calculate daily equity loss including open-position fees.
  const adversePrice = position.side === "LONG"
    ? candle.low
    : candle.high;

  const unrealizedAtAdversePrice =
    getEstimatedNetPositionPnl(position, adversePrice);

  const estimatedDailyPnl =
    account.dailyRealizedPnl +
    unrealizedAtAdversePrice;

  const dailyLossLimit = getDailyLossLimit(account);

  if (
    Number.isFinite(dailyLossLimit) &&
    dailyLossLimit > 0 &&
    estimatedDailyPnl <= -dailyLossLimit
  ) {
    return closePaperPosition(
      account,
      adversePrice,
      "DAILY_LOSS_LIMIT"
    );
  }

  // 3. Return current position information.
  const unrealizedPnl =
    getGrossPnl(position, candle.close);

  const estimatedNetPnl =
    getEstimatedNetPositionPnl(position, candle.close);

  return {
    success: true,
    hasPosition: true,
    currentPrice: candle.close,
    unrealizedPnl,
    estimatedNetPnl,
    estimatedDailyPnl:
      account.dailyRealizedPnl + estimatedNetPnl,
    estimatedEquity:
      account.balance + unrealizedPnl
  };
}

export function getPaperAccountSummary(account) {
  const position = account.position;

  const unrealizedPnl = position
    ? getGrossPnl(position, position.currentPrice)
    : 0;

  const estimatedNetPnl = position
    ? getEstimatedNetPositionPnl(
        position,
        position.currentPrice
      )
    : 0;

  return {
    startingBalance: account.startingBalance,
    balance: account.balance,
    unrealizedPnl,
    estimatedNetPnl,
    equity: account.balance + unrealizedPnl,
    dailyRealizedPnl: account.dailyRealizedPnl,
    estimatedDailyPnl:
      account.dailyRealizedPnl + estimatedNetPnl,
    dailyLossLimit: getDailyLossLimit(account),
    openPosition: position,
    totalTrades: account.trades.length
  };
}
