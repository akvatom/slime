from app.api.v1.core import (
    account,
    alerts,
    auth,
    credentials,
    flags,
    health,
    notifications,
    rate_limits,
    roles,
    streams,
    trusted_devices,
    two_factor,
    users,
)

module_dependencies = []
module_workers = [
    {
        "key": "alerts-worker",
        "command": "python -m app.modules.core.workers.alerts_worker",
        "replicas": 1,
        "enabled_by_default": True,
        "description": "Core alerts checker worker",
    },
    {
        "key": "metrics-worker",
        "command": "python -m app.modules.core.workers.metrics_worker",
        "replicas": 1,
        "enabled_by_default": True,
        "description": "Core metrics stream worker",
    },
    {
        "key": "notification-worker",
        "command": "python -m app.modules.core.workers.notification_worker",
        "replicas": 1,
        "enabled_by_default": True,
        "description": "Core notification stream worker",
    },
]

module_build = {
    "required": True,
    "include_by_default": True,
    "enterprise_only": False,
    "obfuscatable": True,
    "backend_paths": ["backend/app/modules/core"],
    "frontend_paths": ["frontend/src/modules/core"],
}

module_license = {"required_feature": "core"}

core_kernel_items = [
    "account",
    "users",
    "roles",
    "flags",
    "sessions",
    "rate_limits",
    "alerts",
    "streams",
]

module_manifest = {
    "key": "core",
    "title": "Core",
    "dependencies": module_dependencies,
    "workers": module_workers,
    "build": module_build,
    "license": module_license,
    "kernel_items": core_kernel_items,
    "routes": [
        {"router": auth.router, "prefix": "/auth", "tags": ["auth"]},
        {"router": users.router, "prefix": "/users", "tags": ["users"]},
        {"router": roles.router, "prefix": "/roles", "tags": ["roles"]},
        {"router": flags.router, "prefix": "/flags", "tags": ["flags"]},
        {"router": rate_limits.router, "prefix": "/rate-limits", "tags": ["rate-limits"]},
        {"router": alerts.router, "prefix": "", "tags": ["alerts"]},
        {"router": account.router, "prefix": "", "tags": ["account"]},
        {"router": two_factor.router, "prefix": "", "tags": ["account-2fa"]},
        {"router": trusted_devices.router, "prefix": "", "tags": ["trusted-devices"]},
        {"router": health.router, "prefix": "", "tags": ["health"]},
        {"router": streams.router, "prefix": "", "tags": ["streams"]},
        {"router": notifications.router, "prefix": "", "tags": ["notifications"]},
        {"router": credentials.router, "prefix": "", "tags": ["credentials"]},
    ],
    "flags": [
        {"code": "users_view", "description": "Can view users", "source": "core"},
        {"code": "users_create", "description": "Can create users", "source": "core"},
        {"code": "users_edit", "description": "Can edit users", "source": "core"},
        {"code": "roles_view", "description": "Can view roles", "source": "core"},
        {"code": "roles_create", "description": "Can create roles", "source": "core"},
        {"code": "flags_view", "description": "Can view flags", "source": "core"},
        {"code": "sessions_view", "description": "Can view active sessions", "source": "core"},
        {"code": "rate_limits_view", "description": "Can view rate limits", "source": "core"},
        {"code": "rate_limits_manage", "description": "Can manage rate limits whitelist", "source": "core"},
        {"code": "sessions_manage", "description": "Can manage active sessions", "source": "core"},
        {"code": "alerts_manage", "description": "Can manage alerts", "source": "core"},
        {"code": "streams_view", "description": "Can view Valkey streams status", "source": "core"},
        {"code": "streams_manage", "description": "Can manage Valkey streams and DLQ", "source": "core"},
        {"code": "credentials_manage", "description": "Can manage credentials", "source": "core"},
        {"code": "admin_webapp_view", "description": "Can view admin webapp registry", "source": "core"},
    ],
    "models": [
        "app.models.core.alert_rule",
        "app.models.core.alert_channel",
        "app.models.core.user_security_settings",
        "app.models.core.trusted_device",
        "app.models.core.file_storage",
    ],
    "services": [
        "app.services.core.user_service.UserService",
        "app.services.core.role_service.RoleService",
        "app.services.core.auth_service.AuthService",
        "app.services.core.valkey_token_service.ValkeyTokenService",
        "app.services.core.rate_limit_whitelist_service.RateLimitWhitelistService",
    ],
}
