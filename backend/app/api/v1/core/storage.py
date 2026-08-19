from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.permissions import require_flag
from app.models.core.user import User
from app.core.audit import audit_event
from app.schemas.core.storage import StorageProfileCreate, StorageProfileUpdate
from app.services.core.storage_service import StorageService

router = APIRouter(prefix="/storage", tags=["storage"])


@router.get("/profiles")
def list_storage_profiles(db: Session = Depends(get_db), current_user: User = Depends(require_flag("storage_manage"))):
    service = StorageService(db)
    rows = service.list_profiles()
    return [service.serialize_profile(row) for row in rows]


@router.post("/profiles", status_code=201)
def create_storage_profile(payload: StorageProfileCreate, db: Session = Depends(get_db), current_user: User = Depends(require_flag("storage_manage"))):
    service = StorageService(db)
    try:
        row = service.create_profile(payload, actor_user_id=current_user.id)
        db.commit(); db.refresh(row)
    except IntegrityError as exc:
        db.rollback(); raise HTTPException(status_code=409, detail="Storage profile name already exists") from exc
    audit_event(action="core.storage.profile_created", entity_type="core.storage_profile", entity_id=row.id, entity_name=row.name)
    return service.serialize_profile(row)


@router.patch("/profiles/{profile_id}")
def update_storage_profile(profile_id: int, payload: StorageProfileUpdate, db: Session = Depends(get_db), current_user: User = Depends(require_flag("storage_manage"))):
    service = StorageService(db); row = service.get_profile(profile_id)
    if not row: raise HTTPException(status_code=404, detail="Storage profile not found")
    try:
        service.update_profile(row, payload); db.commit(); db.refresh(row)
    except IntegrityError as exc:
        db.rollback(); raise HTTPException(status_code=409, detail="Storage profile name already exists") from exc
    audit_event(action="core.storage.profile_updated", entity_type="core.storage_profile", entity_id=row.id, entity_name=row.name)
    return service.serialize_profile(row)


@router.delete("/profiles/{profile_id}")
def delete_storage_profile(profile_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_flag("storage_manage"))):
    service = StorageService(db); row = service.get_profile(profile_id)
    if not row: raise HTTPException(status_code=404, detail="Storage profile not found")
    name = row.name
    try:
        service.delete_profile(row); db.commit()
    except RuntimeError as exc:
        db.rollback(); raise HTTPException(status_code=409, detail=str(exc)) from exc
    audit_event(action="core.storage.profile_deleted", entity_type="core.storage_profile", entity_id=profile_id, entity_name=name)
    return {"ok": True}


@router.post("/profiles/{profile_id}/test")
def test_storage_profile(profile_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_flag("storage_manage"))):
    service = StorageService(db); row = service.get_profile(profile_id)
    if not row: raise HTTPException(status_code=404, detail="Storage profile not found")
    try: result = service.test_profile(row)
    except RuntimeError as exc: raise HTTPException(status_code=400, detail=str(exc)) from exc
    audit_event(action="core.storage.profile_tested", entity_type="core.storage_profile", entity_id=row.id, entity_name=row.name, metadata={"ok": True})
    return result
