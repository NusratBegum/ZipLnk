"""Per-client sliding-window rate limiter for write endpoints."""

import math
import time
from collections import defaultdict, deque

from fastapi import HTTPException, status


class SlidingWindowLimiter:
    """Allows `limit` hits per `window` seconds per key.

    shortcut: state lives in this process, so each worker counts separately and limits reset on
    restart. Move the counters to Redis (INCR + EXPIRE) once more than one instance serves traffic.
    """

    def __init__(self, limit: int, window: float = 60.0, max_keys: int = 10_000) -> None:
        self.limit = limit
        self.window = window
        self.max_keys = max_keys
        self.hits: defaultdict[str, deque[float]] = defaultdict(deque)

    def hit(self, key: str, now: float | None = None) -> float | None:
        """Record a hit. Returns None if allowed, else the seconds until the next hit is allowed."""
        now = time.monotonic() if now is None else now
        q = self.hits[key]
        while q and q[0] <= now - self.window:
            q.popleft()
        if len(q) >= self.limit:
            return self.window - (now - q[0])
        q.append(now)
        if len(self.hits) > self.max_keys:
            self._prune(now)
        return None

    def _prune(self, now: float) -> None:
        # Drop clients whose newest hit is outside the window, so memory stays bounded.
        for key in [k for k, q in self.hits.items() if not q or q[-1] <= now - self.window]:
            del self.hits[key]


def enforce(limiter: SlidingWindowLimiter, key: str) -> None:
    retry_after = limiter.hit(key)
    if retry_after is not None:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Too many requests, retry after the Retry-After header",
            headers={"Retry-After": str(math.ceil(retry_after))},
        )
