import asyncio
from fastapi import APIRouter, Depends, HTTPException, Request, status, Response, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user
from app.core.db import SessionLocal, get_db
from app.core.config import settings
from app.core.permissions import require_flag
from app.core.permissions_cache import get_user_permissions
from app.core.role_hierarchy import can_manage_user, get_visible_role_ids, require_manageable_user
from app.core.security import create_access_token, verify_password
from app.core.rate_limit import check_rate_limit, get_client_ip, rate_limit_by_ip, list_rate_limit_keys
from app.core.valkey_keys import valkey_key
from app.models.core.user import User
from app.schemas.core.auth import (
    ActiveSessionRead,
    LoginRequest,
    RefreshRequest,
    TokenPair,
    QrLoginStartRead,
    QrLoginStatusRead,
)
from app.schemas.core.user import CurrentUser
from app.services.core.auth_service import AuthService
from app.services.core.valkey_token_service import ValkeyTokenService
from app.services.core.user_service import UserService
from app.services.core.qr_login_service import QrLoginService
from app.core.audit import audit_event
from app.services.core.two_factor_service import TwoFactorService
from app.services.core.trusted_device_service import (
    TRUSTED_DEVICE_COOKIE,
    TrustedDeviceService,
)

router = APIRouter()


_QR_WS_MAX_PER_IP = 10
_qr_ws_connections: set[int] = set()
_qr_ws_connections_by_ip: dict[str, int] = {}


def _qr_ws_snapshot(code: str) -> dict | None:
    db = SessionLocal()
    try:
        qr_service = QrLoginService(db)
        qr_session = qr_service.get_session(code)
        if not qr_session:
            return None
        qr_service.expire_if_needed(qr_session)
        db.refresh(qr_session)
        return {
            "status": qr_session.status,
            "expires_at": qr_session.expires_at.isoformat() if qr_session.expires_at else None,
        }
    finally:
        db.close()


def _set_refresh_cookie(response: Response, refresh_token: str) -> None:
    response.headers["Cache-Control"] = "no-store"
    response.headers["Pragma"] = "no-cache"
    response.set_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        value=refresh_token,
        max_age=max(60, int(settings.REFRESH_TOKEN_EXPIRE_MINUTES) * 60),
        httponly=True,
        secure=settings.REFRESH_COOKIE_SECURE,
        samesite=settings.REFRESH_COOKIE_SAMESITE,
        domain=settings.COOKIE_DOMAIN or None,
        path=settings.REFRESH_COOKIE_PATH,
    )


def _clear_refresh_cookie(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"
    response.delete_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        domain=settings.COOKIE_DOMAIN or None,
        path=settings.REFRESH_COOKIE_PATH,
        secure=settings.REFRESH_COOKIE_SECURE,
        httponly=True,
        samesite=settings.REFRESH_COOKIE_SAMESITE,
    )


def _refresh_token_from_request(request: Request, data: RefreshRequest | None = None) -> tuple[str | None, bool]:
    cookie_token = request.cookies.get(settings.REFRESH_COOKIE_NAME)
    if cookie_token:
        return cookie_token, True
    body_token = data.refresh_token if data else None
    return body_token, False


@router.post("/qr/start", response_model=QrLoginStartRead)
def start_qr_login(
    request: Request,
    db: Session = Depends(get_db),
):
    return QrLoginService(db).create_challenge(request)


def _qr_pending_payload(qr_session):
    return {
        "status": qr_session.status,
        "expires_at": qr_session.expires_at.isoformat() if qr_session.expires_at else None,
    }


def _issue_qr_login_payload(qr_session, user: User, response: Response, *, ip_address: str | None, user_agent: str | None):
    token_service = ValkeyTokenService()
    session_id, refresh_token = token_service.issue_session(
        user=user,
        ip_address=ip_address,
        user_agent=user_agent,
        auth_method="qr_login",
        login_source="telegram_webapp",
        metadata={
            "qr_session_id": qr_session.id,
            "approved_by_telegram_user_id": qr_session.approved_by_telegram_user_id,
            "approval_metadata": qr_session.approval_metadata_json or {},
        },
    )

    access_token = create_access_token(
        subject=str(user.id),
        session_id=session_id,
        role=user.role.name if user.role else None,
        username=user.username,
    )

    audit_event(
        action="QR_LOGIN_SUCCESS",
        entity_type="user",
        entity_id=user.id,
        entity_name=user.username,
        metadata={
            "qr_session_id": qr_session.id,
            "auth_method": "qr_login",
            "login_source": "telegram_webapp",
            "approval_metadata": qr_session.approval_metadata_json or {},
        },
    )

    _set_refresh_cookie(response, refresh_token)
    return {
        "status": "approved",
        "expires_at": qr_session.expires_at.isoformat() if qr_session.expires_at else None,
        "access_token": access_token,
        "refresh_token": None,
        "token_type": "bearer",
        "user_id": user.id,
    }


@router.get("/qr/status/{code}", response_model=QrLoginStatusRead)
def get_qr_login_status(
    code: str,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    qr_service = QrLoginService(db)
    qr_session, user = qr_service.consume_if_approved(code)

    if not user:
        return _qr_pending_payload(qr_session)

    return _issue_qr_login_payload(
        qr_session,
        user,
        response,
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )


@router.websocket("/qr/ws/{code}")
async def qr_login_ws(websocket: WebSocket, code: str):
    connection_id = id(websocket)
    client_ip = (
        websocket.client.host
        if websocket.client and websocket.client.host
        else "unknown"
    )
    max_connections = max(1, min(int(settings.WS_MAX_CONNECTIONS), 200))

    if (
        len(_qr_ws_connections) >= max_connections
        or _qr_ws_connections_by_ip.get(client_ip, 0) >= _QR_WS_MAX_PER_IP
    ):
        try:
            await websocket.close(
                code=1013,
                reason="QR WebSocket capacity reached",
            )
        except Exception:
            pass
        return

    _qr_ws_connections.add(connection_id)
    _qr_ws_connections_by_ip[client_ip] = _qr_ws_connections_by_ip.get(client_ip, 0) + 1
    await websocket.accept()

    try:
        await websocket.send_json({"type": "connected", "status": "watching"})

        while True:
            try:
                snapshot = await asyncio.to_thread(_qr_ws_snapshot, code)
            except Exception:
                await websocket.close(
                    code=1013,
                    reason="QR status backend unavailable",
                )
                return

            if not snapshot:
                await websocket.send_json({"type": "status", "status": "missing"})
                await websocket.close(code=1008)
                return

            if snapshot["status"] == "approved":
                # WebSocket only notifies. The normal HTTP exchange atomically
                # consumes the grant and sets the HttpOnly refresh cookie.
                await websocket.send_json(
                    {
                        "type": "approved",
                        "status": "approved",
                        "expires_at": snapshot["expires_at"],
                    }
                )
                await websocket.close(code=1000)
                return

            await websocket.send_json({"type": "status", **snapshot})

            if snapshot["status"] in {"expired", "used", "cancelled"}:
                await websocket.close(code=1000)
                return

            try:
                message = await asyncio.wait_for(
                    websocket.receive_text(),
                    timeout=1.0,
                )
                if message == "ping":
                    await websocket.send_json({"type": "pong"})
            except asyncio.TimeoutError:
                continue

    except WebSocketDisconnect:
        return
    finally:
        _qr_ws_connections.discard(connection_id)
        remaining = max(0, _qr_ws_connections_by_ip.get(client_ip, 1) - 1)
        if remaining:
            _qr_ws_connections_by_ip[client_ip] = remaining
        else:
            _qr_ws_connections_by_ip.pop(client_ip, None)


@router.post("/login", response_model=TokenPair)
def login(
    data: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    _: None = Depends(
        rate_limit_by_ip(
            "auth_login",
            limit=settings.AUTH_LOGIN_RATE_LIMIT,
            window_seconds=settings.AUTH_LOGIN_RATE_WINDOW_SECONDS,
            include_user_agent=False,
        )
    ),
):
    normalized_username = str(data.username or "").strip().lower()
    client_ip = get_client_ip(request)
    check_rate_limit(
        valkey_key("rate", "auth", "ip_account", client_ip, normalized_username or "<empty>"),
        limit=settings.AUTH_LOGIN_ACCOUNT_RATE_LIMIT,
        window_seconds=settings.AUTH_LOGIN_RATE_WINDOW_SECONDS,
        ip=client_ip,
        reason="auth_login_ip_account",
    )

    user_service = UserService(db)
    user = user_service.get_by_username(data.username)

    if not user or not verify_password(data.password, user.password_hash):
        audit_event(
            action="AUTH_LOGIN_FAILED",
            entity_type="auth",
            entity_name=data.username,
            metadata={
                "username": data.username,
                "reason": "invalid_credentials",
            },
        )

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username, password, or verification code",
        )

    if not user.is_active:
        audit_event(
            action="AUTH_LOGIN_FAILED",
            entity_type="auth",
            entity_id=user.id,
            entity_name=user.username,
            metadata={
                "username": user.username,
                "reason": "inactive_user",
            },
        )

        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User is inactive",
        )
    trusted_device_service = TrustedDeviceService(db)
    trusted_device_token = request.cookies.get(TRUSTED_DEVICE_COOKIE)
    trusted_device_ok = trusted_device_service.verify_device(user, trusted_device_token)
    
    two_factor_service = TwoFactorService(db)

    if not trusted_device_ok and not two_factor_service.verify_login_code(user, data.otp_code):
        audit_event(
            action="OTP_LOGIN_REQUIRED_OR_FAILED",
            entity_type="user",
            entity_id=user.id,
            entity_name=user.username,
            metadata={
                "username": user.username,
                "has_code": bool(data.otp_code),
                "trusted_device_ok": trusted_device_ok,
            },
        )

        # Do not reveal whether the password was correct before the second
        # factor is satisfied.
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username, password, or verification code",
        )

    token_service = ValkeyTokenService()

    session_id, refresh_token = token_service.issue_session(
        user=user,
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
        auth_method="password",
        login_source="site",
    )

    access_token = create_access_token(
        subject=str(user.id),
        session_id=session_id,
        role=user.role.name if user.role else None,
        username=user.username,
    )
    
    audit_event(
        action="AUTH_LOGIN_SUCCESS",
        entity_type="user",
        entity_id=user.id,
        entity_name=user.username,
        new_data={
            "id": user.id,
            "username": user.username,
            "full_name": user.full_name,
            "role_id": user.role_id,
            "role": user.role.name if user.role else None,
        },
    )

    if data.remember_device and data.otp_code and not trusted_device_ok:
        trusted_token, trusted_device = trusted_device_service.create_device(
            user=user,
            ip_address=request.client.host if request.client else None,
            user_agent=request.headers.get("user-agent"),
        )

        response.set_cookie(
            key=TRUSTED_DEVICE_COOKIE,
            value=trusted_token,
            max_age=60 * 60 * 24 * settings.TRUSTED_DEVICE_DAYS,
            httponly=True,
            secure=settings.TRUSTED_DEVICE_COOKIE_SECURE,
            samesite=settings.TRUSTED_DEVICE_COOKIE_SAMESITE,
            domain=settings.COOKIE_DOMAIN or None,
            path="/",
        )

        audit_event(
            action="TRUSTED_DEVICE_CREATED",
            entity_type="trusted_device",
            entity_id=trusted_device.id,
            entity_name=user.username,
        )
        
    _set_refresh_cookie(response, refresh_token)
    return {
        "access_token": access_token,
        "refresh_token": None,
        "token_type": "bearer",
    }


@router.post("/refresh", response_model=TokenPair)
def refresh_token(
    data: RefreshRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    _: None = Depends(rate_limit_by_ip("auth_refresh", limit=20, window_seconds=60, include_user_agent=False)),
):
    presented_refresh_token, from_cookie = _refresh_token_from_request(request, data)
    if not presented_refresh_token:
        _clear_refresh_cookie(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token required",
        )

    token_service = ValkeyTokenService()
    session = token_service.get_session_by_refresh_token(presented_refresh_token)

    if not session:
        if from_cookie:
            _clear_refresh_cookie(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid refresh token",
        )

    user_service = UserService(db)
    user = user_service.get_by_id(int(session["user_id"]))

    if not user or not user.is_active:
        token_service.revoke_refresh_token(presented_refresh_token)
        if from_cookie:
            _clear_refresh_cookie(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid user",
        )

    rotated = token_service.rotate_refresh_token(
        refresh_token=presented_refresh_token,
        user=user,
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )

    if not rotated:
        if from_cookie:
            _clear_refresh_cookie(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid refresh token",
        )

    session_id, new_refresh_token = rotated
    access_token = create_access_token(
        subject=str(user.id),
        session_id=session_id,
        role=user.role.name if user.role else None,
        username=user.username,
    )
    audit_event(
        action="TOKEN_REFRESH",
        entity_type="session",
        entity_id=session_id,
        entity_name=user.username,
        metadata={
            "user_id": user.id,
            "username": user.username,
            "role_id": user.role_id,
            "role": user.role.name if user.role else None,
        },
    )

    if from_cookie:
        _set_refresh_cookie(response, new_refresh_token)
        response_refresh_token = None
    else:
        # Compatibility path for non-browser/API clients that explicitly send
        # a refresh token in the request body. Browser code never uses it.
        response_refresh_token = new_refresh_token

    return {
        "access_token": access_token,
        "refresh_token": response_refresh_token,
        "token_type": "bearer",
    }


@router.post("/logout")
def logout(
    data: RefreshRequest,
    request: Request,
    response: Response,
):
    presented_refresh_token, _from_cookie = _refresh_token_from_request(request, data)
    if presented_refresh_token:
        ValkeyTokenService().revoke_refresh_token(presented_refresh_token)
    _clear_refresh_cookie(response)
    return {"detail": "Logged out"}


@router.get("/sessions", response_model=list[ActiveSessionRead])
def list_active_sessions(
    current_user: User = Depends(require_flag("sessions_view")),
    db: Session = Depends(get_db),
    user: str | None = None,
    ip: str | None = None,
    role: str | None = None,
    browser: str | None = None,
    device: str | None = None,
):
    token_service = ValkeyTokenService()
    sessions = token_service.list_sessions()

    if user:
        value = user.lower()
        sessions = [
            item for item in sessions
            if value in str(item.get("username", "")).lower()
            or value in str(item.get("full_name", "")).lower()
            or value == str(item.get("user_id", ""))
        ]

    if ip:
        sessions = [
            item for item in sessions
            if ip in str(item.get("ip_address", ""))
        ]

    if role:
        value = role.lower()
        sessions = [
            item for item in sessions
            if value in str(item.get("role", "")).lower()
        ]

    if browser:
        value = browser.lower()
        sessions = [
            item for item in sessions
            if value in str(item.get("browser", "")).lower()
        ]

    if device:
        value = device.lower()
        sessions = [
            item for item in sessions
            if value in str(item.get("device", "")).lower()
        ]

    user_ids = {
        int(item.get("user_id"))
        for item in sessions
        if str(item.get("user_id", "")).isdigit()
    }
    users_by_id = {
        target.id: target
        for target in (
            db.query(User)
            .options(joinedload(User.role))
            .filter(User.id.in_(user_ids))
            .all()
            if user_ids
            else []
        )
    }
    visible_role_ids = get_visible_role_ids(db, current_user)
    can_manage_sessions = "sessions_manage" in get_user_permissions(db, current_user)

    result = []
    for item in sessions:
        target = users_by_id.get(int(item.get("user_id", 0)))
        if target is None or target.role_id not in visible_role_ids:
            continue

        enriched = dict(item)
        enriched.pop("token_hash", None)
        enriched["role_id"] = target.role_id
        enriched["role_parent_id"] = target.role.parent_id if target.role else None
        enriched["can_manage"] = bool(
            can_manage_sessions and can_manage_user(db, current_user, target)
        )
        result.append(enriched)

    return result


@router.delete("/sessions/{session_id}")
def revoke_session(
    session_id: str,
    current_user: User = Depends(require_flag("sessions_manage")),
    db: Session = Depends(get_db),
):
    token_service = ValkeyTokenService()
    session = token_service.get_session_by_id(session_id)

    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Session not found",
        )

    target = (
        db.query(User)
        .options(joinedload(User.role))
        .filter(User.id == int(session.get("user_id", 0)))
        .first()
    )
    require_manageable_user(db, current_user, target)

    token_service.revoke_by_session_id(session_id)

    audit_event(
        action="SESSION_REVOKED",
        entity_type="session",
        entity_id=session_id,
        metadata={
            "target_user_id": target.id,
            "target_role_id": target.role_id,
            "revoked_by_user_id": current_user.id,
            "revoked_by_username": current_user.username,
        },
    )

    return {"detail": "Session revoked"}


@router.delete("/sessions/user/{user_id}")
def revoke_all_user_sessions(
    user_id: int,
    current_user: User = Depends(require_flag("sessions_manage")),
    db: Session = Depends(get_db),
):
    target = (
        db.query(User)
        .options(joinedload(User.role))
        .filter(User.id == user_id)
        .first()
    )
    require_manageable_user(db, current_user, target)

    token_service = ValkeyTokenService()
    deleted_count = token_service.revoke_all_user_sessions(user_id)

    audit_event(
        action="SESSIONS_REVOKED_ALL",
        entity_type="session",
        entity_id=str(user_id),
        metadata={
            "target_user_id": user_id,
            "target_role_id": target.role_id,
            "deleted_count": deleted_count,
            "revoked_by_user_id": current_user.id,
            "revoked_by_username": current_user.username,
        },
    )

    return {
        "detail": "Sessions revoked",
        "deleted_count": deleted_count,
    }


@router.get("/me", response_model=CurrentUser)
def me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    auth_service = AuthService(db)
    return auth_service.build_current_user_payload(current_user)

