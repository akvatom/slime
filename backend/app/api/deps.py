from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import joinedload

from app.core.db import SessionLocal, get_db
from app.core.security import decode_token
from app.models.core.user import User
from app.services.core.valkey_token_service import ValkeyTokenService

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login")


def get_current_user(
    token: str = Depends(oauth2_scheme),
) -> User:
    payload = decode_token(token)

    if not payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not validate credentials",
        )

    if payload.get("type") != "access":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token type",
        )

    subject = payload.get("sub")
    session_id = payload.get("sid")

    if not subject or not session_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token payload",
        )

    token_service = ValkeyTokenService()
    session = token_service.get_session_by_id(session_id)

    if not session:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired or revoked",
        )

    try:
        user_id = int(subject)
    except (TypeError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token subject",
        )

    # Authentication must not pin the endpoint's SQLAlchemy Session for the
    # entire request. Use a dedicated short-lived Session, eagerly load Role,
    # then return a detached snapshot.
    auth_db = SessionLocal()
    try:
        user = (
            auth_db.query(User)
            .options(joinedload(User.role))
            .filter(User.id == user_id)
            .first()
        )

        if not user:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="User not found",
            )

        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="User is inactive",
            )

        auth_db.expunge_all()
    finally:
        # Return the PostgreSQL connection before any optional Valkey activity
        # update. Auth no longer pins a DB checkout while the endpoint runs.
        auth_db.close()

    # Reuse the session payload already read from Valkey. last_activity is
    # throttled by ValkeyTokenService, avoiding extra GETs on every request.
    token_service.touch_session(session_id, session=session)
    return user
