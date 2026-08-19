import "./i18n";
import "./i18n_extra";
import { lazy } from "react";
import {
    Activity,
    Bell,
    Bot,
    Gauge,
    HardDrive,
    KeyRound,
    RadioTower,
    Shield,
    Smartphone,
    UserCircle,
    Users,
} from "lucide-react";

const AccountPage = lazy(() => import("./pages/AccountPage"));
const AlertsPage = lazy(() => import("./pages/AlertsPage"));
const EmployeeWebAppConstructorPage = lazy(() => import("./pages/EmployeeWebAppConstructorPage"));
const FlagsPage = lazy(() => import("./pages/FlagsPage"));
const RateLimitsPage = lazy(() => import("./pages/RateLimitsPage"));
const RolesPage = lazy(() => import("./pages/RolesPage"));
const SessionsPage = lazy(() => import("./pages/SessionsPage"));
const StreamsPage = lazy(() => import("./pages/StreamsPage"));
const StoragePage = lazy(() => import("./pages/StoragePage"));
const TelegramBotPage = lazy(() => import("./pages/TelegramBotPage"));
const UsersPage = lazy(() => import("./pages/UsersPage"));

const coreModule = {
    key: "core",
    title: "Ядро",
    icon: Shield,
    collapsedIcon: Shield,
    cache: {
        prefix: "core.",
        keys: {
            me: "core.me",
            roles: "core.roles",
            flags: "core.flags",
        },
    },
    routes: [
        {
            key: "account",
            path: "/account",
            navLabel: "Мой аккаунт",
            requiredFlag: null,
            component: AccountPage,
            icon: UserCircle,
        },
        {
            key: "users",
            path: "/users",
            navLabel: "Пользователи",
            requiredFlag: "users_view",
            component: UsersPage,
            icon: Users,
        },
        {
            key: "roles",
            path: "/roles",
            navLabel: "Роли",
            requiredFlag: "roles_view",
            component: RolesPage,
            icon: Shield,
        },
        {
            key: "flags",
            path: "/flags",
            navLabel: "Флаги",
            requiredFlag: "flags_view",
            component: FlagsPage,
            icon: KeyRound,
        },
        {
            key: "sessions",
            path: "/sessions",
            navLabel: "Сессии",
            requiredFlag: "sessions_view",
            component: SessionsPage,
            icon: Activity,
        },
        {
            key: "rate-limits",
            path: "/rate-limits",
            navLabel: "Rate limits",
            requiredFlag: "rate_limits_view",
            component: RateLimitsPage,
            icon: Gauge,
        },
        {
            key: "alerts",
            path: "/alerts",
            navLabel: "Alerts",
            requiredFlag: "alerts_manage",
            component: AlertsPage,
            icon: Bell,
        },
        {
            key: "telegram-bot",
            path: "/telegram-bot",
            navLabel: "System Telegram Bot",
            requiredFlag: "telegram_bot_manage",
            component: TelegramBotPage,
            icon: Bot,
        },
        {
            key: "streams",
            path: "/streams",
            navLabel: "Streams",
            requiredFlag: "streams_view",
            component: StreamsPage,
            icon: RadioTower,
        },
        {
            key: "employee-webapp-constructor",
            path: "/employee-webapp-constructor",
            navLabel: "Employee WebApp",
            requiredFlag: "employee_webapp_view",
            component: EmployeeWebAppConstructorPage,
            icon: Smartphone,
        },
        {
            key: "storage",
            path: "/storage",
            navLabel: "Хранилище",
            requiredFlag: "storage_manage",
            component: StoragePage,
            icon: HardDrive,
        },
    ],
};

export default coreModule;