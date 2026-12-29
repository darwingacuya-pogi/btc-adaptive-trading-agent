
CREATE TABLE IF NOT EXISTS paper_accounts (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    starting_balance REAL NOT NULL DEFAULT 40,
    balance REAL NOT NULL DEFAULT 40,
    daily_starting_balance REAL NOT NULL DEFAULT 40,
    daily_realized_pnl REAL NOT NULL DEFAULT 0,
    daily_date TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS positions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    side TEXT NOT NULL CHECK (side IN ('LONG', 'SHORT')),
    entry_price REAL NOT NULL,
    current_price REAL NOT NULL,
    stop_price REAL NOT NULL,
    quantity REAL NOT NULL,
    notional REAL NOT NULL,
    leverage REAL NOT NULL DEFAULT 1,
    estimated_risk REAL NOT NULL,
    entry_fee REAL NOT NULL,
    opened_at TEXT NOT NULL,
    opened_at_ms INTEGER NOT NULL,
    last_processed_candle_time INTEGER,
    status TEXT NOT NULL DEFAULT 'OPEN'
        CHECK (status IN ('OPEN', 'CLOSED'))
);

CREATE UNIQUE INDEX IF NOT EXISTS one_open_position
ON positions(status)
WHERE status = 'OPEN';

CREATE TABLE IF NOT EXISTS trades (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    side TEXT NOT NULL,
    entry_price REAL NOT NULL,
    exit_price REAL NOT NULL,
    quantity REAL NOT NULL,
    gross_pnl REAL NOT NULL,
    entry_fee REAL NOT NULL,
    exit_fee REAL NOT NULL,
    net_pnl REAL NOT NULL,
    reason TEXT,
    opened_at TEXT NOT NULL,
    closed_at TEXT NOT NULL
);

-- Prevent duplicate completed trades.
CREATE UNIQUE INDEX IF NOT EXISTS trades_identity_idx
ON trades(side, opened_at, closed_at);

CREATE TABLE IF NOT EXISTS ai_decisions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    action TEXT NOT NULL,
    confidence REAL NOT NULL,
    reason TEXT,
    market_condition TEXT,
    market_price REAL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cycle_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    success INTEGER NOT NULL,
    action TEXT,
    market_price REAL,
    error TEXT,
    completed_at TEXT NOT NULL
);

-- Single-row lock for trading-cycle execution.
CREATE TABLE IF NOT EXISTS cycle_lock (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    owner_token TEXT,
    locked_until INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
);

-- Initialize the lock row.
INSERT OR IGNORE INTO cycle_lock (
    id,
    owner_token,
    locked_until,
    updated_at
)
VALUES (
    1,
    NULL,
    0,
    CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS trades_closed_at_idx
ON trades(closed_at);

CREATE INDEX IF NOT EXISTS decisions_created_at_idx
ON ai_decisions(created_at);

CREATE INDEX IF NOT EXISTS cycle_runs_completed_at_idx
ON cycle_runs(completed_at);
