import json

from sqlalchemy.orm import Session

from app.core.valkey import valkey_client
from app.models.core.rate_limit_whitelist import RateLimitWhitelist


RATE_LIMIT_WHITELIST_CACHE_KEY = "rate_limit:whitelist"


class RateLimitWhitelistService:
    def __init__(self, db: Session):
        self.db = db

    def get_active_items(self) -> list[RateLimitWhitelist]:
        return (
            self.db.query(RateLimitWhitelist)
            .filter(RateLimitWhitelist.is_active == True)
            .order_by(RateLimitWhitelist.type.asc(), RateLimitWhitelist.value.asc())
            .all()
        )

    def refresh_cache(self) -> dict:
        items = self.get_active_items()

        payload = {
            "ips": [],
            "roles": [],
        }

        for item in items:
            if item.type == "ip":
                payload["ips"].append(item.value)
            elif item.type == "role":
                payload["roles"].append(item.value)

        valkey_client.set(RATE_LIMIT_WHITELIST_CACHE_KEY, json.dumps(payload))

        return payload

    @staticmethod
    def get_cached() -> dict:
        raw = valkey_client.get(RATE_LIMIT_WHITELIST_CACHE_KEY)

        if not raw:
            return {
                "ips": [],
                "roles": [],
            }

        return json.loads(raw)

    def create(self, type_: str, value: str) -> RateLimitWhitelist:
        item = RateLimitWhitelist(
            type=type_,
            value=value,
            is_active=True,
        )

        self.db.add(item)
        self.db.commit()
        self.db.refresh(item)

        self.refresh_cache()

        return item

    def delete(self, item_id: int) -> bool:
        item = (
            self.db.query(RateLimitWhitelist)
            .filter(RateLimitWhitelist.id == item_id)
            .first()
        )

        if not item:
            return False

        self.db.delete(item)
        self.db.commit()

        self.refresh_cache()

        return True