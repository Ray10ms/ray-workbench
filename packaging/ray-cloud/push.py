"""Authenticated Web Push for Chrome Android over the private Workbench origin."""
import base64
import contextlib
from datetime import datetime
import hashlib
import http.client
import http.server
import json
import os
from pathlib import Path
import re
import sqlite3
import threading
import time
from urllib.parse import urlsplit

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from py_vapid import Vapid
from pywebpush import webpush, WebPushException
import requests

ROOT = Path(__file__).resolve().parent
FEED = Path("/run/ray-events/status.json")
DATA = Path("/var/lib/ray-push")
FIREBASE = re.compile(r"https://fcm\.googleapis\.com/(?:fcm/send|wp)/[a-zA-Z0-9_:\-]{16,1024}")
ORIGIN = os.environ["RAY_ORIGIN"]
SUBJECT = "https://" + urlsplit(ORIGIN).hostname


def b64(raw):
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def validate(info):
    if not isinstance(info, dict) or not FIREBASE.fullmatch(info["endpoint"]):
        raise ValueError("Unknown push service")
    keys = {}
    for name, length in (("auth", 16), ("p256dh", 65)):
        value = info["keys"][name]
        if not re.fullmatch("[A-Za-z0-9_-]{20,88}", value):
            raise ValueError("Invalid key")
        raw = base64.urlsafe_b64decode(value + "===")
        if len(raw) != length or b64(raw) != value:
            raise ValueError("Invalid key length")
        if name == "p256dh":
            ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), raw)
        keys[name] = value
    return {"endpoint": info["endpoint"], "keys": keys}


@contextlib.contextmanager
def storage():
    with contextlib.closing(sqlite3.connect(DATA / "devices.db")) as db, db:
        yield db


def session(cookie):
    if not cookie or len(cookie) > 16384:
        return None
    with contextlib.closing(http.client.HTTPConnection("127.0.0.1", 46492, timeout=4)) as app:
        app.request("GET", "/api/auth/session", headers={"Cookie": cookie, "Accept": "application/json"})
        resp = app.getresponse()
        if resp.status != 200:
            return None
        state = json.loads(resp.read(262144))
    if (state.get("authenticated") is True and state.get("sessionId")
            and "orchestration:read" in state.get("scopes", [])):
        return hashlib.sha256(state["sessionId"].encode()).hexdigest()
    return None


class API(http.server.BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(8)

    def log_message(self, *args):
        pass

    def answer(self, status, obj=None):
        js = isinstance(obj, bytes)
        body = obj if js else json.dumps(obj or {}).encode()
        self.send_response(status)
        self.send_header("Content-Type", ("application/javascript" if js else "application/json") + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store, private")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        route = self.path.removeprefix("/ray-push")
        if route == "/sw.js":
            return self.answer(200, (ROOT / "sw.js").read_bytes())
        if route != "/key":
            return self.answer(404)
        if self.headers.get("Sec-Fetch-Site", "same-origin") != "same-origin":
            return self.answer(403)
        if not session(self.headers.get("Cookie")):
            return self.answer(401)
        self.answer(200, {"publicKey": PUBLIC})

    def do_POST(self):
        route = self.path.removeprefix("/ray-push")
        if route not in ("/subscribe", "/unsubscribe"):
            return self.answer(404)
        if (self.headers.get("Origin") != ORIGIN or self.headers.get_content_type() != "application/json"
                or self.headers.get("Sec-Fetch-Site", "same-origin") != "same-origin"):
            return self.answer(403)
        owner = session(self.headers.get("Cookie"))
        if not owner:
            return self.answer(401)
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length < 8192:
                return self.answer(413)
            body = json.loads(self.rfile.read(length))
            endpoint = body["endpoint"]
            if not FIREBASE.fullmatch(endpoint):
                return self.answer(400)
            with storage() as db:
                if route == "/subscribe":
                    info = validate(body)
                    db.execute("BEGIN IMMEDIATE")
                    db.execute("DELETE FROM devices WHERE owner=? OR endpoint=?", (owner, endpoint))
                    if db.execute("SELECT count(*) FROM devices").fetchone()[0] >= 12:
                        db.rollback()
                        return self.answer(429)
                    db.execute("INSERT INTO devices VALUES (?,?,?,?)", (endpoint, owner, json.dumps(info), time.time()))
                else:
                    db.execute("DELETE FROM devices WHERE endpoint=? AND owner=?", (endpoint, owner))
        except (KeyError, ValueError, TypeError):
            return self.answer(400)
        self.answer(200, {"ok": True})


def deliver(info, kind, event_id):
    # Never post the endpoint, chat titles, names, or text as notification content.
    payload = json.dumps({"kind": kind, "id": event_id})
    try:
        with requests.Session() as client:
            client.trust_env = False
            client.max_redirects = 0
            response = webpush(
                subscription_info=validate(json.loads(info)), data=payload,
                vapid_private_key=VAPID, vapid_claims={"sub": SUBJECT},
                requests_session=client, ttl=3600, timeout=8,
                headers={"Urgency": "high" if kind in ("approval", "input") else "normal"},
            )
            return response.status_code
    except WebPushException as exc:
        return getattr(exc.response, "status_code", 503)
    except (requests.RequestException, ValueError, TypeError, KeyError):
        return 503


def process(feed, done, now):
    with storage() as db:
        clients = db.execute("SELECT endpoint,owner,info,since FROM devices").fetchall()
    for endpoint, owner, info, since in clients:
        if owner not in feed["sessions"]:
            with storage() as db:
                db.execute("DELETE FROM devices WHERE owner=? AND since=?", (owner, since))
            continue
        for event, (kind, created) in feed["events"].items():
            if not re.fullmatch("[0-9a-f]{24}", event) or kind not in {"complete", "error", "input", "approval"}:
                continue
            if not created or datetime.fromisoformat(created).timestamp() < since:
                continue
            key = (event, owner)
            if done.get(key, 0) > now:
                continue
            code = deliver(info, kind, event)
            if code in (404, 410):
                with storage() as db:
                    db.execute("DELETE FROM devices WHERE endpoint=? AND since=?", (endpoint, since))
                break
            if 200 <= code < 300:
                done[key] = float("inf")
                with storage() as db:
                    db.execute("INSERT OR REPLACE INTO sent VALUES (?,?,?)", (event, owner, now))
            else:
                print("Push transport status", code, flush=True)
                done[key] = now + 120
    return {key: until for key, until in done.items() if key[0] in feed["events"]}


def watch():
    with storage() as db:
        done = {row: float("inf") for row in db.execute("SELECT event,owner FROM sent")}
    while True:
        try:
            if time.time() - FEED.stat().st_mtime < 25:
                feed = json.loads(FEED.read_text())
                expired = set(k[0] for k in done) - set(feed["events"])
                if expired:
                    with storage() as db:
                        db.executemany("DELETE FROM sent WHERE event=?", [(key,) for key in expired])
                done = process(feed, done, time.time())
        except Exception as exc:
            print("Status check postponed", type(exc).__name__, flush=True)
        time.sleep(6)


if __name__ == "__main__":
    key = DATA / "vapid.pem"
    if not key.exists():
        vapid = Vapid()
        vapid.generate_keys()
        vapid.save_key(str(key))
    VAPID = Vapid.from_file(str(key))
    PUBLIC = b64(VAPID.public_key.public_bytes(serialization.Encoding.X962,
                                             serialization.PublicFormat.UncompressedPoint))
    with storage() as db:
        db.execute("CREATE TABLE IF NOT EXISTS devices (endpoint TEXT PRIMARY KEY, owner TEXT UNIQUE, info TEXT, since REAL)")
        db.execute("CREATE TABLE IF NOT EXISTS sent (event TEXT, owner TEXT, stamp REAL, PRIMARY KEY(event,owner))")
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 46496), API)
    threading.Thread(target=watch, daemon=True).start()
    server.serve_forever()
