from __future__ import annotations

import hashlib
import mimetypes
import re
import tempfile
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import BinaryIO

import boto3
from botocore.client import Config
from botocore.exceptions import BotoCoreError, ClientError
from sqlalchemy.orm import Session

from app.core.secret_box import decrypt_secret, encrypt_secret
from app.core.config import settings
from app.core.url_security import validate_external_http_url
from app.models.core.file_storage import CoreFile
from app.models.core.storage_profile import CoreStorageProfile

SAFE_NAME_RE = re.compile(r"[^A-Za-z0-9._-]+")


@dataclass
class PreparedUpload:
    fileobj: BinaryIO
    sha256: str
    size_bytes: int
    file_name: str
    mime_type: str | None


class StorageService:
    def __init__(self, db: Session):
        self.db = db

    @staticmethod
    def _validate_endpoints(endpoint_url: str | None, public_endpoint_url: str | None = None) -> None:
        validate_external_http_url(
            str(endpoint_url or ""),
            allow_private=bool(settings.STORAGE_ALLOW_PRIVATE_ENDPOINTS),
        )
        if public_endpoint_url:
            validate_external_http_url(str(public_endpoint_url), allow_private=False)

    @staticmethod
    def serialize_profile(row: CoreStorageProfile) -> dict:
        return {
            "id": row.id,
            "name": row.name,
            "mode": row.mode,
            "endpoint_url": row.endpoint_url,
            "public_endpoint_url": row.public_endpoint_url,
            "region": row.region,
            "bucket": row.bucket,
            "access_key": row.access_key,
            "use_ssl": bool(row.use_ssl),
            "path_style": bool(row.path_style),
            "is_default": bool(row.is_default),
            "is_active": bool(row.is_active),
            "max_upload_mb": int(row.max_upload_mb or 100),
            "presign_ttl_seconds": int(row.presign_ttl_seconds or 900),
            "has_secret_key": bool(row.secret_key_ciphertext),
            "created_at": row.created_at,
            "updated_at": row.updated_at,
        }

    def list_profiles(self) -> list[CoreStorageProfile]:
        return self.db.query(CoreStorageProfile).order_by(CoreStorageProfile.is_default.desc(), CoreStorageProfile.name.asc()).all()

    def get_profile(self, profile_id: int) -> CoreStorageProfile | None:
        return self.db.query(CoreStorageProfile).filter(CoreStorageProfile.id == int(profile_id)).first()

    def get_default_profile(self, *, required: bool = True) -> CoreStorageProfile | None:
        row = self.db.query(CoreStorageProfile).filter(CoreStorageProfile.is_active.is_(True), CoreStorageProfile.is_default.is_(True)).order_by(CoreStorageProfile.id.asc()).first()
        if row is None:
            row = self.db.query(CoreStorageProfile).filter(CoreStorageProfile.is_active.is_(True)).order_by(CoreStorageProfile.id.asc()).first()
        if row is None and required:
            raise RuntimeError("No active storage profile is configured")
        return row

    def create_profile(self, payload, actor_user_id: int | None = None) -> CoreStorageProfile:
        data = payload.model_dump()
        secret = data.pop("secret_key")
        self._validate_endpoints(data.get("endpoint_url"), data.get("public_endpoint_url"))
        if data.get("is_default"):
            self.db.query(CoreStorageProfile).update({CoreStorageProfile.is_default: False}, synchronize_session=False)
        elif not self.db.query(CoreStorageProfile.id).first():
            data["is_default"] = True
        row = CoreStorageProfile(**data, mode="external", secret_key_ciphertext=encrypt_secret(secret), created_by_user_id=actor_user_id)
        self.db.add(row)
        self.db.flush()
        return row

    def update_profile(self, row: CoreStorageProfile, payload) -> CoreStorageProfile:
        data = payload.model_dump(exclude_unset=True)
        secret = data.pop("secret_key", None)
        next_endpoint = data.get("endpoint_url", row.endpoint_url)
        next_public_endpoint = data.get("public_endpoint_url", row.public_endpoint_url)
        self._validate_endpoints(next_endpoint, next_public_endpoint)
        if data.get("is_default") is True:
            self.db.query(CoreStorageProfile).filter(CoreStorageProfile.id != row.id).update({CoreStorageProfile.is_default: False}, synchronize_session=False)
        for key, value in data.items():
            setattr(row, key, value)
        if secret is not None:
            row.secret_key_ciphertext = encrypt_secret(secret)
        self.db.flush()
        return row

    def delete_profile(self, row: CoreStorageProfile) -> None:
        if self.db.query(CoreFile.id).filter(CoreFile.storage_profile_id == row.id).first():
            raise RuntimeError("Storage profile is referenced by stored files and cannot be deleted")
        was_default = bool(row.is_default)
        row_id = row.id
        self.db.delete(row)
        self.db.flush()
        if was_default:
            next_row = self.db.query(CoreStorageProfile).filter(CoreStorageProfile.id != row_id, CoreStorageProfile.is_active.is_(True)).order_by(CoreStorageProfile.id.asc()).first()
            if next_row:
                next_row.is_default = True

    @staticmethod
    def _client(
        row: CoreStorageProfile,
        *,
        public: bool = False,
        payload_signing_enabled: bool = True,
    ):
        endpoint_url = row.public_endpoint_url if public and row.public_endpoint_url else row.endpoint_url
        # S3-compatible providers vary in how much of the newer AWS SDK
        # checksum/trailer behavior they implement.  Keep optional request and
        # response checksums disabled unless the operation explicitly requires
        # them.  For uploads we normally keep the SigV4 payload SHA-256 signed;
        # a narrowly-scoped fallback to UNSIGNED-PAYLOAD is used only when the
        # provider explicitly rejects that hash (see _put_object_compatible).
        return boto3.client(
            "s3",
            endpoint_url=endpoint_url,
            aws_access_key_id=row.access_key,
            aws_secret_access_key=decrypt_secret(row.secret_key_ciphertext),
            region_name=row.region or "us-east-1",
            use_ssl=bool(row.use_ssl),
            config=Config(
                signature_version="s3v4",
                s3={
                    "addressing_style": "path" if row.path_style else "auto",
                    "payload_signing_enabled": bool(payload_signing_enabled),
                },
                request_checksum_calculation="when_required",
                response_checksum_validation="when_required",
                retries={"max_attempts": 3, "mode": "standard"},
                connect_timeout=5,
                read_timeout=30,
            ),
        )

    @staticmethod
    def _is_payload_sha256_mismatch(exc: Exception) -> bool:
        if isinstance(exc, ClientError):
            error = (exc.response or {}).get("Error", {}) or {}
            code = str(error.get("Code") or "")
            message = str(error.get("Message") or "")
            if code == "XAmzContentSHA256Mismatch":
                return True
            if "XAmzContentSHA256Mismatch" in message:
                return True
        return "XAmzContentSHA256Mismatch" in str(exc)

    def _put_object_compatible(
        self,
        row: CoreStorageProfile,
        *,
        key: str,
        body: BinaryIO | bytes,
        content_type: str,
        content_length: int | None = None,
        client=None,
    ) -> bool:
        """PUT an object and return True when compatibility fallback was used.

        First attempt uses a fully signed SigV4 payload while suppressing the
        optional AWS SDK request-checksum trailer.  Only a provider response of
        XAmzContentSHA256Mismatch enables a second attempt with
        UNSIGNED-PAYLOAD.  This keeps the fallback narrow and prevents unrelated
        authentication/permission errors from being silently retried.
        """
        kwargs = {
            "Bucket": row.bucket,
            "Key": key,
            "Body": body,
            "ContentType": content_type or "application/octet-stream",
        }
        if content_length is not None:
            kwargs["ContentLength"] = int(content_length)

        signed_client = client or self._client(row, payload_signing_enabled=True)
        try:
            signed_client.put_object(**kwargs)
            return False
        except (ClientError, BotoCoreError) as exc:
            if not self._is_payload_sha256_mismatch(exc):
                raise

        # UNSIGNED-PAYLOAD relies on TLS for payload integrity in transit.
        # Never downgrade an HTTP endpoint to this fallback.
        if not str(row.endpoint_url or "").lower().startswith("https://"):
            raise RuntimeError(
                "S3 provider rejected the signed payload SHA-256 and compatibility fallback "
                "is disabled for non-HTTPS endpoints"
            )
        if hasattr(body, "seek"):
            body.seek(0)
        unsigned_client = self._client(row, payload_signing_enabled=False)
        unsigned_client.put_object(**kwargs)
        return True

    def _ensure_bucket(self, row: CoreStorageProfile):
        client = self._client(row)
        try:
            client.head_bucket(Bucket=row.bucket)
        except ClientError as exc:
            raise RuntimeError(f"S3 bucket is not accessible: {exc}") from exc
        except BotoCoreError as exc:
            raise RuntimeError(f"S3 connection failed: {exc}") from exc
        return client

    def test_profile(self, row: CoreStorageProfile) -> dict:
        self._validate_endpoints(row.endpoint_url, row.public_endpoint_url)
        client = self._ensure_bucket(row)
        probe = f"slime-storage-test/{uuid.uuid4().hex}.txt"
        compatibility_fallback = False
        try:
            compatibility_fallback = self._put_object_compatible(
                row,
                key=probe,
                body=b"slime-storage-test",
                content_type="text/plain",
                content_length=len(b"slime-storage-test"),
                client=client,
            )
            read_client = self._client(row, payload_signing_enabled=not compatibility_fallback)
            body = read_client.get_object(Bucket=row.bucket, Key=probe)["Body"].read(64)
            if body != b"slime-storage-test":
                raise RuntimeError("S3 test object content mismatch")
            read_client.delete_object(Bucket=row.bucket, Key=probe)
        except (ClientError, BotoCoreError) as exc:
            raise RuntimeError(f"S3 read/write/delete test failed: {exc}") from exc
        return {
            "ok": True,
            "endpoint_url": row.endpoint_url,
            "bucket": row.bucket,
            "compatibility_fallback": compatibility_fallback,
            "message": (
                "S3 connection and PUT/GET/DELETE test succeeded (compatibility mode)"
                if compatibility_fallback
                else "S3 connection and PUT/GET/DELETE test succeeded"
            ),
        }

    @staticmethod
    def _safe_filename(name: str | None) -> str:
        raw = Path(str(name or "file")).name[:255]
        safe = SAFE_NAME_RE.sub("_", raw).strip("._")
        return safe or "file"

    @staticmethod
    def prepare_stream(fileobj: BinaryIO, file_name: str | None, mime_type: str | None, max_bytes: int) -> PreparedUpload:
        spool = tempfile.SpooledTemporaryFile(max_size=min(max_bytes, 16 * 1024 * 1024), mode="w+b")
        digest = hashlib.sha256()
        size = 0
        while True:
            chunk = fileobj.read(1024 * 1024)
            if not chunk:
                break
            size += len(chunk)
            if size > max_bytes:
                spool.close()
                raise ValueError(f"File exceeds configured limit of {max_bytes // (1024 * 1024)} MB")
            digest.update(chunk)
            spool.write(chunk)
        spool.seek(0)
        safe_name = StorageService._safe_filename(file_name)
        detected_mime = str(mime_type or "").strip() or mimetypes.guess_type(safe_name)[0]
        return PreparedUpload(spool, digest.hexdigest(), size, safe_name, detected_mime)

    @staticmethod
    def validate_helpdesk_media(prepared: PreparedUpload, kind: str) -> None:
        prepared.fileobj.seek(0)
        head = prepared.fileobj.read(32)
        prepared.fileobj.seek(0)
        mime = (prepared.mime_type or "").lower()
        kind = str(kind or "document").lower()
        if kind == "photo":
            valid = head.startswith(b"\xff\xd8\xff") or head.startswith(b"\x89PNG\r\n\x1a\n") or (head.startswith(b"RIFF") and head[8:12] == b"WEBP")
            if not valid:
                raise ValueError("Photo must be JPEG, PNG or WebP")
        elif kind == "video":
            if len(head) < 12 or head[4:8] != b"ftyp":
                raise ValueError("Video must be an MP4/QuickTime container")
        elif kind == "voice":
            is_ogg = head.startswith(b"OggS")
            is_mp3 = head.startswith(b"ID3") or (len(head) >= 2 and head[0] == 0xFF and (head[1] & 0xE0) == 0xE0)
            is_m4a = len(head) >= 12 and head[4:8] == b"ftyp"
            if not (is_ogg or is_mp3 or is_m4a or mime in {"audio/ogg", "audio/opus", "audio/mpeg", "audio/mp3", "audio/mp4", "audio/x-m4a"}):
                raise ValueError("Voice message must be OGG/Opus, MP3 or M4A")
        elif kind != "document":
            raise ValueError("Unsupported Helpdesk attachment type")

    def store_prepared(self, prepared: PreparedUpload, *, owner_type: str, owner_id: str, created_by_user_id: int | None, profile: CoreStorageProfile | None = None, metadata: dict | None = None) -> CoreFile:
        profile = profile or self.get_default_profile(required=True)
        if not profile or not profile.is_active:
            raise RuntimeError("Storage profile is inactive")
        if prepared.size_bytes > int(profile.max_upload_mb or 100) * 1024 * 1024:
            raise ValueError(f"File exceeds storage profile limit of {profile.max_upload_mb} MB")
        suffix = Path(prepared.file_name).suffix[:16]
        object_key = f"{owner_type}/{owner_id}/{prepared.sha256[:2]}/{uuid.uuid4().hex}{suffix}"
        prepared.fileobj.seek(0)
        client = self._ensure_bucket(profile)
        self._put_object_compatible(
            profile,
            key=object_key,
            body=prepared.fileobj,
            content_type=prepared.mime_type or "application/octet-stream",
            content_length=prepared.size_bytes,
            client=client,
        )
        row = CoreFile(sha256=prepared.sha256, file_name=prepared.file_name, mime_type=prepared.mime_type, size_bytes=prepared.size_bytes, storage_provider="s3", storage_profile_id=profile.id, storage_bucket=profile.bucket, storage_key=object_key, owner_type=owner_type, owner_id=str(owner_id), created_by_user_id=created_by_user_id, metadata_json=metadata or {})
        self.db.add(row)
        self.db.flush()
        return row

    def download_to_spooled_file(self, row: CoreFile):
        if not row.storage_profile_id or not row.storage_key:
            raise RuntimeError("File is not backed by an S3 storage profile")
        profile = self.get_profile(row.storage_profile_id)
        if not profile or not profile.is_active:
            raise RuntimeError("Storage profile is unavailable")
        spool = tempfile.SpooledTemporaryFile(max_size=16 * 1024 * 1024, mode="w+b")
        self._client(profile).download_fileobj(row.storage_bucket or profile.bucket, row.storage_key, spool)
        spool.seek(0)
        return spool

    def delete_core_file_object(self, row: CoreFile) -> None:
        if row.storage_profile_id and row.storage_key:
            profile = self.get_profile(row.storage_profile_id)
            if profile:
                self._client(profile).delete_object(Bucket=row.storage_bucket or profile.bucket, Key=row.storage_key)

    def presigned_get_url(
        self,
        row: CoreFile,
        *,
        download_name: str | None = None,
        response_content_type: str | None = None,
    ) -> str:
        if not row.storage_profile_id or not row.storage_key:
            raise RuntimeError("File is not backed by an S3 storage profile")
        profile = self.get_profile(row.storage_profile_id)
        if not profile or not profile.is_active:
            raise RuntimeError("Storage profile is unavailable")
        params = {"Bucket": row.storage_bucket or profile.bucket, "Key": row.storage_key}
        if download_name:
            params["ResponseContentDisposition"] = f'attachment; filename="{self._safe_filename(download_name)}"'
        if response_content_type:
            params["ResponseContentType"] = str(response_content_type)
        return self._client(profile, public=True).generate_presigned_url("get_object", Params=params, ExpiresIn=int(profile.presign_ttl_seconds or 900))

    def open_download_stream(self, row: CoreFile):
        if not row.storage_profile_id or not row.storage_key:
            raise RuntimeError("File is not backed by an S3 storage profile")
        profile = self.get_profile(row.storage_profile_id)
        if not profile or not profile.is_active:
            raise RuntimeError("Storage profile is unavailable")
        result = self._client(profile).get_object(Bucket=row.storage_bucket or profile.bucket, Key=row.storage_key)
        return result["Body"], str(row.mime_type or result.get("ContentType") or "application/octet-stream"), int(row.size_bytes or result.get("ContentLength") or 0)
