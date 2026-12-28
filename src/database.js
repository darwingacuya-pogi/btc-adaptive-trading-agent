
const STARTING_CAPITAL = 40;

function getPhilippinesDate() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
}

function mapPosition(row) {
  if (!row) return null;

  return {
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

  const accountRow = await db.prepare(`
    SELECT *
    FROM paper_accounts
    WHERE id = 1
  `).first();

  if (!accountRow) {
    throw new Error("Paper account could not be loaded");
  }

  if (accountRow.daily_date !== today) {
  await db.prepare(`
    UPDATE paper_accounts
    SET
      daily_starting_balance = balance,
      daily_realized_pnl = 0,
      daily_date = ?,
      updated_at = ?
    WHERE id = 1
  `).bind(today, now).run();

  accountRow.daily_starting_balance = accountRow.balance;
  accountRow.daily_realized_pnl = 0;
  accountRow.daily_date = today;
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

  const trades = (tradeResult.results || []).map(mapTrade);

  return {
    balance: accountRow.balance,
    startingBalance: accountRow.starting_balance,
    dailyStartingBalance: accountRow.daily_starting_balance,
    dailyRealizedPnl: accountRow.daily_realized_pnl,
    dailyDate: accountRow.daily_date,
    position: mapPosition(positionRow),
    trades
  };
}

export async function savePaperAccount(db, account) {
  if (!db || !account) {
    throw new Error("Invalid database or paper account");
  }

  const now = new Date().toISOString();

  const statements = [];

  // Save account balances.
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
      account.dailyDate || now.slice(0, 10),
      now
    )
  );

  if (account.position) {
    const p = account.position;

    // Update an existing open position.
    statements.push(
      db.prepare(`
        UPDATE positions
        SET
          current_price = ?,
          last_processed_candle_time = ?
        WHERE status = 'OPEN'
      `).bind(
        p.currentPrice,
        p.lastProcessedCandleTime ?? null
      )
    );

    // Insert only when no open position exists.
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
    // Mark any existing open position as closed.
    statements.push(
      db.prepare(`
        UPDATE positions
        SET status = 'CLOSED'
        WHERE status = 'OPEN'
      `)
    );
  }

  // Insert completed trades only if they are not already recorded.
  for (const trade of account.trades) {
    statements.push(
      db.prepare(`
        INSERT INTO trades (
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
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        WHERE NOT EXISTS (
          SELECT 1
          FROM trades
          WHERE side = ?
            AND opened_at = ?
            AND closed_at = ?
        )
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
        trade.closedAt,
        trade.side,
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
