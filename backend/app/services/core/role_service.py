from collections import defaultdict, deque

from fastapi import HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.core.audit import audit_event
from app.core.permissions_cache import clear_permissions_cache
from app.core.role_hierarchy import (
    can_manage_role,
    get_actor_assignable_flag_ids,
    get_role_flag_ids,
    get_visible_role_ids,
    is_admin_role,
)
from app.models.core.flag import Flag
from app.models.core.role import Role
from app.models.core.role_flag import RoleFlag
from app.models.core.user import User
from app.modules.flag_registry import overlay_flag_metadata
from app.schemas.core.role import RoleCreate, RoleHierarchyItem, RoleUpdate


class RoleService:
    def __init__(self, db: Session):
        self.db = db

    def _role_query(self):
        return self.db.query(Role).options(
            joinedload(Role.parent),
            joinedload(Role.role_flags).joinedload(RoleFlag.flag),
        )

    def get_visible(self, actor: User) -> list[dict]:
        visible_ids = get_visible_role_ids(self.db, actor)
        if not visible_ids:
            return []

        roles = (
            self._role_query()
            .filter(Role.id.in_(visible_ids))
            .order_by(Role.id.asc())
            .all()
        )
        depths = self._calculate_depths(roles, actor.role_id)
        roles.sort(key=lambda role: (depths.get(role.id, 10_000), role.name.lower(), role.id))

        manageable_ids = visible_ids - {actor.role_id}
        return [
            self._serialize_role(
                role,
                depth=depths.get(role.id, 0),
                can_manage=role.id in manageable_ids,
                is_actor_role=role.id == actor.role_id,
            )
            for role in roles
        ]

    def get_by_id(self, role_id: int) -> Role | None:
        return self._role_query().filter(Role.id == role_id).first()

    def get_by_name(self, name: str) -> Role | None:
        return self.db.query(Role).filter(Role.name == name).first()

    def get_assignable_flags(self, actor: User) -> list[dict]:
        allowed_ids = get_actor_assignable_flag_ids(self.db, actor)
        if not allowed_ids:
            return []

        flags = self.db.query(Flag).filter(Flag.id.in_(allowed_ids)).all()
        result = [overlay_flag_metadata(flag) for flag in flags]
        return sorted(
            result,
            key=lambda item: (
                item.get("module") or item.get("source") or "other",
                item.get("code") or "",
            ),
        )

    def create(self, data: RoleCreate, *, parent_role: Role, flag_ids: list[int]) -> dict:
        role = Role(
            name=data.name,
            description=data.description,
            parent_id=parent_role.id,
        )
        self.db.add(role)
        self.db.flush()

        self._replace_flags(role.id, flag_ids)

        self.db.commit()
        clear_permissions_cache()
        created_role = self.get_by_id(role.id)
        audit_event(
            action="ROLE_CREATED",
            entity_type="role",
            entity_id=role.id,
            entity_name=role.name,
            new_data={
                "id": role.id,
                "name": role.name,
                "description": role.description,
                "parent_id": role.parent_id,
                "flag_ids": flag_ids,
            },
        )
        return self._serialize_role(created_role, depth=0)

    def ensure_child_flags_remain_valid(self, role: Role, flag_ids: list[int]) -> None:
        allowed = set(flag_ids)
        children = (
            self._role_query()
            .filter(Role.parent_id == role.id)
            .order_by(Role.id.asc())
            .all()
        )
        invalid_children = [
            child.name
            for child in children
            if not get_role_flag_ids(self.db, child.id).issubset(allowed)
        ]
        if invalid_children:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "Cannot remove flags still used by child roles: "
                    + ", ".join(invalid_children)
                ),
            )

    def update(self, role_id: int, data: RoleUpdate, *, flag_ids: list[int]) -> dict | None:
        role = self.get_by_id(role_id)
        if not role:
            return None

        old_data = {
            "id": role.id,
            "name": role.name,
            "description": role.description,
            "parent_id": role.parent_id,
            "flag_ids": [row.flag_id for row in role.role_flags],
        }

        role.name = data.name
        role.description = data.description

        self.db.query(RoleFlag).filter(RoleFlag.role_id == role_id).delete()
        self._replace_flags(role.id, flag_ids)

        self.db.commit()
        clear_permissions_cache()

        updated_role = self.get_by_id(role.id)

        audit_event(
            action="ROLE_UPDATED",
            entity_type="role",
            entity_id=role.id,
            entity_name=role.name,
            old_data=old_data,
            new_data={
                "id": role.id,
                "name": role.name,
                "description": role.description,
                "parent_id": role.parent_id,
                "flag_ids": flag_ids,
            },
        )
        return self._serialize_role(updated_role, depth=0)

    def update_hierarchy(self, actor: User, items: list[RoleHierarchyItem]) -> list[dict]:
        if not items:
            return self.get_visible(actor)

        all_roles = self._role_query().order_by(Role.id.asc()).all()
        roles_by_id = {role.id: role for role in all_roles}
        parent_map = {role.id: role.parent_id for role in all_roles}
        visible_ids = get_visible_role_ids(self.db, actor)
        actor_is_admin = is_admin_role(actor.role)
        changes: list[tuple[Role, int | None, Role]] = []
        seen_role_ids: set[int] = set()

        for item in items:
            if item.role_id in seen_role_ids:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Role {item.role_id} appears more than once in hierarchy update",
                )
            seen_role_ids.add(item.role_id)

            role = roles_by_id.get(item.role_id)
            parent = roles_by_id.get(item.parent_id)
            if role is None or parent is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Role or parent role not found",
                )

            if not can_manage_role(self.db, actor, role):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="You can move only roles below your own role",
                )

            if not actor_is_admin and parent.id not in visible_ids:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="You cannot move a role outside your own hierarchy subtree",
                )

            if role.id == parent.id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="A role cannot be its own parent",
                )

            old_parent_id = parent_map.get(role.id)
            parent_map[role.id] = parent.id
            if old_parent_id != parent.id:
                changes.append((role, old_parent_id, parent))

        self._validate_no_cycles(parent_map)

        for role, _old_parent_id, parent in changes:
            if not is_admin_role(parent):
                child_flags = get_role_flag_ids(self.db, role.id)
                parent_flags = get_role_flag_ids(self.db, parent.id)
                if not child_flags.issubset(parent_flags):
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=(
                            f"Role '{role.name}' has flags that are absent from "
                            f"its new parent role '{parent.name}'"
                        ),
                    )

        for role, old_parent_id, parent in changes:
            role.parent_id = parent.id
            audit_event(
                action="ROLE_HIERARCHY_CHANGED",
                entity_type="role",
                entity_id=role.id,
                entity_name=role.name,
                old_data={"parent_id": old_parent_id},
                new_data={"parent_id": parent.id},
            )

        self.db.commit()
        return self.get_visible(actor)

    def delete(self, role_id: int) -> tuple[bool, str | None]:
        role = self.get_by_id(role_id)
        if not role:
            return False, "Role not found"

        old_data = {
            "id": role.id,
            "name": role.name,
            "description": role.description,
            "parent_id": role.parent_id,
            "flag_ids": [row.flag_id for row in role.role_flags],
        }

        has_users = self.db.query(User).filter(User.role_id == role_id).first()
        if has_users:
            return False, "Cannot delete role that is assigned to users"

        has_children = self.db.query(Role).filter(Role.parent_id == role_id).first()
        if has_children:
            return False, "Move or delete child roles before deleting this role"

        self.db.delete(role)
        self.db.commit()
        clear_permissions_cache()
        audit_event(
            action="ROLE_DELETED",
            entity_type="role",
            entity_id=old_data["id"],
            entity_name=old_data["name"],
            old_data=old_data,
        )
        return True, None

    def _replace_flags(self, role_id: int, flag_ids: list[int]) -> None:
        if not flag_ids:
            return

        for flag_id in sorted(set(flag_ids)):
            self.db.add(RoleFlag(role_id=role_id, flag_id=flag_id))

    @staticmethod
    def _validate_no_cycles(parent_map: dict[int, int | None]) -> None:
        for role_id in parent_map:
            seen: set[int] = set()
            current: int | None = role_id
            while current is not None:
                if current in seen:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Role hierarchy cannot contain cycles",
                    )
                seen.add(current)
                current = parent_map.get(current)

    @staticmethod
    def _calculate_depths(roles: list[Role], root_role_id: int) -> dict[int, int]:
        visible_ids = {role.id for role in roles}
        children: dict[int, list[int]] = defaultdict(list)
        for role in roles:
            if role.parent_id in visible_ids:
                children[role.parent_id].append(role.id)

        depths = {root_role_id: 0}
        queue: deque[int] = deque([root_role_id])
        while queue:
            parent_id = queue.popleft()
            for child_id in sorted(children.get(parent_id, [])):
                if child_id in depths:
                    continue
                depths[child_id] = depths[parent_id] + 1
                queue.append(child_id)

        for role in roles:
            depths.setdefault(role.id, 0 if role.id == root_role_id else 1)
        return depths

    def _serialize_role(
        self,
        role: Role | None,
        *,
        depth: int,
        can_manage: bool = False,
        is_actor_role: bool = False,
    ) -> dict | None:
        if role is None:
            return None

        return {
            "id": role.id,
            "name": role.name,
            "description": role.description,
            "parent_id": role.parent_id,
            "parent_name": role.parent.name if role.parent else None,
            "depth": depth,
            "can_manage": can_manage,
            "is_actor_role": is_actor_role,
            "created_at": role.created_at,
            "flags": [
                overlay_flag_metadata(row.flag)
                for row in role.role_flags
                if row.flag
            ],
        }
