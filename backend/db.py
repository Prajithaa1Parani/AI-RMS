"""Database: schema, small query helpers, settings and audit log.

Two engines behind the same functions:
- SQLite (default, local development) - a file at config.DB_PATH.
- PostgreSQL when DATABASE_URL is set (deployment, e.g. Neon on Vercel), because a
  serverless host keeps no files between requests.
All SQL in the project is written with "?" placeholders; for PostgreSQL they are
translated to "%s" here, so the rest of the code does not care which engine runs.
"""
import json
import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime, timezone

from werkzeug.security import generate_password_hash

import config

IS_PG = bool(config.DATABASE_URL)
if IS_PG:
    import psycopg
    from psycopg.rows import dict_row
    IntegrityError = psycopg.IntegrityError
else:
    IntegrityError = sqlite3.IntegrityError

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('student','staff','admin')),
    department TEXT
);
CREATE TABLE IF NOT EXISTS tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL REFERENCES users(id),
    original_text TEXT NOT NULL,
    text_hash TEXT NOT NULL,
    clarifications TEXT NOT NULL DEFAULT '[]',
    pending_questions TEXT NOT NULL DEFAULT '[]',
    summary TEXT,
    category TEXT,
    priority TEXT,
    department TEXT,
    fields TEXT NOT NULL DEFAULT '{}',
    suggested_response TEXT,
    unavailable_info TEXT NOT NULL DEFAULT '[]',
    ai_recommended_action TEXT,
    verification TEXT,
    rule_notes TEXT NOT NULL DEFAULT '[]',
    injection_flag INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    staff_response TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ticket_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_id INTEGER NOT NULL REFERENCES tickets(id),
    actor TEXT NOT NULL,
    from_status TEXT,
    to_status TEXT NOT NULL,
    note TEXT,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS workflow_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    idempotency_key TEXT UNIQUE,
    user_id INTEGER NOT NULL,
    ticket_id INTEGER,
    status TEXT NOT NULL,
    result TEXT,
    created_at TEXT NOT NULL,
    finished_at TEXT
);
CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id INTEGER,
    ticket_id INTEGER,
    user_id INTEGER,
    stage TEXT NOT NULL,
    status TEXT NOT NULL,
    detail TEXT,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS llm_calls (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id INTEGER,
    user_id INTEGER,
    task TEXT NOT NULL,
    model_key TEXT,
    provider TEXT,
    model TEXT,
    attempt INTEGER,
    outcome TEXT NOT NULL,
    error TEXT,
    selection_reason TEXT,
    input_tokens INTEGER NOT NULL DEFAULT 0,
    output_tokens INTEGER NOT NULL DEFAULT 0,
    cost_usd REAL NOT NULL DEFAULT 0,
    latency_ms INTEGER NOT NULL DEFAULT 0,
    cached INTEGER NOT NULL DEFAULT 0,
    prompt_version TEXT,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS llm_cache (
    cache_key TEXT PRIMARY KEY,
    response TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"""
# Tables whose INSERT must return the new id (PostgreSQL has no lastrowid).
ID_TABLES = ("users", "tickets", "ticket_events", "workflow_runs", "audit_logs", "llm_calls")

SEED_USERS = [
    ("student1", "student123", "Aarav Sharma", "student", None),
    ("student2", "student123", "Meera Nair", "student", None),
    ("hostel_staff", "staff123", "Hostel Office Staff", "staff", "hostel_office"),
    ("accounts_staff", "staff123", "Accounts Staff", "staff", "accounts"),
    ("exam_staff", "staff123", "Examination Cell Staff", "staff", "examination_cell"),
    ("it_staff", "staff123", "IT Helpdesk Staff", "staff", "it_helpdesk"),
    ("admin", "admin123", "RMS Administrator", "admin", None),
]


def now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")


def today():
    """Start of the current UTC day, in the same text format as created_at."""
    return datetime.now(timezone.utc).strftime("%Y-%m-%d 00:00:00")


# ---------------------------------------------------------------- engine wrapper
def _pg_sql(sql):
    sql = sql.replace("%", "%%").replace("?", "%s")
    head = sql.lstrip().upper()
    if head.startswith("INSERT INTO") and "RETURNING" not in head:
        table = sql.split()[2].lower()
        if table in ID_TABLES:
            sql += " RETURNING id"
    return sql


class _Cursor:
    def __init__(self, rows, lastrowid):
        self._rows, self.lastrowid = rows, lastrowid

    def fetchall(self):
        return self._rows


class _PgConn:
    """Gives a psycopg connection the small sqlite3-style API the project uses."""

    def __init__(self, raw):
        self.raw = raw

    def execute(self, sql, args=()):
        cur = self.raw.execute(_pg_sql(sql), tuple(args) if args else None)
        rows = cur.fetchall() if cur.description else []
        lastrowid = rows[0]["id"] if rows and "RETURNING id" in _pg_sql(sql) else None
        return _Cursor(rows, lastrowid)

    def commit(self):
        self.raw.commit()

    def rollback(self):
        self.raw.rollback()

    def close(self):
        pass        # the connection is kept open and reused by this thread


_local = threading.local()


def connect():
    if IS_PG:
        raw = getattr(_local, "pg", None)
        if raw is None or raw.closed or raw.broken:
            raw = psycopg.connect(config.DATABASE_URL, row_factory=dict_row, connect_timeout=15)
            _local.pg = raw
        return _PgConn(raw)
    conn = sqlite3.connect(config.DB_PATH, timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


@contextmanager
def transaction():
    """All statements inside succeed together or are rolled back together."""
    conn = connect()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def query(sql, args=()):
    with transaction() as conn:
        return [dict(r) for r in conn.execute(sql, args).fetchall()]


def query_one(sql, args=()):
    rows = query(sql, args)
    return rows[0] if rows else None


def execute(sql, args=()):
    with transaction() as conn:
        return conn.execute(sql, args).lastrowid


def init_db():
    with transaction() as conn:
        if IS_PG:
            schema = SCHEMA.replace("INTEGER PRIMARY KEY AUTOINCREMENT", "SERIAL PRIMARY KEY")
            schema = schema.replace("cost_usd REAL", "cost_usd DOUBLE PRECISION")
            for statement in schema.split(";"):
                if statement.strip():
                    conn.execute(statement)
        else:
            conn.execute("PRAGMA journal_mode = WAL")
            conn.executescript(SCHEMA)
        existing = {r["username"] for r in conn.execute("SELECT username FROM users").fetchall()}
        for username, password, name, role, dept in SEED_USERS:
            if username not in existing:
                conn.execute("INSERT INTO users (username, password_hash, full_name, role, department)"
                             " VALUES (?,?,?,?,?)",
                             (username, generate_password_hash(password), name, role, dept))
        for key, value in config.DEFAULT_SETTINGS.items():
            conn.execute("INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT (key) DO NOTHING",
                         (key, json.dumps(value)))


# ---------------------------------------------------------------- settings
def get_settings():
    out = dict(config.DEFAULT_SETTINGS)
    for row in query("SELECT key, value FROM settings"):
        out[row["key"]] = json.loads(row["value"])
    return out


def set_setting(key, value):
    execute("INSERT INTO settings (key, value) VALUES (?,?)"
            " ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (key, json.dumps(value)))


# ---------------------------------------------------------------- audit
def audit(stage, status, detail=None, run_id=None, ticket_id=None, user_id=None):
    """Write one audit record. `detail` is any JSON-serialisable object."""
    execute(
        "INSERT INTO audit_logs (run_id, ticket_id, user_id, stage, status, detail, created_at)"
        " VALUES (?,?,?,?,?,?,?)",
        (run_id, ticket_id, user_id, stage, status,
         json.dumps(detail, default=str) if detail is not None else None, now()),
    )


# ---------------------------------------------------------------- spend
def spend_today(user_id):
    row = query_one("SELECT COALESCE(SUM(cost_usd),0) AS s FROM llm_calls"
                    " WHERE user_id = ? AND created_at >= ?", (user_id, today()))
    return float(row["s"])


def spend_total():
    return float(query_one("SELECT COALESCE(SUM(cost_usd),0) AS s FROM llm_calls")["s"])
