from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.permissions import require_flag
from app.core.role_hierarchy import (
    require_assignable_flags,
    require_manageable_role,
)
from app.schemas.core.role import (
    RoleCreate,
    RoleFlagRead,
    RoleHierarchyUpdate,
    RoleReadWithFlags,
    RoleUpdate,
)
from app.services.core.role_service import RoleService

router = APIRouter()


@router.get("/", response_model=list[RoleReadWithFlags])
def list_roles(
    db: Session = Depends(get_db),
    current_user=Depends(require_flag("roles_view")),
):
    return RoleService(db).get_visible(current_user)


@router.get("/assignable-flags", response_model=list[RoleFlagRead])
def list_assignable_role_flags(
    db: Session = Depends(get_db),
    current_user=Depends(require_flag("roles_create")),
):
    return RoleService(db).get_assignable_flags(current_user)


@router.put("/hierarchy", response_model=list[RoleReadWithFlags])
def update_role_hierarchy(
    data: RoleHierarchyUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(require_flag("roles_create")),
):
    return RoleService(db).update_hierarchy(current_user, data.items)


@router.post("/", response_model=RoleReadWithFlags, status_code=status.HTTP_201_CREATED)
def create_role(
    data: RoleCreate,
    db: Session = Depends(get_db),
    current_user=Depends(require_flag("roles_create")),
):
    service = RoleService(db)

    existing = service.get_by_name(data.name)
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Role with this name already exists",
        )

    parent_role = service.get_by_id(current_user.role_id)
    if parent_role is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Current user role is missing",
        )

    flag_ids = require_assignable_flags(
        db,
        current_user,
        data.flag_ids,
        parent_role=parent_role,
    )
    return service.create(data, parent_role=parent_role, flag_ids=flag_ids)


@router.put("/{role_id}", response_model=RoleReadWithFlags)
def update_role(
    role_id: int,
    data: RoleUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(require_flag("roles_create")),
):
    service = RoleService(db)

    role = require_manageable_role(db, current_user, service.get_by_id(role_id))

    existing = service.get_by_name(data.name)
    if existing and existing.id != role.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Role with this name already exists",
        )

    parent_role = service.get_by_id(role.parent_id) if role.parent_id is not None else None
    flag_ids = require_assignable_flags(
        db,
        current_user,
        data.flag_ids,
        parent_role=parent_role,
    )
    service.ensure_child_flags_remain_valid(role, flag_ids)
    return service.update(role.id, data, flag_ids=flag_ids)


@router.delete("/{role_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_role(
    role_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(require_flag("roles_create")),
):
    service = RoleService(db)
    role = require_manageable_role(db, current_user, service.get_by_id(role_id))

    deleted, error = service.delete(role.id)
    if deleted:
        return None

    if error == "Role not found":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=error)

    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=error)
