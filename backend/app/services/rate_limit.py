"""Database-backed, cross-instance rate limiting for authentication endpoints."""
from datetime import datetime, timedelta, timezone
import hashlib

from fastapi import HTTPException
from sqlalchemy import case
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from app.models.identity import RateLimitBucket


def enforce_auth_rate_limit(
    db: Session,
    *,
    scope: str,
    identifier: str,
    limit: int,
    window_seconds: int,
) -> None:
    """Atomically count a hashed identifier in a fixed time window.

    The counter lives in the application database, so it survives restarts and
    is shared by multiple API instances. Raw email addresses/tokens are never stored.
    """
    digest = hashlib.sha256(f"{scope}:{identifier.strip().lower()}".encode("utf-8")).hexdigest()
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(seconds=window_seconds)
    dialect = db.get_bind().dialect.name

    if dialect == "postgresql":
        insert = pg_insert
    elif dialect == "sqlite":
        insert = sqlite_insert
    else:
        raise HTTPException(status_code=503, detail="Authentication protection is temporarily unavailable.")

    reset_window = RateLimitBucket.window_started_at <= cutoff
    statement = insert(RateLimitBucket).values(
        bucket_key=digest,
        window_started_at=now,
        request_count=1,
    ).on_conflict_do_update(
        index_elements=[RateLimitBucket.bucket_key],
        set_={
            "window_started_at": case((reset_window, now), else_=RateLimitBucket.window_started_at),
            "request_count": case((reset_window, 1), else_=RateLimitBucket.request_count + 1),
        },
    ).returning(RateLimitBucket.request_count)

    try:
        count = db.execute(statement).scalar_one()
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(
            status_code=503,
            detail="Authentication protection is temporarily unavailable. Please try again later.",
        ) from exc

    if count > limit:
        raise HTTPException(
            status_code=429,
            detail="Too many authentication requests. Please wait before trying again.",
            headers={"Retry-After": str(window_seconds)},
        )
