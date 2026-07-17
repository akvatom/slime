from collections import defaultdict, deque
from collections.abc import Iterable

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.core.flag import Flag
from app.models.core.role import Role
from app.models.core.role_flag import RoleFlag
from app.models.core.user import User


def is_admin_role(role: Role | None) -> bool:
    return bool(role and role.name == "admin" and role.parent_id is None)


def _load_parent_map(db: Session) -> dict[int, int | None]:
    return {
        int(role_id): (int(parent_id) if parent_id is not None else None)
        for role_id, parent_id in db.query(Role.id, Role.parent_id).all()
    }


def _children_map(parent_map: dict[int, int | None]) -> dict[int | None, list[int]]:
    result: dict[int | None, list[int]] = defaultdict(list)
    for role_id, parent_id in parent_map.items():
        result[parent_id].append(role_id)
    for role_ids in result.values():
        role_ids.sort()
    return result


def get_descendant_role_ids(
    db: Session,
    root_role_id: int,
    *,
    include_self: bool = False,
) -> set[int]:
    parent_map = _load_parent_map(db)
    children = _children_map(parent_map)
    result: set[int] = {root_role_id} if include_self else set()
    queue: deque[int] = deque(children.get(root_role_id, []))

    while queue:
        role_id = queue.popleft()
        if role_id in result:
            continue
        result.add(role_id)
        queue.extend(children.get(role_id, []))

    return result


def get_visible_role_ids(db: Session, actor: User) -> set[int]:
    if actor.role is None:
        return set()

    if is_admin_role(actor.role):
        return {int(role_id) for (role_id,) in db.query(Role.id).all()}

    return get_descendant_role_ids(db, actor.role_id, include_self=True)


def can_view_role(db: Session, actor: User, target_role: Role | None) -> bool:
    if target_role is None or actor.role is None:
        return False
    if is_admin_role(actor.role):
        return True
    return target_role.id in get_visible_role_ids(db, actor)


def can_assign_role(db: Session, actor: User, target_role: Role | None) -> bool:
    if target_role is None or actor.role is None or target_role.id == actor.role_id:
        return False

    if is_admin_role(actor.role):
        return True

    return target_role.id in get_descendant_role_ids(db, actor.role_id)


def can_manage_role(db: Session, actor: User, target_role: Role | None) -> bool:
    return can_assign_role(db, actor, target_role)


def can_manage_user(db: Session, actor: User, target: User | None) -> bool:
    if target is None or actor.id == target.id:
        return False
    return can_manage_role(db, actor, target.role)


def get_role_flag_ids(db: Session, role_id: int | None) -> set[int]:
    if role_id is None:
        return set()
    return {
        int(flag_id)
        for (flag_id,) in (
            db.query(RoleFlag.flag_id)
            .filter(RoleFlag.role_id == role_id)
            .all()
        )
    }


def get_actor_assignable_flag_ids(db: Session, actor: User) -> set[int]:
    if actor.role is None:
        return set()
    if is_admin_role(actor.role):
        return {int(flag_id) for (flag_id,) in db.query(Flag.id).all()}
    return get_role_flag_ids(db, actor.role_id)


def require_assignable_flags(
    db: Session,
    actor: User,
    flag_ids: Iterable[int],
    *,
    parent_role: Role | None,
) -> list[int]:
    normalized = sorted({int(flag_id) for flag_id in flag_ids})
    if not normalized:
        return []

    existing_ids = {
        int(flag_id)
        for (flag_id,) in db.query(Flag.id).filter(Flag.id.in_(normalized)).all()
    }
    unknown = sorted(set(normalized) - existing_ids)
    if unknown:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unknown flag ids: {unknown}",
        )

    if not is_admin_role(actor.role):
        actor_allowed = get_actor_assignable_flag_ids(db, actor)
        forbidden = sorted(set(normalized) - actor_allowed)
        if forbidden:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You cannot assign flags that are not present on your own role",
            )

    if parent_role is not None and not is_admin_role(parent_role):
        parent_allowed = get_role_flag_ids(db, parent_role.id)
        forbidden = sorted(set(normalized) - parent_allowed)
        if forbidden:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="A child role cannot have flags that are absent from its parent role",
            )

    return normalized


def require_assignable_role(db: Session, actor: User, target_role: Role | None) -> Role:
    if target_role is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Role not found",
        )

    if not can_assign_role(db, actor, target_role):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can assign only roles below your own role",
        )

    return target_role


def require_manageable_role(db: Session, actor: User, target_role: Role | None) -> Role:
    if target_role is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Role not found",
        )

    if not can_manage_role(db, actor, target_role):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can manage only roles below your own role",
        )

    return target_role


def require_manageable_user(db: Session, actor: User, target: User | None) -> User:
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )

    if actor.id == target.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You cannot manage your own account from the users page",
        )

    if not can_manage_user(db, actor, target):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can manage only users whose roles are below your own role",
        )

    return target
