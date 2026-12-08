"""Sliding-window rate limiter supporting Redis with automatic in-memory fallback."""

from collections import defaultdict, deque
import time
from fastapi import HTTPException, Request, status
from app.core.config import get_settings

settings = get_settings()


class RateLimiter:
    """Rate limiter backed by Redis when reachable, otherwise thread-local memory."""

    def __init__(self) -> None:
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._redis = None
        try:
            import redis  # type: ignore

            client = redis.Redis.from_url(settings.REDIS_URL, socket_connect_timeout=0.3)
            client.ping()
            self._redis = client
        except Exception:
            self._redis = None

    def check(self, key: str, max_requests: int, window_seconds: int = 60) -> None:
        """Raise HTTP 429 if request rate exceeds threshold."""
        if settings.APP_ENV == "test":
            return

        now = time.time()
        if self._redis is not None:
            try:
                pipe = self._redis.pipeline()
                redis_key = f"rl:{key}"
                pipe.zremrangebyscore(redis_key, 0, now - window_seconds)
                pipe.zadd(redis_key, {str(now): now})
                pipe.zcard(redis_key)
                pipe.expire(redis_key, window_seconds)
                _, _, count, _ = pipe.execute()
                if count > max_requests:
                    raise HTTPException(
                        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                        detail="Too many requests. Please slow down and try again shortly.",
                    )
                return
            except HTTPException:
                raise
            except Exception:
                pass

        bucket = self._buckets[key]
        cutoff = now - window_seconds
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if len(bucket) >= max_requests:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please slow down and try again shortly.",
            )
        bucket.append(now)


rate_limiter = RateLimiter()


def limit_login_attempts(request: Request) -> None:
    """Rate-limit authentication endpoints by client IP."""
    ip = request.client.host if request.client else "unknown"
    rate_limiter.check(f"login:{ip}", max_requests=settings.RATE_LIMIT_LOGIN_PER_MINUTE, window_seconds=60)
