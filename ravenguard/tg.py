"""Minimal Telegram Bot API client: keep-alive connections, 429 back-off, no dependencies."""
import http.client
import json
import logging
import threading
import time

log = logging.getLogger("ravenguard.tg")


class TGError(Exception):
    def __init__(self, method, description, code=None, retry_after=None):
        super().__init__(f"{method}: {description}")
        self.method = method
        self.description = description or ""
        self.code = code
        self.retry_after = retry_after


class TG:
    HOST = "api.telegram.org"

    def __init__(self, token, timeout=25, max_retry_sleep=8):
        self._path = f"/bot{token}/"
        self.timeout = timeout
        self.max_retry_sleep = max_retry_sleep
        self._local = threading.local()

    def _conn(self):
        conn = getattr(self._local, "conn", None)
        if conn is None:
            conn = http.client.HTTPSConnection(self.HOST, timeout=self.timeout)
            self._local.conn = conn
        return conn

    def _drop(self):
        conn = getattr(self._local, "conn", None)
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass
        self._local.conn = None

    def call(self, method, **params):
        payload = json.dumps({k: v for k, v in params.items() if v is not None}).encode()
        headers = {"Content-Type": "application/json", "Connection": "keep-alive"}
        last = None
        for attempt in range(3):
            try:
                conn = self._conn()
                conn.request("POST", self._path + method, payload, headers)
                resp = conn.getresponse()
                raw = resp.read()
                try:
                    body = json.loads(raw)
                except ValueError:
                    body = {"ok": False, "description": f"HTTP {resp.status}"}
            except (OSError, http.client.HTTPException) as exc:
                self._drop()
                last = TGError(method, f"network error: {type(exc).__name__}")
                continue
            if body.get("ok"):
                return body["result"]
            info = body.get("parameters") or {}
            err = TGError(method, body.get("description", "error"), body.get("error_code"), info.get("retry_after"))
            if err.code == 429 and err.retry_after is not None and err.retry_after <= self.max_retry_sleep and attempt < 2:
                time.sleep(err.retry_after + 0.2)
                last = err
                continue
            raise err
        raise last or TGError(method, "failed")
