from sqlalchemy.orm import Session

from app.models.core.credential import Credential
from app.schemas.core.credential import CredentialCreate, CredentialUpdate


class CredentialService:
    @staticmethod
    def mask(credential: Credential) -> dict:
        return {
            "id": credential.id,
            "key": credential.key,
            "name": credential.name,
            "kind": credential.kind,
            "config": credential.config_json or {},
            "secret_keys": sorted((credential.secret_json or {}).keys()),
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
        return (
            db.query(Credential)
            .filter(Credential.key == key)
            .first()
        )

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
            secret_json=payload.secret or {},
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
            credential.secret_json = payload.secret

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
