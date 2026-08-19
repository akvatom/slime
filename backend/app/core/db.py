from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.core.config import settings


class Base(DeclarativeBase):
    pass


engine = create_engine(
    settings.database_url,
    pool_pre_ping=True,
    pool_size=max(1, int(settings.DB_POOL_SIZE)),
    max_overflow=max(0, int(settings.DB_MAX_OVERFLOW)),
    pool_timeout=max(0.1, float(settings.DB_POOL_TIMEOUT_SECONDS)),
    pool_recycle=max(60, int(settings.DB_POOL_RECYCLE_SECONDS)),
    pool_use_lifo=True,
)

SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    autocommit=False,
    expire_on_commit=False,
)


def get_db_pool_stats() -> dict[str, int | float | str | None]:
    pool = engine.pool

    def _call(name: str):
        value = getattr(pool, name, None)
        if callable(value):
            try:
                return value()
            except Exception:
                return None
        return value

    return {
        "pool_class": type(pool).__name__,
        "pool_size": _call("size"),
        "checked_in": _call("checkedin"),
        "checked_out": _call("checkedout"),
        "overflow": _call("overflow"),
        "max_overflow": int(settings.DB_MAX_OVERFLOW),
        "pool_timeout_seconds": float(settings.DB_POOL_TIMEOUT_SECONDS),
        "pool_recycle_seconds": int(settings.DB_POOL_RECYCLE_SECONDS),
    }


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
