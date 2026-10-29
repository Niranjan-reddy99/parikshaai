"""Small process-local response cache; no infrastructure dependency or stale fallback."""
from collections import OrderedDict
from copy import deepcopy
import json
import threading
import time


class ResponseCache:
    def __init__(self, ttl=60, max_entries=32, max_bytes=4 * 1024 * 1024, clock=time.monotonic, size_of=None):
        self.ttl, self.max_entries, self.max_bytes, self.clock = ttl, max_entries, max_bytes, clock
        self._entries = OrderedDict()
        self._bytes = 0
        self._epoch = 0
        self._lock = threading.Lock()
        # Coalesce cold loads; hits never wait for database work.
        self._load_lock = threading.Lock()
        self._size_of = size_of or (lambda value: len(json.dumps(value, ensure_ascii=False).encode('utf-8')))

    def clear(self):
        with self._lock:
            self._entries.clear()
            self._bytes = 0
            self._epoch += 1

    def _get(self, key):
        with self._lock:
            cached = self._entries.get(key)
            if cached is None:
                return None
            expires, value, size = cached
            if self.clock() >= expires:
                del self._entries[key]
                self._bytes -= size
                return None
            self._entries.move_to_end(key)
            return deepcopy(value)

    def get_or_load(self, key, loader):
        cached = self._get(key)
        if cached is not None:
            return cached
        with self._load_lock:
            cached = self._get(key)
            if cached is not None:
                return cached
            with self._lock:
                epoch = self._epoch
            value = loader()  # Exceptions are not cached; never serve old/local drafts.
            size = self._size_of(value)
            if size <= self.max_bytes:
                with self._lock:
                    if epoch == self._epoch:
                        while self._entries and (len(self._entries) >= self.max_entries or self._bytes + size > self.max_bytes):
                            _, (_, _, removed_size) = self._entries.popitem(last=False)
                            self._bytes -= removed_size
                        self._entries[key] = (self.clock() + self.ttl, deepcopy(value), size)
                        self._bytes += size
            return value
