
const STARTING_CAPITAL = 40;
const CYCLE_LOCK_DURATION_MS = 10 * 60 * 1000;

function getPhilippinesDate() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());

  const values = {};

  for (const part of parts) {
    if (part.type !== "literal") {
      values[part.type] = part.value;
    }
  }

  return `${values.year}-${values.month}-${values.day}`;
}

function mapPosition(row) {
  if (!row) return null;

  return {
    id: row.id,
    side: row.side,
    entryPrice: row.entry_price,
    currentPrice: row.current_price,
    stopPrice: row.stop_price,
    quantity: row.quantity,
    notional: row.notional,
    leverage: row.leverage,
    estimatedRisk: row.estimated_risk,
    entryFee: row.entry_fee,
    openedAt: row.opened_at,
    openedAtMs: row.opened_at_ms,
    lastProcessedCandleTime: row.last_processed_candle_time
  };
}

function mapTrade(row) {
  return {
    id: row.id,
    side: row.side,
    entryPrice: row.entry_price,
    exitPrice: row.exit_price,
    quantity: row.quantity,
    grossPnl: row.gross_pnl,
    entryFee: row.entry_fee,
    exitFee: row.exit_fee,
    netPnl: row.net_pnl,
    pnl: row.net_pnl,
    reason: row.reason,
    openedAt: row.opened_at,
    closedAt: row.closed_at
  };
}

function validateAccount(account) {
  if (!account || !Array.isArray(account.trades)) {
    throw new Error("Invalid paper account structure");
  }

  const numericFields = [
    "balance",
    "startingBalance",
    "dailyStartingBalance",
    "dailyRealizedPnl"
  ];

  for (const field of numericFields) {
    if (!Number.isFinite(account[field])) {
      throw new Error(`Invalid account field: ${field}`);
    }
  }

  if (account.balance < 0) {
    throw new Error("Account balance cannot be negative");
  }

  if (account.position) {
    const p = account.position;

    const positionFields = [
      "entryPrice",
      "currentPrice",
      "stopPrice",
      "quantity",
      "notional",
      "leverage",
      "estimatedRisk",
      "entryFee",
      "openedAtMs"
    ];

    for (const field of positionFields) {
      if (!Number.isFinite(p[field])) {
        throw new Error(`Invalid position field: ${field}`);
      }
    }

    if (
      !["LONG", "SHORT"].includes(p.side) ||
      p.quantity <= 0 ||
      p.entryPrice <= 0 ||
      p.currentPrice <= 0 ||
      p.stopPrice <= 0 ||
      p.leverage <= 0
    ) {
      throw new Error("Invalid open position");
    }
  }
}

export async function loadPaperAccount(db) {
  if (!db) {
    throw new Error("D1 database binding is missing");
  }

  const now = new Date().toISOString();
  const today = getPhilippinesDate();

  await db.prepare(`
    INSERT OR IGNORE INTO paper_accounts (
      id,
      starting_balance,
      balance,
      daily_starting_balance,
      daily_realized_pnl,
      daily_date,
      created_at,
      updated_at
    )
    VALUES (1, ?, ?, ?, 0, ?, ?, ?)
  `).bind(
    STARTING_CAPITAL,
    STARTING_CAPITAL,
    STARTING_CAPITAL,
    today,
    now,
    now
  ).run();

  let accountRow = await db.prepare(`
    SELECT *
    FROM paper_accounts
    WHERE id = 1
  `).first();

  if (!accountRow) {
    throw new Error("Paper account could not be loaded");
  }

  // Daily rollover is conditional to avoid overwriting
  // a newer daily reset from another request.
  if (accountRow.daily_date !== today) {
    await db.prepare(`
      UPDATE paper_accounts
      SET
        daily_starting_balance = balance,
        daily_realized_pnl = 0,
        daily_date = ?,
        updated_at = ?
      WHERE id = 1
        AND (daily_date IS NULL OR daily_date != ?)
    `).bind(today, now, today).run();

    accountRow = await db.prepare(`
      SELECT *
      FROM paper_accounts
      WHERE id = 1
    `).first();

    if (!accountRow) {
      throw new Error("Paper account could not be reloaded");
    }
  }

  const positionRow = await db.prepare(`
    SELECT *
    FROM positions
    WHERE status = 'OPEN'
    LIMIT 1
  `).first();

  const tradeResult = await db.prepare(`
    SELECT *
    FROM trades
    ORDER BY id ASC
  `).all();

  return {
    balance: accountRow.balance,
    startingBalance: accountRow.starting_balance,
    dailyStartingBalance: accountRow.daily_starting_balance,
    dailyRealizedPnl: accountRow.daily_realized_pnl,
    dailyDate: accountRow.daily_date,
    position: mapPosition(positionRow),
    trades: (tradeResult.results || []).map(mapTrade)
  };
}

export async function savePaperAccount(db, account) {
  if (!db || !account) {
    throw new Error("Invalid database or paper account");
  }

  validateAccount(account);

  const now = new Date().toISOString();
  const today = getPhilippinesDate();

  const statements = [];

  statements.push(
    db.prepare(`
      UPDATE paper_accounts
      SET
        balance = ?,
        daily_starting_balance = ?,
        daily_realized_pnl = ?,
        daily_date = ?,
        updated_at = ?
      WHERE id = 1
    `).bind(
      account.balance,
      account.dailyStartingBalance,
      account.dailyRealizedPnl,
      account.dailyDate || today,
      now
    )
  );

  if (account.position) {
    const p = account.position;

    // Update the existing position if one is open.
    statements.push(
      db.prepare(`
        UPDATE positions
        SET
          side = ?,
          entry_price = ?,
          current_price = ?,
          stop_price = ?,
          quantity = ?,
          notional = ?,
          leverage = ?,
          estimated_risk = ?,
          entry_fee = ?,
          opened_at = ?,
          opened_at_ms = ?,
          last_processed_candle_time = ?
        WHERE status = 'OPEN'
      `).bind(
        p.side,
        p.entryPrice,
        p.currentPrice,
        p.stopPrice,
        p.quantity,
        p.notional,
        p.leverage,
        p.estimatedRisk,
        p.entryFee,
        p.openedAt,
        p.openedAtMs,
        p.lastProcessedCandleTime ?? null
      )
    );

    // Insert a position only if no open position exists.
    statements.push(
      db.prepare(`
        INSERT INTO positions (
          side,
          entry_price,
          current_price,
          stop_price,
          quantity,
          notional,
          leverage,
          estimated_risk,
          entry_fee,
          opened_at,
          opened_at_ms,
          last_processed_candle_time,
          status
        )
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN'
        WHERE NOT EXISTS (
          SELECT 1 FROM positions WHERE status = 'OPEN'
        )
      `).bind(
        p.side,
        p.entryPrice,
        p.currentPrice,
        p.stopPrice,
        p.quantity,
        p.notional,
        p.leverage,
        p.estimatedRisk,
        p.entryFee,
        p.openedAt,
        p.openedAtMs,
        p.lastProcessedCandleTime ?? null
      )
    );
  } else {
    statements.push(
      db.prepare(`
        UPDATE positions
        SET status = 'CLOSED'
        WHERE status = 'OPEN'
      `)
    );
  }

  // Insert trades using the unique database index.
  // Existing trades are safely ignored.
  for (const trade of account.trades) {
    if (
      !trade ||
      !["LONG", "SHORT"].includes(trade.side) ||
      !Number.isFinite(trade.entryPrice) ||
      !Number.isFinite(trade.exitPrice) ||
      !Number.isFinite(trade.quantity) ||
      !Number.isFinite(trade.grossPnl) ||
      !Number.isFinite(trade.entryFee) ||
      !Number.isFinite(trade.exitFee) ||
      !Number.isFinite(trade.netPnl ?? trade.pnl) ||
      !trade.openedAt ||
      !trade.closedAt
    ) {
      throw new Error("Invalid completed trade data");
    }

    // Previously saved trades have database IDs.
    if (Number.isInteger(trade.id)) {
      continue;
    }

    statements.push(
      db.prepare(`
        INSERT OR IGNORE INTO trades (
          side,
          entry_price,
          exit_price,
          quantity,
          gross_pnl,
          entry_fee,
          exit_fee,
          net_pnl,
          reason,
          opened_at,
          closed_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(
        trade.side,
        trade.entryPrice,
        trade.exitPrice,
        trade.quantity,
        trade.grossPnl,
        trade.entryFee,
        trade.exitFee,
        trade.netPnl ?? trade.pnl,
        trade.reason,
        trade.openedAt,
        trade.closedAt
      )
    );
  }

  await db.batch(statements);

  return {
    success: true,
    savedAt: now
  };
}

// Acquire the single trading-cycle lock.
// The lock expires automatically after its lease duration.
export async function acquireCycleLock(
  db,
  ownerToken,
  durationMs = CYCLE_LOCK_DURATION_MS
) {
  if (
    !db ||
    typeof ownerToken !== "string" ||
    !ownerToken.trim() ||
    !Number.isFinite(durationMs) ||
    durationMs <= 0
  ) {
    throw new Error("Invalid cycle lock parameters");
  }

  const now = Date.now();
  const expiresAt = now + durationMs;
  const updatedAt = new Date(now).toISOString();

  const result = await db.prepare(`
    UPDATE cycle_lock
    SET
      owner_token = ?,
      locked_until = ?,
      updated_at = ?
    WHERE id = 1
      AND locked_until <= ?
  `).bind(
    ownerToken,
    expiresAt,
    updatedAt,
    now
  ).run();

  return {
    acquired: (result.meta?.changes || 0) > 0,
    ownerToken,
    lockedUntil: expiresAt
  };
}

// Extend a lock only when the caller still owns it.
export async function refreshCycleLock(
  db,
  ownerToken,
  durationMs = CYCLE_LOCK_DURATION_MS
) {
  if (
    !db ||
    typeof ownerToken !== "string" ||
    !ownerToken.trim() ||
    !Number.isFinite(durationMs) ||
    durationMs <= 0
  ) {
    throw new Error("Invalid cycle lock refresh parameters");
  }

  const now = Date.now();
  const expiresAt = now + durationMs;

  const result = await db.prepare(`
    UPDATE cycle_lock
    SET
      locked_until = ?,
      updated_at = ?
    WHERE id = 1
      AND owner_token = ?
      AND locked_until > ?
  `).bind(
    expiresAt,
    new Date(now).toISOString(),
    ownerToken,
    now
  ).run();

  return {
    refreshed: (result.meta?.changes || 0) > 0,
    lockedUntil: expiresAt
  };
}

// Release only the lock owned by this caller.
export async function releaseCycleLock(db, ownerToken) {
  if (
    !db ||
    typeof ownerToken !== "string" ||
    !ownerToken.trim()
  ) {
    throw new Error("Invalid cycle lock release parameters");
  }

  const result = await db.prepare(`
    UPDATE cycle_lock
    SET
      owner_token = NULL,
      locked_until = 0,
      updated_at = ?
    WHERE id = 1
      AND owner_token = ?
  `).bind(
    new Date().toISOString(),
    ownerToken
  ).run();

  return {
    released: (result.meta?.changes || 0) > 0
  };
}
