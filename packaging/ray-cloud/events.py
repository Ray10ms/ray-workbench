"""Read status changes only. No prompt, path, approval details or session cookie leaves this process."""
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import time

SOURCE = "file:/var/lib/ray-workbench/data/userdata/statev2.sqlite?mode=ro"
STATE = Path("/run/ray-events/status.json")


def opaque(value):
    return hashlib.sha256(value.encode()).hexdigest()


def snapshot(db):
    sessions = [opaque(row[0]) for row in db.execute("""
        SELECT session_id FROM auth_sessions
        WHERE revoked_at IS NULL AND method='browser-session-cookie'
          AND julianday(expires_at)>julianday('now') AND scopes LIKE '%orchestration:read%'
    """)]
    prefix = "orchestration_v2_projection_"
    changes = {}
    for event_id, kind, created in db.execute(f"""
        SELECT r.runtime_request_id,
               CASE WHEN r.kind='approval' THEN 'approval' ELSE 'input' END, r.created_at
        FROM {prefix}runtime_requests r JOIN {prefix}threads t ON t.thread_id=r.thread_id
        WHERE r.status='pending' AND t.deleted_at IS NULL AND t.archived_at IS NULL
        UNION ALL
        SELECT r.run_id,
               CASE WHEN r.status IN ('completed','succeeded') THEN 'complete' ELSE 'error' END,
               r.completed_at
        FROM {prefix}runs r JOIN {prefix}threads t ON t.thread_id=r.thread_id
        WHERE r.status IN ('completed','succeeded','error','failed')
          AND t.deleted_at IS NULL AND t.archived_at IS NULL
          AND json_extract(t.payload_json,'$.lineage.parentThreadId') IS NULL
          AND julianday(r.completed_at)>julianday('now','-1 hour')
        ORDER BY 3 DESC LIMIT 120
    """):
        changes[opaque(kind + event_id)[:24]] = (kind, created)
    return {"sessions": sessions, "events": changes}


if __name__ == "__main__":
    db = sqlite3.connect(SOURCE, uri=True, timeout=4)
    db.execute("PRAGMA query_only=ON")
    while True:
        with db:
            db.execute("BEGIN")
            data = snapshot(db)
        tmp = STATE.with_suffix(".new")
        tmp.write_text(json.dumps(data))
        os.replace(tmp, STATE)
        time.sleep(6)
