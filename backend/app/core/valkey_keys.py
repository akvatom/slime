from app.core.config import settings


def valkey_key(*parts: object) -> str:
    clean_parts = [
        str(part).strip(":")
        for part in parts
        if part is not None and str(part) != ""
    ]

    return ":".join([settings.VALKEY_PREFIX, *clean_parts])