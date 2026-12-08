from __future__ import annotations

import ipaddress
import socket
from urllib.parse import urlparse


_PRIVATE_HOST_SUFFIXES = (".local", ".localhost")
_BLOCKED_HOSTS = {"localhost", "0.0.0.0"}


def _is_non_public_ip(value: str) -> bool:
    ip = ipaddress.ip_address(value)
    return bool(
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def resolve_host_addresses(hostname: str) -> set[str]:
    try:
        return {
            str(item[4][0])
            for item in socket.getaddrinfo(hostname, None, type=socket.SOCK_STREAM)
            if item and item[4]
        }
    except socket.gaierror:
        return set()


def validate_external_http_url(
    url: str,
    *,
    allow_private: bool = False,
    require_https: bool = False,
) -> str:
    """Validate an outbound HTTP(S) destination before privileged server I/O.

    This blocks direct private/loopback/link-local/reserved destinations and
    private DNS answers. Callers that intentionally target private storage may
    opt in explicitly; generic webhooks and Constructor requests must not.
    """
    text = str(url or "").strip()
    parsed = urlparse(text)

    allowed_schemes = {"https"} if require_https else {"http", "https"}
    if parsed.scheme.lower() not in allowed_schemes:
        if require_https:
            raise ValueError("Only https URLs are allowed")
        raise ValueError("Only http and https URLs are allowed")
    if not parsed.hostname:
        raise ValueError("URL host is required")
    if parsed.username is not None or parsed.password is not None:
        raise ValueError("Userinfo in outbound URLs is not allowed")

    hostname = parsed.hostname.lower().strip().rstrip(".")
    if hostname in _BLOCKED_HOSTS or hostname.endswith(_PRIVATE_HOST_SUFFIXES):
        if not allow_private:
            raise ValueError("Local/private hostnames are not allowed")
        return text

    try:
        if _is_non_public_ip(hostname) and not allow_private:
            raise ValueError("Private, loopback, link-local and reserved IP ranges are not allowed")
        return text
    except ValueError as exc:
        # ValueError from ip_address means this is a DNS hostname. A ValueError
        # with our policy message must be propagated.
        if "not allowed" in str(exc):
            raise

    addresses = resolve_host_addresses(hostname)
    if not addresses:
        raise ValueError("URL host could not be resolved")

    if not allow_private:
        for address in addresses:
            try:
                if _is_non_public_ip(address):
                    raise ValueError("Private, loopback, link-local and reserved IP ranges are not allowed")
            except ValueError as exc:
                if "not allowed" in str(exc):
                    raise
                continue

    return text
