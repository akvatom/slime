from sqlalchemy.orm import Session

from app.core.db import SessionLocal
from app.core.permissions_cache import clear_permissions_cache
from app.core.security import hash_password
from app.models.core.flag import Flag
from app.models.core.rate_limit_whitelist import RateLimitWhitelist
from app.models.core.role import Role
from app.models.core.role_flag import RoleFlag
from app.models.core.user import User
from app.modules.flag_registry import iter_declared_flags
from app.services.core.rate_limit_whitelist_service import RateLimitWhitelistService
from app.services.core.alert_service import AlertService


ADMIN_ROLE_EXCLUDED_FLAG_CODES = frozenset({"geo_required"})


def get_all_declared_flags() -> list[dict]:
    return iter_declared_flags()


def sync_flags(db: Session) -> tuple[list[Flag], list[str]]:
    declared_flags = get_all_declared_flags()
    declared_by_code = {item["code"]: item for item in declared_flags}

    existing_flags = {flag.code: flag for flag in db.query(Flag).all()}
    result_flags: list[Flag] = []
    warnings: list[str] = []

    for code, item in declared_by_code.items():
        flag = existing_flags.get(code)

        if not flag:
            flag = Flag(
                code=item["code"],
                description=item.get("description"),
                source=item.get("source", "core"),
            )
            db.add(flag)
            db.flush()
        else:
            flag.description = item.get("description")
            flag.source = item.get("source", "core")

        result_flags.append(flag)

    declared_codes = set(declared_by_code.keys())

    for code, flag in existing_flags.items():
        if code in declared_codes:
            continue

        linked_role_flag = (
            db.query(RoleFlag)
            .filter(RoleFlag.flag_id == flag.id)
            .first()
        )

        if linked_role_flag:
            warnings.append(
                f"Flag '{flag.code}' is not declared in code but is still assigned to roles; skipped deletion."
            )
            continue

        db.delete(flag)

    return result_flags, warnings


def seed_admin_role(db: Session) -> Role:
    role = db.query(Role).filter(Role.name == "admin").first()

    if not role:
        role = Role(
            name="admin",
            description="System administrator",
            parent_id=None,
        )
        db.add(role)
        db.flush()

    if role.parent_id is not None:
        role.parent_id = None

    return role


def bind_all_flags_to_role(
    db: Session,
    role: Role,
    flags: list[Flag],
    *,
    excluded_codes: frozenset[str] = frozenset(),
) -> None:
    excluded_flag_ids = {
        flag.id
        for flag in flags
        if flag.code in excluded_codes
    }

    existing_pairs: set[tuple[int, int]] = set()

    for row in db.query(RoleFlag).filter(RoleFlag.role_id == role.id).all():
        if row.flag_id in excluded_flag_ids:
            # Seed должен не только перестать назначать исключённый флаг,
            # но и снять старое назначение, если оно уже есть в БД.
            db.delete(row)
            continue

        existing_pairs.add((row.role_id, row.flag_id))

    for flag in flags:
        if flag.code in excluded_codes:
            continue

        pair = (role.id, flag.id)

        if pair not in existing_pairs:
            db.add(
                RoleFlag(
                    role_id=role.id,
                    flag_id=flag.id,
                )
            )


def seed_admin_user(db: Session, role: Role) -> User:
    user = db.query(User).filter(User.username == "admin").first()

    if not user:
        user = User(
            full_name="Administrator",
            username="admin",
            password_hash=hash_password("admin123"),
            is_active=True,
            role_id=role.id,
        )
        db.add(user)
        db.flush()
        return user

    # Важно: пароль существующего admin НЕ трогаем
    if user.role_id != role.id:
        user.role_id = role.id

    if not user.is_active:
        user.is_active = True

    return user


def seed_admin_access(db: Session) -> tuple[User, Role, list[str]]:
    flags, warnings = sync_flags(db)

    role = seed_admin_role(db)
    bind_all_flags_to_role(
        db,
        role,
        flags,
        excluded_codes=ADMIN_ROLE_EXCLUDED_FLAG_CODES,
    )

    user = seed_admin_user(db, role)

    return user, role, warnings


def seed_rate_limit_whitelist(db: Session) -> None:
    defaults = [
        {"type": "ip", "value": "127.0.0.1"},
        {"type": "ip", "value": "::1"},
    ]

    for item in defaults:
        exists = (
            db.query(RateLimitWhitelist)
            .filter(
                RateLimitWhitelist.type == item["type"],
                RateLimitWhitelist.value == item["value"],
            )
            .first()
        )

        if not exists:
            db.add(RateLimitWhitelist(**item))

    db.flush()

    service = RateLimitWhitelistService(db)
    service.refresh_cache()


def seed_system_data(db: Session) -> None:
    seed_rate_limit_whitelist(db)
    AlertService(db).seed_default_rules()


def main():
    db = SessionLocal()

    try:
        user, role, warnings = seed_admin_access(db)
        seed_system_data(db)

        db.commit()

        clear_permissions_cache()

        print("Seed completed successfully")
        print(f"Admin username: {user.username}")
        print("Admin password: admin123 (only if admin was created now)")

        if warnings:
            print("\nWarnings:")
            for item in warnings:
                print(f"- {item}")

    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    main()