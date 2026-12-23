"""Run with the server venv. No network or live task data required."""
import json
import os
from pathlib import Path
import sqlite3
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
os.environ["RAY_ORIGIN"] = "https://workbench.example.org:8443"
import events
import push

class TestAlerts(unittest.TestCase):
    def test_minimal_private_events(self):
        db = sqlite3.connect(":memory:")
        db.executescript("""
            CREATE TABLE auth_sessions(session_id,method,expires_at,revoked_at,scopes);
            INSERT INTO auth_sessions VALUES ('private id','browser-session-cookie','2099-01-01',NULL,'orchestration:read');
            CREATE TABLE orchestration_v2_projection_threads(thread_id,deleted_at,archived_at,payload_json);
            INSERT INTO orchestration_v2_projection_threads VALUES (1,NULL,NULL,'{}'), (2,NULL,NULL,'{"lineage":{"parentThreadId":"root"}}');
            CREATE TABLE orchestration_v2_projection_runs(thread_id,run_id,status,completed_at);
            INSERT INTO orchestration_v2_projection_runs VALUES (1,'main','completed',datetime('now')), (2,'child','completed',datetime('now'));
            CREATE TABLE orchestration_v2_projection_runtime_requests(thread_id,runtime_request_id,kind,status,created_at);
            INSERT INTO orchestration_v2_projection_runtime_requests VALUES
                (1,'a','approval','pending',datetime('now')),
                (1,'b','user_input','pending',datetime('now')),
                (1,'c','approval','resolved',datetime('now'));
        """)
        feed = events.snapshot(db)
        self.assertEqual(sorted(kind for kind, _ in feed["events"].values()), ["approval","complete","input"])
        self.assertNotIn("private id", json.dumps(feed))
        db.execute("UPDATE auth_sessions SET revoked_at=datetime('now')")
        self.assertFalse(events.snapshot(db)["sessions"])
        with tempfile.TemporaryDirectory() as tmp, patch.object(push,"DATA",Path(tmp)), patch.object(push,"deliver",return_value=201) as call:
            with push.storage() as out:
                out.execute("CREATE TABLE devices (endpoint,owner,info,since)")
                out.execute("CREATE TABLE sent(event,owner,stamp)")
                out.execute("INSERT INTO devices VALUES ('endpoint',?,'fake',?)",(feed["sessions"][0],time.time()-40))
            done = push.process(feed,{},time.time())
            push.process(feed,done,time.time())
            self.assertEqual(call.call_count,3)
            push.process(events.snapshot(db),done,time.time())
            with push.storage() as out:
                self.assertFalse(list(out.execute("SELECT * FROM devices")))
        db.close()

    def test_push_transport(self):
        from requests import Response
        def setup():
            pair = push.Vapid()
            pair.generate_keys()
            return pair
        signer, client = setup(), setup()
        encoded = push.b64(client.public_key.public_bytes(push.serialization.Encoding.X962,
                                                        push.serialization.PublicFormat.UncompressedPoint))
        device = {"endpoint":"https://fcm.googleapis.com/fcm/send/aaaaaaaaaaaaaaaaaaaaaaaaaaa",
                  "keys":{"p256dh":encoded, "auth":push.b64(os.urandom(16))}}
        res = Response()
        res.status_code = 201
        with patch.object(push,"VAPID",signer,create=True), patch.object(push.requests.Session,"post",return_value=res) as call:
            status = push.deliver(json.dumps(device),"approval","a"*24)
            self.assertEqual(status,201)
            self.assertEqual(call.call_count,1)
            self.assertNotIn(b"approval", call.call_args.kwargs["data"])
            self.assertIn("authorization", {k.lower() for k in call.call_args.kwargs["headers"]})
        for url in ["http://127.0.0.1/", "https://fcm.googleapis.com.evil.org/fcm/send/"+"a"*32]:
            with self.assertRaises(ValueError):
                push.validate(dict(device,endpoint=url))

if __name__ == "__main__":
    unittest.main()
