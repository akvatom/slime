import json
import uuid
from datetime import UTC, datetime, timedelta

from app.core.valkey_keys import valkey_key
from app.core.config import settings
from app.core.valkey import valkey_client
from app.core.security import create_refresh_token, hash_token
from app.models.core.user import User


_ROTATE_REFRESH_LUA = r"""
local mapped_session_id = redis.call('GET', KEYS[1])
if not mapped_session_id or mapped_session_id ~= ARGV[1] then
    return 0
end

local raw_session = redis.call('GET', KEYS[2])
if not raw_session then
    return 0
end

local ok, session = pcall(cjson.decode, raw_session)
if not ok or tostring(session['token_hash'] or '') ~= ARGV[2] then
    return 0
end

redis.call('DEL', KEYS[1])
redis.call('SETEX', KEYS[2], tonumber(ARGV[3]), ARGV[4])
redis.call('SETEX', KEYS[3], tonumber(ARGV[3]), ARGV[1])
return 1
"""


def now_utc() -> datetime:
    return datetime.now(UTC)


def now_iso() -> str:
    return now_utc().isoformat()


def parse_device(user_agent: str | None) -> dict:
    value = (user_agent or "").lower()

    if "edg" in value:
        browser = "Edge"
    elif "chrome" in value:
        browser = "Chrome"
    elif "firefox" in value:
        browser = "Firefox"
    elif "safari" in value:
        browser = "Safari"
    else:
        browser = "Unknown"

    if "telegram" in value:
        device = "Telegram WebApp"
    elif "mobile" in value or "android" in value or "iphone" in value:
        device = "Mobile"
    elif "windows" in value:
        device = "Windows"
    elif "macintosh" in value or "mac os" in value:
        device = "macOS"
    elif "linux" in value:
        device = "Linux"
    else:
        device = "Unknown"

    return {
        "browser": browser,
        "device": device,
    }


class ValkeyTokenService:
    def _refresh_key(self, token: str) -> str:
        return valkey_key("refresh", hash_token(token))

    def _session_key(self, session_id: str) -> str:
        return valkey_key("session", session_id)

    def issue_session(
        self,
        user: User,
        ip_address: str | None = None,
        user_agent: str | None = None,
        auth_method: str = "password",
        login_source: str = "site",
        metadata: dict | None = None,
    ) -> tuple[str, str]:
        session_id = str(uuid.uuid4())
        refresh_token = create_refresh_token()

        self._store_session(
            session_id=session_id,
            refresh_token=refresh_token,
            user=user,
            ip_address=ip_address,
            user_agent=user_agent,
            auth_method=auth_method,
            login_source=login_source,
            metadata=metadata,
        )

        return session_id, refresh_token

    def _build_session_payload(
        self,
        *,
        session_id: str,
        refresh_token: str,
        user: User,
        ip_address: str | None = None,
        user_agent: str | None = None,
        auth_method: str = "password",
        login_source: str = "site",
        metadata: dict | None = None,
    ) -> tuple[dict, int]:
        now = now_utc()
        expires_at = now + timedelta(minutes=settings.REFRESH_TOKEN_EXPIRE_MINUTES)
        device_info = parse_device(user_agent)
        payload = {
            "session_id": session_id,
            "token_hash": hash_token(refresh_token),
            "user_id": user.id,
            "username": user.username,
            "full_name": user.full_name,
            "role": user.role.name if user.role else None,
            "ip_address": ip_address,
            "user_agent": user_agent,
            "browser": device_info["browser"],
            "device": device_info["device"],
            "auth_method": auth_method,
            "login_source": login_source,
            "metadata": metadata or {},
            "created_at": now.isoformat(),
            "last_activity": now.isoformat(),
            "expires_at": expires_at.isoformat(),
        }
        return payload, int(settings.REFRESH_TOKEN_EXPIRE_MINUTES * 60)

    def _store_session(
        self,
        session_id: str,
        refresh_token: str,
        user: User,
        ip_address: str | None = None,
        user_agent: str | None = None,
        auth_method: str = "password",
        login_source: str = "site",
        metadata: dict | None = None,
    ) -> None:
        payload, ttl = self._build_session_payload(
            session_id=session_id,
            refresh_token=refresh_token,
            user=user,
            ip_address=ip_address,
            user_agent=user_agent,
            auth_method=auth_method,
            login_source=login_source,
            metadata=metadata,
        )

        valkey_client.setex(
            self._session_key(session_id),
            ttl,
            json.dumps(payload, ensure_ascii=False),
        )

        valkey_client.setex(
            self._refresh_key(refresh_token),
            ttl,
            session_id,
        )

    def get_session_by_refresh_token(self, refresh_token: str) -> dict | None:
        session_id = valkey_client.get(self._refresh_key(refresh_token))
        if not session_id:
            return None

        return self.get_session_by_id(session_id)

    def get_session_by_id(self, session_id: str) -> dict | None:
        raw = valkey_client.get(self._session_key(session_id))
        if not raw:
            return None

        return json.loads(raw)
    
    def touch_session(self, session_id: str, session: dict | None = None) -> None:
        """Refresh last_activity without doing three Valkey round-trips per API call.

        get_current_user already loaded the session to validate revocation, so reuse
        that payload. last_activity is informational and does not need sub-second
        precision; throttle writes while still checking the session key on every
        authenticated request.
        """
        data = dict(session or {})
        if not data:
            raw = valkey_client.get(self._session_key(session_id))
            if not raw:
                return
            data = json.loads(raw)

        interval = max(0, int(settings.SESSION_ACTIVITY_TOUCH_INTERVAL_SECONDS or 0))
        if interval > 0:
            raw_last = str(data.get("last_activity") or "")
            try:
                last_activity = datetime.fromisoformat(raw_last)
                if last_activity.tzinfo is None:
                    last_activity = last_activity.replace(tzinfo=UTC)
                if (now_utc() - last_activity).total_seconds() < interval:
                    return
            except (TypeError, ValueError):
                pass

        data["last_activity"] = now_iso()
        ttl = valkey_client.ttl(self._session_key(session_id))
        if ttl > 0:
            valkey_client.setex(
                self._session_key(session_id),
                ttl,
                json.dumps(data, ensure_ascii=False),
            )

    def rotate_refresh_token(
        self,
        refresh_token: str,
        user: User,
        ip_address: str | None = None,
        user_agent: str | None = None,
        auth_method: str | None = None,
        login_source: str | None = None,
        metadata: dict | None = None,
    ) -> tuple[str, str] | None:
        session = self.get_session_by_refresh_token(refresh_token)
        if not session:
            return None

        session_id = str(session.get("session_id") or "")
        if not session_id:
            return None

        old_hash = hash_token(refresh_token)
        if str(session.get("token_hash") or "") != old_hash:
            return None

        new_refresh_token = create_refresh_token()
        payload, ttl = self._build_session_payload(
            session_id=session_id,
            refresh_token=new_refresh_token,
            user=user,
            ip_address=ip_address,
            user_agent=user_agent,
            auth_method=auth_method or session.get("auth_method") or "password",
            login_source=login_source or session.get("login_source") or "site",
            metadata=metadata if metadata is not None else session.get("metadata") or {},
        )

        rotated = valkey_client.eval(
            _ROTATE_REFRESH_LUA,
            3,
            self._refresh_key(refresh_token),
            self._session_key(session_id),
            self._refresh_key(new_refresh_token),
            session_id,
            old_hash,
            ttl,
            json.dumps(payload, ensure_ascii=False),
        )
        if int(rotated or 0) != 1:
            return None

        return session_id, new_refresh_token

    def revoke_refresh_token(self, refresh_token: str) -> None:
        session_id = valkey_client.get(self._refresh_key(refresh_token))
        if not session_id:
            return

        session = self.get_session_by_id(session_id)

        valkey_client.delete(self._refresh_key(refresh_token))
        valkey_client.delete(self._session_key(session_id))

        if session and session.get("token_hash"):
            valkey_client.delete(
                valkey_key("refresh", session["token_hash"])
            )

    def revoke_by_session_id(self, session_id: str) -> bool:
        session = self.get_session_by_id(session_id)
        if not session:
            return False

        token_hash = session.get("token_hash")

        valkey_client.delete(self._session_key(session_id))

        if token_hash:
            valkey_client.delete(
                valkey_key("refresh", token_hash)
            )

        return True
    
    def revoke_all_user_sessions(self, user_id: int) -> int:
        deleted_count = 0

        for session in self.list_sessions():
            if int(session.get("user_id", 0)) != int(user_id):
                continue

            session_id = session.get("session_id")
            if session_id and self.revoke_by_session_id(session_id):
                deleted_count += 1

        return deleted_count

    def list_sessions(self) -> list[dict]:
        # SCAN COUNT is a hint, not a limit. Keep the read pipeline bounded
        # independently, and never cache session payloads across requests.
        result = []
        seen = set()
        batch = []

        def load_batch(keys):
            # GET (rather than MGET) preserves wrong-type error semantics.
            # A key may expire or be revoked between SCAN and GET.
            with valkey_client.pipeline(transaction=False) as pipe:
                for key in keys:
                    pipe.get(key)
                values = pipe.execute()
            for raw in values:
                if not raw:
                    continue
                item = json.loads(raw)
                item.setdefault("auth_method", "password")
                item.setdefault("login_source", "site")
                item.setdefault("metadata", {})
                result.append(item)

        for key in valkey_client.scan_iter(
            f"{settings.VALKEY_PREFIX}:session:*", count=256
        ):
            # SCAN can return the same key more than once.
            if key in seen:
                continue
            seen.add(key)
            batch.append(key)
            if len(batch) >= 128:
                load_batch(batch)
                batch.clear()
        if batch:
            load_batch(batch)

        return sorted(result, key=lambda item: item.get("created_at", ""), reverse=True)
