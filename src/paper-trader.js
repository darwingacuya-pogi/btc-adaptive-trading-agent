
import { calculatePositionRisk } from "./risk-manager.js";

const STARTING_CAPITAL = 40;
const TRADING_FEE_RATE = 0.0005; // 0.05% per side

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
  if (account.position) {
    return { success: false, reason: "A position is already open" };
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
    return { success: false, reason: risk.reason };
  }

  const entryFee = risk.notional * TRADING_FEE_RATE;

  if (entryFee >= account.balance) {
    return { success: false, reason: "Insufficient simulated balance for fees" };
  }

  account.balance -= entryFee;

  account.position = {
    side,
    entryPrice,
    currentPrice: entryPrice,
    stopPrice,
    quantity: risk.quantity,
    notional: risk.notional,
    leverage: risk.leverage,
    estimatedRisk: risk.estimatedRisk,
    entryFee,
    openedAt: new Date().toISOString(),
    openedAtMs: Date.now()
  };

  return { success: true, position: account.position, balance: account.balance };
}

export function closePaperPosition(account, exitPrice, reason = "MANUAL") {
  const position = account.position;

  if (!position) {
    return { success: false, reason: "No open position" };
  }

  if (!Number.isFinite(exitPrice) || exitPrice <= 0) {
    return { success: false, reason: "Invalid exit price" };
  }

  const direction = position.side === "LONG" ? 1 : -1;
  const grossPnl =
    (exitPrice - position.entryPrice) * position.quantity * direction;

  const exitFee = exitPrice * position.quantity * TRADING_FEE_RATE;
  const netPnl = grossPnl - position.entryFee - exitFee;

  // Entry fee was already deducted when the position opened.
  account.balance += grossPnl - exitFee;
  account.dailyRealizedPnl += netPnl;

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

  account.trades.push(trade);
  account.position = null;

  return { success: true, trade, balance: account.balance };
}

export function updatePaperPosition(account, candle) {
  const position = account.position;

  if (!position) {
    return { success: true, hasPosition: false };
  }

  if (
    !Number.isFinite(candle.high) ||
    !Number.isFinite(candle.low) ||
    !Number.isFinite(candle.close)
  ) {
    return { success: false, reason: "Invalid candle data" };
  }

  // Ignore candles that started before the position was opened.
  const candleIsAfterEntry =
    Number.isFinite(candle.time) &&
    candle.time > position.openedAtMs;

  position.currentPrice = candle.close;

  let stopTriggered = false;

  if (
    candleIsAfterEntry &&
    position.side === "LONG" &&
    candle.low <= position.stopPrice
  ) {
    stopTriggered = true;
  }

  if (
    candleIsAfterEntry &&
    position.side === "SHORT" &&
    candle.high >= position.stopPrice
  ) {
    stopTriggered = true;
  }

  if (stopTriggered) {
    return closePaperPosition(account, position.stopPrice, "STOP_LOSS");
  }

  const direction = position.side === "LONG" ? 1 : -1;

  const unrealizedPnl =
    (candle.close - position.entryPrice) *
    position.quantity *
    direction;

  return {
    success: true,
    hasPosition: true,
    currentPrice: candle.close,
    unrealizedPnl,
    estimatedEquity: account.balance + unrealizedPnl
  };
}

export function getPaperAccountSummary(account) {
  const position = account.position;

  const unrealizedPnl = position
    ? (position.currentPrice - position.entryPrice) *
      position.quantity *
      (position.side === "LONG" ? 1 : -1)
    : 0;

  return {
    startingBalance: account.startingBalance,
    balance: account.balance,
    unrealizedPnl,
    equity: account.balance + unrealizedPnl,
    dailyRealizedPnl: account.dailyRealizedPnl,
    openPosition: position,
    totalTrades: account.trades.length
  };
}
