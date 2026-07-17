from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.permissions import require_flag
from app.core.role_hierarchy import (
    get_visible_role_ids,
    require_assignable_role,
    require_manageable_user,
)
from app.schemas.core.user import UserCreate, UserRead, UserUpdate
from app.services.core.role_service import RoleService
from app.services.core.user_service import UserService

router = APIRouter()


@router.get("/", response_model=list[UserRead])
def list_users(
    db: Session = Depends(get_db),
    current_user=Depends(require_flag("users_view")),
):
    visible_role_ids = get_visible_role_ids(db, current_user)
    return UserService(db).get_all(visible_role_ids)


@router.post("/", response_model=UserRead, status_code=status.HTTP_201_CREATED)
def create_user(
    data: UserCreate,
    db: Session = Depends(get_db),
    current_user=Depends(require_flag("users_create")),
):
    service = UserService(db)

    existing = service.get_by_username(data.username)
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User with this username already exists",
        )

    role = RoleService(db).get_by_id(data.role_id)
    require_assignable_role(db, current_user, role)

    return service.create(data)


@router.put("/{user_id}", response_model=UserRead)
def update_user(
    user_id: int,
    data: UserUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(require_flag("users_edit")),
):
    service = UserService(db)
    user = require_manageable_user(db, current_user, service.get_by_id(user_id))

    if data.username is not None:
        existing = service.get_by_username(data.username)
        if existing and existing.id != user.id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="User with this username already exists",
            )

    if data.role_id is not None:
        role = RoleService(db).get_by_id(data.role_id)
        require_assignable_role(db, current_user, role)

    return service.update(user.id, data)


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(
    user_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(require_flag("users_edit")),
):
    service = UserService(db)
    user = require_manageable_user(db, current_user, service.get_by_id(user_id))

    deleted = service.delete(user.id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )

    return None
