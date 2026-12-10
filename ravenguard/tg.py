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

    def download(self, file_id, max_bytes=20_000_000, timeout=120):
        """getFile + download. The standard Bot API only serves files up to 20 MB."""
        info = self.call("getFile", file_id=file_id)
        path = info.get("file_path")
        if not path:
            raise TGError("getFile", "no file_path")
        conn = http.client.HTTPSConnection(self.HOST, timeout=timeout)
        try:
            conn.request("GET", "/file" + self._path[:-1] + "/" + path)
            r = conn.getresponse()
            if r.status != 200:
                raise TGError("download", f"HTTP {r.status}")
            data = r.read(max_bytes + 1)
        except (OSError, http.client.HTTPException) as exc:
            raise TGError("download", f"network error: {type(exc).__name__}")
        finally:
            conn.close()
        if len(data) > max_bytes:
            raise TGError("download", "file too big")
        return data

    def send_file(self, method, field, filename, data, content_type="application/octet-stream", timeout=300, **params):
        """multipart/form-data upload (sendAudio etc.); a dedicated connection so big uploads never block the keep-alive one."""
        import uuid
        b = uuid.uuid4().hex
        parts = []
        for k, v in params.items():
            if v is not None:
                parts.append(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
        safe = "".join(c if c.isalnum() or c in "._- " else "_" for c in filename)[:80] or "file"
        parts.append(f'--{b}\r\nContent-Disposition: form-data; name="{field}"; filename="{safe}"\r\nContent-Type: {content_type}\r\n\r\n'.encode())
        head, tail = b"".join(parts), f"\r\n--{b}--\r\n".encode()
        last = None
        for attempt in range(2):
            conn = http.client.HTTPSConnection(self.HOST, timeout=timeout)
            try:
                conn.putrequest("POST", self._path + method)
                conn.putheader("Content-Type", f"multipart/form-data; boundary={b}")
                conn.putheader("Content-Length", str(len(head) + len(data) + len(tail)))
                conn.endheaders()
                conn.send(head)
                conn.send(data)
                conn.send(tail)
                raw = conn.getresponse().read()
                body = json.loads(raw)
            except (OSError, http.client.HTTPException, ValueError) as exc:
                last = TGError(method, f"network error: {type(exc).__name__}")
                continue
            finally:
                conn.close()
            if body.get("ok"):
                return body["result"]
            raise TGError(method, body.get("description", "error"), body.get("error_code"))
        raise last or TGError(method, "failed")
