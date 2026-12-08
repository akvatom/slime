from __future__ import annotations

import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import settings


_STORAGE_PREFIX = "enc:v1:"


def _fernet_for_key(key: str) -> Fernet:
    digest = hashlib.sha256(str(key).encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def _primary_key() -> str:
    return str(settings.DATA_ENCRYPTION_KEY or settings.SECRET_KEY)


def _fernet() -> Fernet:
    return _fernet_for_key(_primary_key())


def encrypt_secret(value: str) -> str:
    return _fernet().encrypt(str(value).encode("utf-8")).decode("ascii")


def decrypt_secret(value: str) -> str:
    token = str(value).encode("ascii")
    keys = [_primary_key()]
    legacy = str(settings.SECRET_KEY)
    if legacy not in keys:
        keys.append(legacy)

    last_error: InvalidToken | None = None
    for key in keys:
        try:
            return _fernet_for_key(key).decrypt(token).decode("utf-8")
        except InvalidToken as exc:
            last_error = exc

    raise last_error or InvalidToken()


def encrypt_secret_value(value: str | None) -> str | None:
    """Store a scalar secret in a self-describing envelope.

    The prefix lets new code distinguish encrypted data from legacy plaintext
    without guessing from the value shape. Existing plaintext remains readable
    and is upgraded lazily by the owning service.
    """
    if value is None:
        return None
    text = str(value)
    if text.startswith(_STORAGE_PREFIX):
        return text
    return f"{_STORAGE_PREFIX}{encrypt_secret(text)}"


def decrypt_secret_value(value: str | None) -> str | None:
    if value is None:
        return None
    text = str(value)
    if not text.startswith(_STORAGE_PREFIX):
        return text
    return decrypt_secret(text[len(_STORAGE_PREFIX):])


def is_encrypted_secret_value(value: str | None) -> bool:
    return bool(value and str(value).startswith(_STORAGE_PREFIX))
