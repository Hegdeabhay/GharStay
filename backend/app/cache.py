"""Redis helpers. Search caching degrades silently if Redis is down."""
import json

import redis

from .config import REDIS_URL

client = redis.Redis.from_url(REDIS_URL, decode_responses=True, socket_timeout=2)


def get_json(key: str):
    try:
        raw = client.get(key)
        return json.loads(raw) if raw else None
    except redis.RedisError:
        return None


def set_json(key: str, value, ttl: int = 60):
    try:
        client.setex(key, ttl, json.dumps(value, default=str))
    except redis.RedisError:
        pass


def listings_version() -> str:
    try:
        return client.get("listings:version") or "0"
    except redis.RedisError:
        return "0"


def bump_listings():
    try:
        client.incr("listings:version")
    except redis.RedisError:
        pass
