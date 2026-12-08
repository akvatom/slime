from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.permissions import require_flag
from app.core.config import settings
from app.core.rate_limit import get_client_ip
from app.core.audit import audit_event
from app.models.core.user import User
from app.schemas.core.employee_webapp import (
    EmployeeWebAppCustomSectionCreate,
    EmployeeWebAppCustomSectionOut,
    EmployeeWebAppCustomSectionUpdate,
    EmployeeWebAppLayoutUpdate,
    EmployeeWebAppLanguagePreference,
    EmployeeWebAppRegistryOut,
    EmployeeWebAppRoleLayoutOut,
    EmployeeWebAppRuntimeBootstrapOut,
    EmployeeWebAppTelegramAuthRequest,
    EmployeeWebAppAuthOut,
    EmployeeWebAppQrApproveRequest,
)
from app.services.core.employee_webapp_service import EmployeeWebAppService
from app.services.core.qr_login_service import QrLoginService

router = APIRouter(prefix="/employee-webapp", tags=["employee-webapp"])


@router.get("/registry", response_model=EmployeeWebAppRegistryOut)
def get_employee_webapp_registry(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_flag("employee_webapp_view")),
):
    return EmployeeWebAppService.registry_payload(db)


@router.get("/custom-sections", response_model=list[EmployeeWebAppCustomSectionOut])
def list_custom_sections(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_flag("employee_webapp_view")),
):
    return EmployeeWebAppService.list_custom_sections(db)


@router.post("/custom-sections", response_model=EmployeeWebAppCustomSectionOut)
def create_custom_section(
    payload: EmployeeWebAppCustomSectionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_flag("employee_webapp_manage")),
):
    return EmployeeWebAppService.create_custom_section(db, payload, current_user)


@router.patch("/custom-sections/{section_id}", response_model=EmployeeWebAppCustomSectionOut)
def update_custom_section(
    section_id: int,
    payload: EmployeeWebAppCustomSectionUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_flag("employee_webapp_manage")),
):
    return EmployeeWebAppService.update_custom_section(db, section_id, payload)


@router.delete("/custom-sections/{section_id}")
def delete_custom_section(
    section_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_flag("employee_webapp_manage")),
):
    EmployeeWebAppService.delete_custom_section(db, section_id)
    return {"detail": "Custom section deleted"}


@router.get("/layouts", response_model=list[EmployeeWebAppRoleLayoutOut])
def list_role_layouts(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_flag("employee_webapp_view")),
):
    return EmployeeWebAppService.list_role_layouts(db)


@router.get("/layouts/{role_id}", response_model=EmployeeWebAppRoleLayoutOut)
def get_role_layout(
    role_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_flag("employee_webapp_view")),
):
    role = EmployeeWebAppService.require_role(db, role_id)
    layout = EmployeeWebAppService.get_role_layout(db, role.id)
    return EmployeeWebAppService.serialize_role_layout(db, role, layout)


@router.put("/layouts/{role_id}", response_model=EmployeeWebAppRoleLayoutOut)
def save_role_layout(
    role_id: int,
    payload: EmployeeWebAppLayoutUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_flag("employee_webapp_manage")),
):
    role = EmployeeWebAppService.require_role(db, role_id)
    layout = EmployeeWebAppService.save_role_layout(db, role.id, payload)
    return EmployeeWebAppService.serialize_role_layout(db, role, layout)


@router.get("/runtime/preview", response_model=EmployeeWebAppRuntimeBootstrapOut)
def get_runtime_preview(
    role_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_flag("employee_webapp_view")),
):
    return EmployeeWebAppService.runtime_bootstrap(db, role_id)


@router.get("/runtime/bootstrap", response_model=EmployeeWebAppRuntimeBootstrapOut)
def get_runtime_bootstrap(
    role_id: int | None = Query(default=None),
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    # In production a caller must not enumerate arbitrary role layouts through
    # the public bootstrap endpoint. Explicit role previews remain available on
    # /runtime/preview for authorized admins and here only in non-production.
    if str(settings.ENVIRONMENT or "").lower() == "production":
        role_id = None

    # If an Employee WebApp device token is present, use the linked user's role
    # by default. This makes the authorized WebApp match the role layout that was
    # configured in the admin constructor instead of falling back to the default
    # core-only layout.
    token = ""
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()

    if token and role_id is None:
        session = EmployeeWebAppService.get_active_session_by_token(db, token)
        if session and session.user_id:
            user = db.query(User).filter(User.id == session.user_id).first()
            if user and user.role_id:
                role_id = int(user.role_id)

    return EmployeeWebAppService.runtime_bootstrap(db, role_id)


def get_request_ip(request: Request) -> str | None:
    # Forwarded headers are normalized only at the trusted reverse-proxy boundary.
    return get_client_ip(request)


@router.post("/auth/telegram", response_model=EmployeeWebAppAuthOut)
def auth_employee_webapp_by_telegram(
    payload: EmployeeWebAppTelegramAuthRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    return EmployeeWebAppService.authenticate_telegram_webapp(
        db=db,
        init_data=payload.init_data,
        device_token=payload.device_token,
        metadata=payload.metadata,
        geo=payload.geo,
        ip_address=get_request_ip(request),
        user_agent=request.headers.get("user-agent"),
    )


@router.put("/runtime/preferences", response_model=EmployeeWebAppLanguagePreference)
def update_employee_webapp_preferences(
    payload: EmployeeWebAppLanguagePreference,
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    token = ""
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()

    session = EmployeeWebAppService.get_active_session_by_token(db, token)
    if not session or not session.user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Employee WebApp session is not valid",
        )

    user = db.query(User).filter(User.id == int(session.user_id), User.is_active.is_(True)).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Employee WebApp user is not active",
        )

    user.language = payload.language
    db.commit()
    db.refresh(user)

    audit_event(
        action="EMPLOYEE_WEBAPP_LANGUAGE_CHANGED",
        entity_type="user",
        entity_id=user.id,
        entity_name=user.username,
        metadata={"language": user.language, "employee_webapp_session_id": session.session_id},
    )
    return {"language": user.language}


@router.post("/qr/approve")
def approve_qr_login_from_employee_webapp(
    payload: EmployeeWebAppQrApproveRequest,
    request: Request,
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    token = ""
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()

    session = EmployeeWebAppService.get_active_session_by_token(db, token)

    if not session or not session.telegram_user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Employee WebApp session is not valid",
        )

    qr_session = QrLoginService(db).approve_by_telegram_user(
        code=payload.code.strip(),
        telegram_user_id=session.telegram_user_id,
        metadata=payload.metadata,
        geo=payload.geo,
        ip_address=get_request_ip(request),
        user_agent=request.headers.get("user-agent"),
        employee_webapp_session_id=session.session_id,
    )

    return {
        "ok": True,
        "status": qr_session.status,
        "code": qr_session.code,
    }
