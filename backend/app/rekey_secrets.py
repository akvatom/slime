from __future__ import annotations

"""One-shot migration of stored secrets to DATA_ENCRYPTION_KEY.

Run inside the backend container:
    python -m app.rekey_secrets

The migration is transactional. If any stored value cannot be decrypted,
everything is rolled back and the process exits non-zero.
"""

from app.core.config import settings
from app.core.db import SessionLocal
from app.core.secret_box import (
    decrypt_secret,
    decrypt_secret_value,
    encrypt_secret,
    encrypt_secret_value,
)
from app.models.core.alert_channel import AlertChannel
from app.models.core.credential import Credential
from app.models.core.storage_profile import CoreStorageProfile
from app.models.core.telegram_bot_settings import TelegramBotSettings
from app.models.core.user_security_settings import UserSecuritySettings
from app.services.core.alert_service import decode_channel_config, encode_channel_config
from app.services.core.credential_service import CredentialService


def _present(value) -> bool:
    return value is not None and str(value) != ""


def _recrypt_direct(row, field: str) -> bool:
    value = getattr(row, field, None)
    if not _present(value):
        return False
    plaintext = decrypt_secret(str(value))
    setattr(row, field, encrypt_secret(plaintext))
    return True


def _recrypt_envelope(row, field: str) -> bool:
    value = getattr(row, field, None)
    if not _present(value):
        return False
    plaintext = decrypt_secret_value(value)
    setattr(row, field, encrypt_secret_value(plaintext))
    return True


def _bump(stats: dict[str, int], key: str, changed: bool = True) -> None:
    if changed:
        stats[key] = stats.get(key, 0) + 1


def migrate() -> dict[str, int]:
    data_key = str(settings.DATA_ENCRYPTION_KEY or "")
    jwt_key = str(settings.SECRET_KEY or "")

    if not data_key:
        raise RuntimeError("DATA_ENCRYPTION_KEY is not configured")
    if data_key == jwt_key:
        raise RuntimeError(
            "DATA_ENCRYPTION_KEY must be different from SECRET_KEY before rekeying"
        )

    stats: dict[str, int] = {}
    db = SessionLocal()

    try:
        # Legacy direct Fernet fields.
        for row in db.query(CoreStorageProfile).all():
            _bump(
                stats,
                "storage.secret_key",
                _recrypt_direct(row, "secret_key_ciphertext"),
            )

        # Self-describing enc:v1 scalar fields or legacy plaintext values.
        for row in db.query(UserSecuritySettings).all():
            _bump(stats, "2fa.otp_secret", _recrypt_envelope(row, "otp_secret"))

        for row in db.query(TelegramBotSettings).all():
            _bump(
                stats,
                "telegram_core.bot_token",
                _recrypt_envelope(row, "bot_token"),
            )
            _bump(
                stats,
                "telegram_core.webhook_secret",
                _recrypt_envelope(row, "webhook_secret"),
            )

        from sqlalchemy import inspect
        inspector = inspect(db.get_bind())
        if inspector.has_table("constructor_transport_settings"):
            from app.models.constructor.transport_setting import ConstructorTransportSetting

            for row in db.query(ConstructorTransportSetting).all():
                _bump(
                    stats,
                    "constructor.telegram.bot_token",
                    _recrypt_envelope(row, "bot_token"),
                )
                _bump(
                    stats,
                    "constructor.telegram.webhook_secret",
                    _recrypt_envelope(row, "webhook_secret"),
                )

        # JSON credentials.
        for row in db.query(Credential).all():
            if not row.secret_json:
                continue
            plaintext = CredentialService.decode_secret(row)
            row.secret_json = CredentialService.encode_secret(plaintext)
            _bump(stats, "constructor.credentials")

        # Alert config may contain webhook/bot credentials.
        for row in db.query(AlertChannel).all():
            if not row.config_json:
                continue
            plaintext = decode_channel_config(row.config_json)
            row.config_json = encode_channel_config(plaintext)
            _bump(stats, "alerts.channel_config")

        # Entity Fields encrypted values use the same at-rest key. Rebuild the
        # blind index as well because it is domain-separated from that key.
        if inspector.has_table("entity_field_values"):
            from app.modules.entity_fields.crypto import blind_index, decrypt_value, encrypt_value
            from app.modules.entity_fields.models import EntityFieldValue

            for row in db.query(EntityFieldValue).filter(EntityFieldValue.value_encrypted.is_not(None)).all():
                plaintext_value = decrypt_value(row.value_encrypted)
                row.value_encrypted = encrypt_value(plaintext_value)
                if row.search_hash is not None:
                    row.search_hash = blind_index(plaintext_value)
                _bump(stats, "entity_fields.encrypted_value")

        # Customer identities also derive their exact-lookup HMAC from the data
        # encryption secret, so ciphertext, metadata and lookup_hash must move
        # atomically when the project first moves from SECRET_KEY to
        # DATA_ENCRYPTION_KEY.
        if inspector.has_table("customer_identities"):
            from app.modules.customers.crypto import (
                decrypt_identity,
                decrypt_identity_metadata,
                encrypt_identity,
                encrypt_identity_metadata,
                identity_lookup_hash,
            )
            from app.modules.customers.models import CustomerIdentity

            for row in db.query(CustomerIdentity).all():
                plaintext_value = decrypt_identity(row.value_encrypted)
                row.value_encrypted = encrypt_identity(row.namespace, plaintext_value)
                row.lookup_hash = identity_lookup_hash(row.namespace, plaintext_value)
                metadata = decrypt_identity_metadata(row.metadata_encrypted)
                row.metadata_encrypted = encrypt_identity_metadata(metadata)
                _bump(stats, "customers.identity")

        db.commit()
        return stats
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def main() -> None:
    try:
        stats = migrate()
    except Exception as exc:
        print("Encryption migration FAILED.")
        print("ALL CHANGES ROLLED BACK.")
        print(f"{type(exc).__name__}: {exc}")
        raise SystemExit(1) from exc

    print("Encryption migration completed successfully.")
    total = 0
    for name in sorted(stats):
        count = stats[name]
        total += count
        print(f"{name}: {count}")
    print(f"TOTAL SECRET VALUES REWRITTEN: {total}")
    print("All rewritten values now use DATA_ENCRYPTION_KEY.")


if __name__ == "__main__":
    main()
