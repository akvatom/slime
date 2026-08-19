from app.api.v1.core import (
    auth,
    users,
    roles,
    flags,
    rate_limits,
    alerts,
    account,
    telegram_link,
    telegram_bot,
    two_factor,
    trusted_devices,
    health,
    streams,
    notifications,
    credentials,
    employee_webapp,
    storage,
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
module_license = {
    "required_feature": "core",
}

# Core/kernel boundary. These admin sidebar entries remain part of the required
# platform even when optional modules such as constructor or helpdesk are removed
# by the production wizard. Constructor/transport pages are owned by the
# optional constructor module, not by core.
core_kernel_items = [
    "account",
    "users",
    "roles",
    "flags",
    "sessions",
    "rate_limits",
    "alerts",
    "system_telegram_bot",
    "streams",
    "employee_webapp",
    "storage",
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
        {
            "router": auth.router,
            "prefix": "/auth",
            "tags": ["auth"],
        },
        {
            "router": users.router,
            "prefix": "/users",
            "tags": ["users"],
        },
        {
            "router": roles.router,
            "prefix": "/roles",
            "tags": ["roles"],
        },
        {
            "router": flags.router,
            "prefix": "/flags",
            "tags": ["flags"],
        },
        {
            "router": rate_limits.router,
            "prefix": "/rate-limits",
            "tags": ["rate-limits"],
        },
        {
            "router": alerts.router,
            "prefix": "",
            "tags": ["alerts"],
        },
        {
            "router": account.router,
            "prefix": "",
            "tags": ["account"],
        },
        {
            "router": telegram_link.router,
            "prefix": "",
            "tags": ["account-telegram"],
        },
        {
            "router": telegram_bot.router,
            "prefix": "",
            "tags": ["telegram-bot"],
        },
        {
            "router": two_factor.router,
            "prefix": "",
            "tags": ["account-2fa"],
        },
        {
            "router": trusted_devices.router,
            "prefix": "",
            "tags": ["trusted-devices"],
        },
        {
            "router": health.router,
            "prefix": "",
            "tags": ["health"],
        },
        {
            "router": streams.router,
            "prefix": "",
            "tags": ["streams"],
        },
        {
            "router": notifications.router,
            "prefix": "",
            "tags": ["notifications"],
        },
        {
            "router": credentials.router,
            "prefix": "",
            "tags": ["credentials"],
        },
        {
            "router": employee_webapp.router,
            "prefix": "",
            "tags": ["employee-webapp"],
        },
        {
            "router": storage.router,
            "prefix": "",
            "tags": ["storage"],
        },
    ],
    "flags": [
        {
            "code": "users_view",
            "description": "Can view users",
            "source": "core",
        },
        {
            "code": "users_create",
            "description": "Can create users",
            "source": "core",
        },
        {
            "code": "users_edit",
            "description": "Can edit users",
            "source": "core",
        },
        {
            "code": "roles_view",
            "description": "Can view roles",
            "source": "core",
        },
        {
            "code": "roles_create",
            "description": "Can create roles",
            "source": "core",
        },
        {
            "code": "flags_view",
            "description": "Can view flags",
            "source": "core",
        },
        {
            "code": "sessions_view",
            "description": "Can view active sessions",
            "source": "core",
        },
        {
            "code": "rate_limits_view",
            "description": "Can view rate limits",
            "source": "core",
        },
        {
            "code": "rate_limits_manage",
            "description": "Can manage rate limits whitelist",
            "source": "core",
        },
        {
            "code": "sessions_manage",
            "description": "Can manage active sessions",
            "source": "core",
        },
        {
            "code": "alerts_manage",
            "description": "Can manage alerts",
            "source": "core",
        },
        {
            "code": "storage_manage",
            "description": "Can configure Core S3-compatible storage profiles",
            "source": "core",
        },
        {
            "code": "geo_required",
            "description": "Requires geolocation confirmation for Telegram WebApp QR login",
            "source": "core",
        },
        {
            "code": "telegram_bot_manage",
            "description": "Can manage system Telegram bot settings",
            "source": "core",
        },
        {
            "code": "streams_view",
            "description": "Can view Valkey streams status",
            "source": "core",
        },
        {
            "code": "streams_manage",
            "description": "Can manage Valkey streams and DLQ",
            "source": "core",
        },
        {
            "code": "admin_webapp_view",
            "description": "Can view admin webapp registry",
            "source": "core",
        },
        {
            "code": "employee_webapp_view",
            "description": "Can view employee WebApp constructor and role layouts",
            "source": "core",
        },
        {
            "code": "employee_webapp_manage",
            "description": "Can manage employee WebApp role layouts and custom sections",
            "source": "core",
        },
    ],
    "employee_webapp": {
        "sections": [
            {
                "key": "core.home",
                "title": "Главный экран",
                "name": "Главный экран",
                "description": "Стартовый экран сотрудника с кнопкой запуска QR-авторизации.",
                "icon": "home",
                "component_type": "core.home",
                "source": "core",
                "readonly": True,
                "required": True,
                "default_enabled": True,
                "default_order": 0,
                "preview_data": {
                    "primary_action": "qr_auth",
                    "primary_label": "Запустить авторизацию по QR",
                    "status": "QR scanner is in development"
                },
            },
            {
                "key": "core.sessions",
                "title": "Мои сессии",
                "name": "Мои сессии",
                "description": "Отдельные WebApp-сессии сотрудника без прав админского входа на сайт.",
                "icon": "clock",
                "component_type": "core.sessions",
                "source": "core",
                "readonly": True,
                "required": True,
                "default_enabled": True,
                "default_order": 1,
            },
            {
                "key": "core.notifications",
                "title": "Уведомления",
                "name": "Уведомления",
                "description": "Лента уведомлений сотрудника внутри WebApp.",
                "icon": "bell",
                "component_type": "core.notifications",
                "source": "core",
                "readonly": True,
                "required": True,
                "default_enabled": True,
                "default_order": 2,
            },
            {
                "key": "core.settings",
                "title": "Настройки",
                "name": "Настройки",
                "description": "Локальные настройки темы и расположения бургера в браузере сотрудника.",
                "icon": "settings",
                "component_type": "core.settings",
                "source": "core",
                "readonly": True,
                "required": True,
                "default_enabled": True,
                "default_order": 3,
            },
        ],
        "cards": [
            {
                "key": "core.home.qr_auth",
                "title": "QR авторизация",
                "name": "QR авторизация",
                "description": "Обязательная карточка запуска QR-авторизации. Удалять её нельзя.",
                "icon": "qr",
                "component_type": "core.card.qr_auth",
                "source": "core",
                "readonly": True,
                "required": True,
                "default_enabled": True,
                "default_order": 0,
                "target_sections": ["core.home"],
                "preview_data": {
                    "label": "Запустить авторизацию по QR",
                    "status": "QR scanner пока в разработке"
                },
            },
            {
                "key": "core.home.welcome",
                "title": "Приветствие",
                "name": "Приветствие",
                "description": "Короткая информационная карточка для главного экрана.",
                "icon": "home",
                "component_type": "core.card.info",
                "source": "core",
                "readonly": True,
                "required": False,
                "default_enabled": True,
                "default_order": 10,
                "target_sections": ["core.home", "*"],
                "preview_data": {
                    "title": "Добро пожаловать",
                    "text": "Рабочий WebApp сотрудника с ограниченными правами."
                },
            },
        ],
    },

    "public_constructor": {
        "ui": {},
        "nodes": [],
    },
    "models": [
        "app.models.core.alert_rule",
        "app.models.core.alert_channel",
        "app.models.core.telegram_account",
        "app.models.core.telegram_link_session",
        "app.models.core.telegram_bot_settings",
        "app.models.core.qr_login_session",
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
