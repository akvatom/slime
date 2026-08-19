"""Core model imports.

Optional module models are imported through app.modules.models_registry based on
SLIME_ENABLED_MODULES. Keep this file limited to kernel/core models so production
bundles can remove optional modules like constructor or transport_telegram.
"""

from app.models.core.user import User
from app.models.core.role import Role
from app.models.core.flag import Flag
from app.models.core.role_flag import RoleFlag
from app.models.core.rate_limit_whitelist import RateLimitWhitelist
from app.models.core.credential import Credential
from app.models.core.employee_webapp_custom_section import EmployeeWebAppCustomSection
from app.models.core.employee_webapp_role_layout import EmployeeWebAppRoleLayout
from app.models.core.employee_webapp_session import EmployeeWebAppSession
from app.models.core.file_storage import CoreFile
from app.models.core.alert_rule import AlertRule
from app.models.core.alert_channel import AlertChannel
from app.models.core.telegram_account import TelegramAccount
from app.models.core.telegram_link_session import TelegramLinkSession
from app.models.core.telegram_bot_settings import TelegramBotSettings
from app.models.core.qr_login_session import QrLoginSession
from app.models.core.user_security_settings import UserSecuritySettings
from app.models.core.trusted_device import TrustedDevice

from app.models.core.storage_profile import CoreStorageProfile
