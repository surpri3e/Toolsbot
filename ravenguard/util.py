"""Small infrastructure pieces: bounded TTL cache, single-thread scheduler, bounded worker pool."""
import heapq
import itertools
import logging
import queue
import threading
import time
from collections import OrderedDict

log = logging.getLogger("ravenguard.util")


class TTLCache:
    """Thread-safe cache with per-entry expiry and a hard size cap (oldest entries are evicted first)."""

    def __init__(self, maxsize=10000, ttl=60, clock=time.time):
        self.maxsize, self.ttl, self.clock = maxsize, ttl, clock
        self._d = OrderedDict()
        self._lock = threading.Lock()

    def get(self, key, default=None):
        with self._lock:
            item = self._d.get(key)
            if item is None:
                return default
            if item[0] < self.clock():
                del self._d[key]
                return default
            return item[1]

    def set(self, key, value, ttl=None):
        with self._lock:
            self._d.pop(key, None)
            self._d[key] = (self.clock() + (self.ttl if ttl is None else ttl), value)
            while len(self._d) > self.maxsize:
                self._d.popitem(last=False)

    def delete(self, key):
        with self._lock:
            self._d.pop(key, None)

    def get_or_create(self, key, factory, ttl=None):
        with self._lock:
            item = self._d.get(key)
            if item is not None and item[0] >= self.clock():
                return item[1]
            value = factory()
            self._d.pop(key, None)
            self._d[key] = (self.clock() + (self.ttl if ttl is None else ttl), value)
            while len(self._d) > self.maxsize:
                self._d.popitem(last=False)
            return value

    def purge(self):
        now = self.clock()
        with self._lock:
            dead = [k for k, (exp, _) in self._d.items() if exp < now]
            for k in dead:
                del self._d[k]
            return len(dead)

    def __len__(self):
        return len(self._d)


class Scheduler:
    """One thread runs every delayed job (message auto-delete, captcha timeouts, periodic ticks)."""

    def __init__(self, clock=time.time, runner=None):
        self.clock = clock
        self._heap = []
        self._count = itertools.count()
        self._cv = threading.Condition()
        self._stop = False
        self._runner = runner or (lambda fn, *a: fn(*a))
        self._thread = None

    def call_later(self, delay, fn, *args):
        with self._cv:
            heapq.heappush(self._heap, (self.clock() + delay, next(self._count), fn, args))
            self._cv.notify()

    def every(self, interval, fn):
        def tick():
            try:
                fn()
            except Exception:
                log.exception("periodic job failed")
            finally:
                self.call_later(interval, tick)
        self.call_later(interval, tick)

    def pending(self):
        with self._cv:
            return len(self._heap)

    def run_due(self):
        """Run jobs that are due now. Used by the thread and directly by tests."""
        while True:
            with self._cv:
                if not self._heap or self._heap[0][0] > self.clock():
                    return
                _, _, fn, args = heapq.heappop(self._heap)
            try:
                self._runner(fn, *args)
            except Exception:
                log.exception("scheduled job failed")

    def start(self):
        def loop():
            while True:
                with self._cv:
                    if self._stop:
                        return
                    wait = 1.0
                    if self._heap:
                        wait = max(0.0, min(1.0, self._heap[0][0] - self.clock()))
                    self._cv.wait(wait)
                self.run_due()
        self._thread = threading.Thread(target=loop, name="scheduler", daemon=True)
        self._thread.start()

    def stop(self):
        with self._cv:
            self._stop = True
            self._cv.notify()


class WorkerPool:
    """Fixed workers over a bounded queue. When the queue is full new jobs are dropped and counted."""

    def __init__(self, workers=16, maxsize=20000, name="worker"):
        self.q = queue.Queue(maxsize=maxsize)
        self.dropped = 0
        self.done = 0
        self._threads = [threading.Thread(target=self._run, name=f"{name}-{i}", daemon=True) for i in range(workers)]

    def start(self):
        for t in self._threads:
            t.start()

    def submit(self, fn, *args):
        try:
            self.q.put_nowait((fn, args))
            return True
        except queue.Full:
            self.dropped += 1
            return False

    def _run(self):
        while True:
            fn, args = self.q.get()
            try:
                fn(*args)
            except Exception:
                log.exception("job failed")
            finally:
                self.done += 1
                self.q.task_done()

    def join(self):
        self.q.join()
