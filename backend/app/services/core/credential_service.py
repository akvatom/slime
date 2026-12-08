from sqlalchemy.orm import Session

import json

from app.core.secret_box import decrypt_secret, encrypt_secret
from app.models.core.credential import Credential
from app.schemas.core.credential import CredentialCreate, CredentialUpdate


class CredentialService:
    _ENVELOPE_KEY = "__encrypted_v1__"

    @classmethod
    def encode_secret(cls, secret: dict | None) -> dict:
        payload = dict(secret or {})
        raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        return {cls._ENVELOPE_KEY: encrypt_secret(raw)}

    @classmethod
    def decode_secret(cls, credential: Credential) -> dict:
        stored = credential.secret_json or {}
        if isinstance(stored, dict) and cls._ENVELOPE_KEY in stored:
            raw = decrypt_secret(str(stored.get(cls._ENVELOPE_KEY) or ""))
            value = json.loads(raw)
            return value if isinstance(value, dict) else {}
        return dict(stored) if isinstance(stored, dict) else {}

    @classmethod
    def migrate_secret_if_needed(cls, db: Session, credential: Credential) -> None:
        stored = credential.secret_json or {}
        if isinstance(stored, dict) and cls._ENVELOPE_KEY in stored:
            return
        credential.secret_json = cls.encode_secret(cls.decode_secret(credential))
        db.commit()
        db.refresh(credential)

    @staticmethod
    def mask(credential: Credential) -> dict:
        return {
            "id": credential.id,
            "key": credential.key,
            "name": credential.name,
            "kind": credential.kind,
            "config": credential.config_json or {},
            "secret_keys": sorted(CredentialService.decode_secret(credential).keys()),
        }

    @staticmethod
    def list_credentials(db: Session) -> list[Credential]:
        return (
            db.query(Credential)
            .order_by(Credential.name.asc())
            .all()
        )

    @staticmethod
    def get_by_key(
        db: Session,
        key: str,
    ) -> Credential | None:
        credential = (
            db.query(Credential)
            .filter(Credential.key == key)
            .first()
        )
        if credential is not None:
            CredentialService.migrate_secret_if_needed(db, credential)
        return credential

    @staticmethod
    def create(
        db: Session,
        payload: CredentialCreate,
        created_by_user_id: int | None = None,
    ) -> Credential:
        credential = Credential(
            key=payload.key,
            name=payload.name,
            kind=payload.kind,
            config_json=payload.config or {},
            secret_json=CredentialService.encode_secret(payload.secret),
            created_by_user_id=created_by_user_id,
        )

        db.add(credential)
        db.commit()
        db.refresh(credential)

        return credential

    @staticmethod
    def update(
        db: Session,
        credential: Credential,
        payload: CredentialUpdate,
    ) -> Credential:
        if payload.name is not None:
            credential.name = payload.name

        if payload.kind is not None:
            credential.kind = payload.kind

        if payload.config is not None:
            credential.config_json = payload.config

        if payload.secret is not None:
            credential.secret_json = CredentialService.encode_secret(payload.secret)

        db.commit()
        db.refresh(credential)

        return credential

    @staticmethod
    def delete(
        db: Session,
        credential: Credential,
    ) -> None:
        db.delete(credential)
        db.commit()
