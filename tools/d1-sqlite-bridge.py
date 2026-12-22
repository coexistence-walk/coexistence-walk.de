#!/usr/bin/env python3
"""Persistent JSON-RPC bridge over stdin/stdout providing a real SQLite3 backend for local D1 emulation."""
import sys, json, sqlite3
from pathlib import Path

db_path = sys.argv[1]
migrations_arg = sys.argv[2] if len(sys.argv) > 2 else None

conn = sqlite3.connect(db_path, isolation_level=None)
conn.row_factory = sqlite3.Row
conn.execute("PRAGMA foreign_keys = ON;")

if migrations_arg:
    mp = Path(migrations_arg)
    if mp.is_dir():
        for sql_file in sorted(mp.glob("*.sql")):
            conn.executescript(sql_file.read_text(encoding="utf-8"))
    elif mp.is_file():
        conn.executescript(mp.read_text(encoding="utf-8"))

for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    req = json.loads(line)
    req_id = req.get("id")
    op = req.get("op")
    sql = req.get("sql", "")
    params = req.get("params", [])
    try:
        cur = conn.execute(sql, params)
        if op == "first":
            row = cur.fetchone()
            res = dict(row) if row is not None else None
        elif op == "all":
            rows = [dict(r) for r in cur.fetchall()]
            res = {"results": rows, "success": True}
        elif op == "raw_dump":
            rows = [dict(r) for r in cur.fetchall()]
            res = rows
        else:
            # run
            rows = cur.fetchall() if cur.description else []
            res = {
                "success": True,
                "results": [dict(r) for r in rows],
                "meta": {"changes": conn.total_changes, "last_row_id": cur.lastrowid}
            }
        sys.stdout.write(json.dumps({"id": req_id, "ok": True, "result": res}) + "\n")
        sys.stdout.flush()
    except Exception as exc:
        sys.stdout.write(json.dumps({"id": req_id, "ok": False, "error": str(exc)}) + "\n")
        sys.stdout.flush()

