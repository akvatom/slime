import React, { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../../../app/i18n";
import "../styles/employee-webapp.css";
import {
    Activity,
    ArrowRightLeft,
    Bell,
    Clock3,
    Home,
    Menu,
    PieChart,
    QrCode,
    Settings,
    Smartphone,
    X,
} from "lucide-react";

import Button from "../../../shared/ui/Button";
import Select from "../../../shared/ui/Select";
import LoadingLogo from "../../../shared/ui/LoadingLogo";
import { loadEnabledModules } from "../../registry";
import {
    approveEmployeeQrLoginRequest,
    authEmployeeWebAppTelegramRequest,
    getEmployeeWebAppRuntimeBootstrapRequest,
    updateEmployeeWebAppLanguageRequest,
} from "../api";

const SETTINGS_KEY = "slime_employee_webapp_settings";
const DEVICE_TOKEN_KEY = "slime_employee_webapp_device_token";
const LEGACY_TOKEN_KEY = "slime_employee_webapp_token";
const CORE_QUICK_KEYS = [
    "core.home",
    "core.sessions",
    "core.notifications",
    "core.settings",
];
const QR_CARD_KEY = "core.home.qr_auth";

const DEFAULT_RUNTIME_SETTINGS = {
    burgerPosition: "right",
};

function ensureTelegramWebAppScript() {
    if (window.Telegram?.WebApp) {
        return Promise.resolve(window.Telegram.WebApp);
    }

    const existing = document.querySelector('script[data-slime-telegram-webapp="true"]');

    if (existing) {
        return new Promise((resolve, reject) => {
            existing.addEventListener("load", () => resolve(window.Telegram?.WebApp || null), { once: true });
            existing.addEventListener("error", () => reject(new Error("Не удалось загрузить Telegram WebApp SDK.")), { once: true });
        });
    }

    return new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://telegram.org/js/telegram-web-app.js?62";
        script.async = true;
        script.dataset.slimeTelegramWebapp = "true";
        script.onload = () => resolve(window.Telegram?.WebApp || null);
        script.onerror = () => reject(new Error("Не удалось загрузить Telegram WebApp SDK."));
        document.head.appendChild(script);
    });
}

const SITE_ACCENT_COLORS = [
    "#2563eb",
    "#0ea5e9",
    "#10b981",
    "#84cc16",
    "#7c3aed",
    "#ec4899",
    "#f43f5e",
    "#f97316",
    "#f59e0b",
    "#dc2626",
    "#06b6d4",
    "#14b8a6",
];

function readStoredSettings() {
    try {
        const raw = localStorage.getItem(SETTINGS_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}


const iconMap = {
    home: Home,
    clock: Clock3,
    bell: Bell,
    settings: Settings,
    qr: QrCode,
    chart: PieChart,
    pie: PieChart,
    activity: Activity,
    replace: ArrowRightLeft,
    menu: Menu,
};

function readSettings() {
    const stored = readStoredSettings() || {};

    return {
        ...DEFAULT_RUNTIME_SETTINGS,
        burgerPosition: stored.burgerPosition === "left" ? "left" : "right",
    };
}

function writeSettings(next) {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
}

function parseHexColor(value) {
    if (!value || typeof value !== "string") return null;

    const hex = value.replace("#", "").trim();

    if (![3, 6].includes(hex.length)) return null;

    const normalized = hex.length === 3
        ? hex.split("").map((char) => `${char}${char}`).join("")
        : hex;

    const number = Number.parseInt(normalized, 16);

    if (Number.isNaN(number)) return null;

    return {
        r: (number >> 16) & 255,
        g: (number >> 8) & 255,
        b: number & 255,
    };
}

function luminance(color) {
    if (!color) return 1;
    return (0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b) / 255;
}

function colorDistance(left, right) {
    if (!left || !right) return Number.POSITIVE_INFINITY;

    return Math.sqrt(
        ((left.r - right.r) ** 2)
        + ((left.g - right.g) ** 2)
        + ((left.b - right.b) ** 2),
    );
}

function closestSiteAccent(sourceHex, fallbackHex) {
    const source = parseHexColor(sourceHex);

    if (!source) return fallbackHex || SITE_ACCENT_COLORS[2];

    return SITE_ACCENT_COLORS.reduce((best, candidate) => {
        const distance = colorDistance(source, parseHexColor(candidate));
        return distance < best.distance ? { color: candidate, distance } : best;
    }, { color: fallbackHex || SITE_ACCENT_COLORS[2], distance: Number.POSITIVE_INFINITY }).color;
}




function secureStorageMethod(method, key, value = undefined) {
    const tg = window.Telegram?.WebApp;
    const storage = tg?.SecureStorage;

    return new Promise((resolve, reject) => {
        if (!storage || typeof storage[method] !== "function") {
            reject(new Error("Telegram SecureStorage is not available"));
            return;
        }

        const callback = (error, result, canRestore) => {
            if (error) {
                reject(error instanceof Error ? error : new Error(String(error)));
                return;
            }

            resolve({ value: result ?? null, canRestore: Boolean(canRestore) });
        };

        if (value === undefined) {
            storage[method](key, callback);
        } else {
            storage[method](key, value, callback);
        }
    });
}

async function getSecureDeviceToken() {
    const result = await secureStorageMethod("getItem", DEVICE_TOKEN_KEY);
    return result.value || "";
}

async function setSecureDeviceToken(token) {
    await secureStorageMethod("setItem", DEVICE_TOKEN_KEY, token);
}

function clearSecureStorageAll() {
    const tg = window.Telegram?.WebApp;
    const storage = tg?.SecureStorage;

    return new Promise((resolve, reject) => {
        if (!storage || typeof storage.clear !== "function") {
            resolve(false);
            return;
        }

        storage.clear((error, removed) => {
            if (error) {
                reject(error instanceof Error ? error : new Error(String(error)));
                return;
            }

            resolve(Boolean(removed));
        });
    });
}

async function removeSecureDeviceToken() {
    const errors = [];
    let touchedSecureStorage = false;

    try {
        await secureStorageMethod("removeItem", DEVICE_TOKEN_KEY);
        touchedSecureStorage = true;
    } catch (err) {
        errors.push(err?.message || String(err));
    }

    // Some Telegram clients can keep returning a stale value right after removeItem.
    // Overwrite the key with an empty value so the next auth request is forced to bind a new device token.
    try {
        await secureStorageMethod("setItem", DEVICE_TOKEN_KEY, "");
        touchedSecureStorage = true;
    } catch (err) {
        errors.push(err?.message || String(err));
    }

    // Bot API 9.0 also provides SecureStorage.clear(). Use it as a final cleanup pass.
    try {
        await clearSecureStorageAll();
        touchedSecureStorage = true;
    } catch (err) {
        errors.push(err?.message || String(err));
    }

    try {
        localStorage.removeItem(LEGACY_TOKEN_KEY);
        localStorage.removeItem(DEVICE_TOKEN_KEY);
    } catch {
        // no-op
    }

    if (!touchedSecureStorage && errors.length) {
        throw new Error(errors[0]);
    }
}

function getTelegramWebAppOrNull() {
    return window.Telegram?.WebApp || null;
}

function isTelegramWebAppReadyForAuth() {
    const tg = getTelegramWebAppOrNull();
    return Boolean(tg?.initData);
}

function hasTelegramSecureStorage() {
    const tg = getTelegramWebAppOrNull();
    return Boolean(tg?.SecureStorage && typeof tg.SecureStorage.getItem === "function");
}

function collectTelegramWebAppMetadata(extra = {}) {
    const tg = window.Telegram?.WebApp;

    return {
        platform: tg?.platform || null,
        version: tg?.version || null,
        color_scheme: tg?.colorScheme || null,
        theme_params: tg?.themeParams || {},
        viewport_height: tg?.viewportHeight || null,
        viewport_stable_height: tg?.viewportStableHeight || null,
        is_expanded: tg?.isExpanded ?? null,
        init_data_user: tg?.initDataUnsafe?.user || null,
        init_data_chat: tg?.initDataUnsafe?.chat || null,
        user_agent: navigator.userAgent,
        language: navigator.language,
        languages: navigator.languages || [],
        screen: {
            width: window.screen?.width || null,
            height: window.screen?.height || null,
            pixel_ratio: window.devicePixelRatio || null,
        },
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || null,
        url: window.location.href,
        ...extra,
    };
}

function requestGeo() {
    return new Promise((resolve) => {
        if (!navigator.geolocation) {
            resolve(null);
            return;
        }

        navigator.geolocation.getCurrentPosition(
            (position) => resolve({
                latitude: position.coords.latitude,
                longitude: position.coords.longitude,
                accuracy: position.coords.accuracy,
                altitude: position.coords.altitude,
                altitude_accuracy: position.coords.altitudeAccuracy,
                heading: position.coords.heading,
                speed: position.coords.speed,
                timestamp: position.timestamp,
            }),
            (error) => resolve({
                error: error.message,
                code: error.code,
            }),
            {
                enableHighAccuracy: true,
                timeout: 8000,
                maximumAge: 15000,
            },
        );
    });
}

function isGeoRequiredError(error) {
    return String(error?.message || "")
        .toLowerCase()
        .includes("geolocation is required");
}


function telegramCallback(method, ...args) {
    return new Promise((resolve) => {
        try {
            method(...args, (...callbackArgs) => resolve(callbackArgs));
        } catch (err) {
            resolve([false, null, err]);
        }
    });
}

async function requestBiometricConfirmation(reason = "Подтверди QR-вход в Slime") {
    const tg = window.Telegram?.WebApp;
    const manager = tg?.BiometricManager;

    if (!manager || typeof manager.init !== "function") {
        return { ok: false, message: "Биометрия недоступна в этом Telegram клиенте." };
    }

    if (!manager.isInited) {
        await telegramCallback(manager.init.bind(manager));
    }

    if (!manager.isBiometricAvailable) {
        return { ok: false, message: "На устройстве нет доступной биометрии Telegram." };
    }

    if (!manager.isAccessGranted) {
        if (typeof manager.requestAccess !== "function") {
            return { ok: false, message: "Telegram не дал доступ к биометрии." };
        }

        const [granted] = await telegramCallback(
            manager.requestAccess.bind(manager),
            { reason: "Slime использует биометрию для подтверждения QR-входа." },
        );

        if (!granted) {
            return { ok: false, message: "Биометрия не подтверждена: доступ не выдан." };
        }
    }

    if (!manager.isBiometricTokenSaved && typeof manager.updateBiometricToken === "function") {
        const markerToken = `slime_qr_auth_${Date.now()}_${Math.random().toString(36).slice(2)}`;
        const [saved] = await telegramCallback(manager.updateBiometricToken.bind(manager), markerToken);

        if (!saved) {
            return { ok: false, message: "Не удалось подготовить biometric-token Telegram." };
        }
    }

    if (typeof manager.authenticate !== "function") {
        return { ok: false, message: "Telegram BiometricManager не поддерживает authenticate." };
    }

    const [authenticated] = await telegramCallback(
        manager.authenticate.bind(manager),
        { reason },
    );

    if (!authenticated) {
        return { ok: false, message: "QR-вход отменён: биометрия не подтверждена." };
    }

    return {
        ok: true,
        biometric_type: manager.biometricType || null,
        device_id: manager.deviceId || null,
    };
}

function extractQrCodeFromValue(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";

    try {
        const url = new URL(raw);
        return url.searchParams.get("qr") || url.searchParams.get("code") || raw;
    } catch {
        return raw;
    }
}

function applyTelegramTheme() {
    const tg = window.Telegram?.WebApp;
    const params = tg?.themeParams || {};
    const computedRoot = getComputedStyle(document.documentElement);
    const siteAccent = computedRoot.getPropertyValue("--accent").trim() || SITE_ACCENT_COLORS[2];
    const siteBg = computedRoot.getPropertyValue("--bg").trim() || "#101827";
    const siteText = computedRoot.getPropertyValue("--text").trim() || "#f8fafc";

    const telegramBg = params.bg_color || params.secondary_bg_color || siteBg || "#101827";
    const telegramText = params.text_color || siteText || "#f8fafc";
    const telegramAccent = params.button_color || params.link_color || siteAccent;
    const accent = telegramAccent || siteAccent;

    const mode = tg?.colorScheme === "light" || luminance(parseHexColor(telegramBg)) >= 0.5 ? "light" : "dark";
    const root = document.documentElement;

    const setRuntimeColor = (name, value) => {
        root.style.setProperty(name, value);
        root.style.setProperty(`${name}-runtime`, value);
    };

    if (mode === "light") {
        setRuntimeColor("--employee-webapp-bg", params.bg_color || "#f6f7fb");
        setRuntimeColor("--employee-webapp-card", params.section_bg_color || params.secondary_bg_color || "#ffffff");
        setRuntimeColor("--employee-webapp-text", params.text_color || "#111827");
        setRuntimeColor("--employee-webapp-muted", params.hint_color || "#6b7280");
    } else {
        setRuntimeColor("--employee-webapp-bg", telegramBg);
        setRuntimeColor(
            "--employee-webapp-card",
            params.section_bg_color || params.secondary_bg_color || (luminance(parseHexColor(telegramBg)) < 0.5 ? "#172033" : "#ffffff"),
        );
        setRuntimeColor("--employee-webapp-text", telegramText);
        setRuntimeColor("--employee-webapp-muted", params.hint_color || "#9ca3af");
    }

    setRuntimeColor("--employee-webapp-accent", accent);
    setRuntimeColor("--employee-webapp-button-text", params.button_text_color || "#ffffff");
    setRuntimeColor("--employee-webapp-link", params.link_color || accent);
    setRuntimeColor("--employee-webapp-danger", params.destructive_text_color || "#ef4444");
    tg?.ready?.();
    tg?.expand?.();
}


function getIcon(item, size = 22) {
    const Icon = iconMap[item?.icon] || Smartphone;
    return <Icon size={size} />;
}

function getTitle(item) {
    return item?.title || item?.name || item?.key || "Раздел";
}

function getSectionCards(section) {
    const cards = [...(section?.cards || [])]
        .filter((card) => card.enabled !== false)
        .sort((a, b) => (a.order ?? 1000) - (b.order ?? 1000));

    if (section?.key === "core.home" && !cards.some((card) => card.key === QR_CARD_KEY)) {
        cards.unshift({
            key: QR_CARD_KEY,
            title: "QR авторизация",
            icon: "qr",
            component_type: "core.card.qr_auth",
            required: true,
            content_json: {
                label: "Запустить авторизацию по QR",
                status: "Откроет Telegram QR scanner и подтвердит вход после биометрии.",
            },
        });
    }

    return cards;
}

function EmployeeCard({ card, onQrClick, qrStatus = "", isQrAuthorizing = false, cardRenderers = {}, employeeToken = "", webappUser = null, previewMode = false, onEmployeeLogout }) {
    const content = card.content_json || card.preview_data || {};
    const componentType = card.component_type || "custom.card";

    const ModuleRenderer = cardRenderers?.[componentType];

    if (ModuleRenderer) {
        return <ModuleRenderer card={card} employeeToken={employeeToken} webappUser={webappUser} previewMode={previewMode} onEmployeeLogout={onEmployeeLogout} />;
    }

    if (componentType === "core.card.qr_auth" || card.key === QR_CARD_KEY) {
        const fallbackStatus = content.status?.includes?.("разработке")
            ? "Telegram QR scanner готов к авторизации."
            : content.status;
        const visibleStatus = qrStatus
            || (isQrAuthorizing ? "Ожидаю Telegram QR scanner..." : fallbackStatus);

        return (
            <div className="ewa-card ewa-card-qr">
                <div className="ewa-card-title-row">
                    <div className="ewa-section-icon">{getIcon(card)}</div>
                    <div>
                        <h3>{getTitle(card)}</h3>
                        <p>{card.description || "Запуск отдельного QR-контура авторизации сотрудника."}</p>
                    </div>
                </div>
                <Button onClick={onQrClick}>
                    <QrCode size={18} />
                    {content.label || "Запустить авторизацию по QR"}
                </Button>
                {visibleStatus && <div className="ewa-inline-status ewa-qr-status">{visibleStatus}</div>}
            </div>
        );
    }

    if (componentType.includes("analytics") || componentType.includes("pie") || card.icon === "pie") {
        return (
            <div className="ewa-card ewa-analytics-card">
                <div className="ewa-pie-circle">
                    <PieChart size={66} />
                </div>
                <div>
                    <b>{content.label || getTitle(card)}</b>
                    <strong>{content.value ?? 0}%</strong>
                    {card.description && <span>{card.description}</span>}
                </div>
            </div>
        );
    }

    if (componentType === "core.card.info") {
        return (
            <div className="ewa-card">
                <div className="ewa-card-title-row">
                    <div className="ewa-section-icon">{getIcon(card)}</div>
                    <div>
                        <h3>{content.title || getTitle(card)}</h3>
                        <p>{content.text || card.description || card.key}</p>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="ewa-card">
            <div className="ewa-card-title-row">
                <div className="ewa-section-icon">{getIcon(card)}</div>
                <div>
                    <h3>{getTitle(card)}</h3>
                    <p>{card.description || card.key}</p>
                </div>
            </div>
            <pre className="ewa-json-card">{JSON.stringify(content, null, 2)}</pre>
        </div>
    );
}

function CardStack({ section, onQrClick, qrStatus = "", isQrAuthorizing = false, cardRenderers = {}, employeeToken = "", webappUser = null, previewMode = false, onEmployeeLogout }) {
    const cards = getSectionCards(section);

    if (!cards.length) {
        return null;
    }

    return (
        <div className="ewa-card-stack">
            {cards.map((card) => (
                <EmployeeCard key={card.key} card={card} onQrClick={onQrClick} qrStatus={qrStatus} isQrAuthorizing={isQrAuthorizing} cardRenderers={cardRenderers} employeeToken={employeeToken} webappUser={webappUser} previewMode={previewMode} onEmployeeLogout={onEmployeeLogout} />
            ))}
        </div>
    );
}

function CoreHomeSection({ section, employeeToken, webappUser, previewMode = false, cardRenderers = {}, onEmployeeLogout }) {
    const [status, setStatus] = useState("");
    const [isAuthorizing, setIsAuthorizing] = useState(false);

    async function approveQrCode(rawValue, scanMethod = "telegram_scan_qr_popup", biometric = null) {
        if (!employeeToken) {
            setStatus("Открой этот экран из Telegram WebApp после привязки аккаунта.");
            return;
        }

        const code = extractQrCodeFromValue(rawValue);
        if (!code) {
            setStatus("QR не содержит код авторизации.");
            return;
        }

        setStatus("QR считан. Запрашиваю геопозицию и подтверждаю вход...");

        const geo = await requestGeo();
        const metadata = collectTelegramWebAppMetadata({
            qr_scan_method: scanMethod,
            qr_raw_value: rawValue,
            biometric: biometric || null,
        });

        try {
            await approveEmployeeQrLoginRequest(code.trim(), employeeToken, metadata, geo);
            setStatus("QR login подтверждён. Вернись на страницу входа.");
        } catch (err) {
            setStatus(err.message || "Не удалось подтвердить QR");
        }
    }

    async function startTelegramQrAuthorization() {
        if (previewMode) {
            setStatus("Preview mode: Telegram QR scanner отключён, layout можно проверить без initData.");
            return;
        }

        if (!employeeToken) {
            setStatus("Открой этот экран из Telegram WebApp после привязки аккаунта.");
            return;
        }

        const tg = window.Telegram?.WebApp;
        if (typeof tg?.showScanQrPopup !== "function") {
            setStatus("Telegram QR scanner недоступен в этом клиенте. Обнови Telegram или открой WebApp с другого устройства.");
            return;
        }

        setIsAuthorizing(true);
        setStatus("Подтверди QR-вход биометрией...");

        const biometric = await requestBiometricConfirmation("Подтверди QR-вход в Slime");
        if (!biometric.ok) {
            setIsAuthorizing(false);
            setStatus(biometric.message || "Биометрия не подтверждена.");
            return;
        }

        setStatus("Открываю Telegram QR scanner...");

        try {
            const handleScannerClosed = () => {
                setIsAuthorizing(false);
                setStatus("Telegram QR scanner закрыт.");
                tg.offEvent?.("scanQrPopupClosed", handleScannerClosed);
            };

            tg.onEvent?.("scanQrPopupClosed", handleScannerClosed);
            tg.showScanQrPopup({ text: "Сканируй QR-код со страницы входа Slime" }, (text) => {
                if (text) {
                    tg.offEvent?.("scanQrPopupClosed", handleScannerClosed);
                    tg.closeScanQrPopup?.();
                    setIsAuthorizing(false);
                    approveQrCode(text, "telegram_scan_qr_popup", biometric);
                    return true;
                }
                return false;
            });
        } catch (err) {
            setIsAuthorizing(false);
            setStatus(err.message || "Не удалось открыть Telegram QR scanner.");
        }
    }

    return (
        <div className="ewa-section-card ewa-section-scroll">
            <div className="ewa-section-hero">
                <QrCode size={44} />
                <div>
                    <h2>Главный экран</h2>
                    <p>Здесь живёт обязательная QR-авторизация и дополнительные карточки для сотрудника.</p>
                    {webappUser && <span className="ewa-auth-chip">@{webappUser.username || webappUser.telegram_user_id}</span>}
                </div>
            </div>
            <CardStack
                section={section}
                onQrClick={startTelegramQrAuthorization}
                qrStatus={status}
                isQrAuthorizing={isAuthorizing}
                cardRenderers={cardRenderers}
                employeeToken={employeeToken}
                webappUser={webappUser}
                previewMode={previewMode}
                onEmployeeLogout={onEmployeeLogout}
            />
        </div>
    );
}

function CoreSessionsSection() {
    return (
        <div className="ewa-section-card ewa-section-scroll">
            <h2>Мои сессии</h2>
            <p>Здесь будут отображаться только Employee WebApp-сессии, выданные через отдельный QR-контур.</p>
            <div className="ewa-session-list">
                <div>
                    <b>Текущий WebApp</b>
                    <span>preview / ограниченная область</span>
                </div>
                <div>
                    <b>Админский сайт</b>
                    <span>не доступен из WebApp-токена</span>
                </div>
            </div>
        </div>
    );
}

function CoreNotificationsSection() {
    return (
        <div className="ewa-section-card ewa-section-scroll">
            <h2>Уведомления</h2>
            <p>Лента уведомлений сотрудника будет читать только safe WebApp endpoints.</p>
            <div className="ewa-notice">Новых уведомлений пока нет</div>
        </div>
    );
}

function SettingsSection({ settings, onChange }) {
    function update(partial) {
        const next = { ...settings, ...partial };
        writeSettings(next);
        onChange(next);
    }


    return (
        <div className="ewa-section-card ewa-section-scroll">
            <h2>Настройки</h2>
            <p>Эти настройки хранятся только в памяти браузера сотрудника.</p>

            <label className="ewa-setting-row">
                <span>Положение бургера</span>
                <Select
                    className="ewa-setting-select"
                    value={settings.burgerPosition}
                    onChange={(nextValue) => update({ burgerPosition: nextValue })}
                    options={[
                        { value: "right", label: "Справа" },
                        { value: "left", label: "Слева" },
                    ]}
                />
            </label>

        </div>
    );
}

function CustomSection({ section, cardRenderers = {}, employeeToken = "", webappUser = null, previewMode = false, onEmployeeLogout }) {
    const content = section.content_json || section.preview_data || {};
    const hasCards = getSectionCards(section).length > 0;

    return (
        <div className="ewa-section-card ewa-section-scroll">
            <div className="ewa-section-title-row">
                <div className="ewa-section-icon">{getIcon(section)}</div>
                <div>
                    <h2>{getTitle(section)}</h2>
                    <p>{section.description || section.key}</p>
                </div>
            </div>

            {hasCards ? (
                <CardStack section={section} onQrClick={() => {}} cardRenderers={cardRenderers} employeeToken={employeeToken} webappUser={webappUser} previewMode={previewMode} onEmployeeLogout={onEmployeeLogout} />
            ) : section.component_type?.includes("analytics") || section.component_type?.includes("pie") || section.icon === "pie" ? (
                <div className="ewa-analytics-card">
                    <div className="ewa-pie-circle">
                        <PieChart size={66} />
                    </div>
                    <div>
                        <b>{content.label || "Показатель"}</b>
                        <strong>{content.value ?? 0}%</strong>
                    </div>
                </div>
            ) : (
                <pre className="ewa-json-card">{JSON.stringify(content, null, 2)}</pre>
            )}
        </div>
    );
}

function renderSection(section, settings, setSettings, employeeToken, webappUser, previewMode = false, cardRenderers = {}, onEmployeeLogout = null) {
    switch (section.component_type) {
        case "core.home":
            return <CoreHomeSection section={section} employeeToken={employeeToken} webappUser={webappUser} previewMode={previewMode} cardRenderers={cardRenderers} onEmployeeLogout={onEmployeeLogout} />;
        case "core.sessions":
            return <CoreSessionsSection />;
        case "core.notifications":
            return <CoreNotificationsSection />;
        case "core.settings":
            return <SettingsSection settings={settings} onChange={setSettings} />;
        default:
            return <CustomSection section={section} cardRenderers={cardRenderers} employeeToken={employeeToken} webappUser={webappUser} previewMode={previewMode} onEmployeeLogout={onEmployeeLogout} />;
    }
}

export default function EmployeeWebAppRuntimePage() {
    const { language, setLanguage, supportedLanguages } = useI18n();
    const [bootstrap, setBootstrap] = useState({ sections: [], security: {}, theme: {} });
    const [settings, setSettings] = useState(readSettings);
    const [activeKey, setActiveKey] = useState("core.home");
    const [quickOpen, setQuickOpen] = useState(false);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [hoverKey, setHoverKey] = useState(null);
    const [error, setError] = useState("");
    const [authState, setAuthState] = useState("checking");
    const [authMessage, setAuthMessage] = useState("Проверяю Telegram WebApp initData и устройство...");
    const [canClearSecureStorage, setCanClearSecureStorage] = useState(false);
    const [secureStorageStatus, setSecureStorageStatus] = useState("");
    const [employeeToken, setEmployeeToken] = useState("");
    const [webappUser, setWebappUser] = useState(null);
    const [moduleCardRenderers, setModuleCardRenderers] = useState({});
    const holdTimerRef = useRef(null);
    const longPressRef = useRef(false);
    const ignoreStoredDeviceTokenOnceRef = useRef(false);
    const qrCodeFromQueryRef = useRef(new URLSearchParams(window.location.search).get("qr") || "");
    const previewMode = new URLSearchParams(window.location.search).get("preview") === "1";

    useEffect(() => {
        if (!qrCodeFromQueryRef.current) return;

        const url = new URL(window.location.href);
        url.searchParams.delete("qr");
        const nextUrl = `${url.pathname}${url.search}${url.hash}`;
        window.history.replaceState(window.history.state, "", nextUrl);
    }, []);

    const sections = bootstrap.sections || [];
    const quickSections = useMemo(() => {
        const byKey = Object.fromEntries(sections.map((section) => [section.key, section]));
        return CORE_QUICK_KEYS.map((key) => byKey[key]).filter(Boolean).slice(0, 4);
    }, [sections]);

    const activeSection = useMemo(() => {
        return sections.find((section) => section.key === activeKey) || sections[0];
    }, [sections, activeKey]);

    useEffect(() => {
        let cancelled = false;
        async function loadEmployeeModuleRenderers() {
            try {
                const modules = await loadEnabledModules();
                const renderers = {};
                for (const module of modules) {
                    Object.assign(renderers, module?.employeeWebApp?.cardRenderers || {});
                    for (const loadStyle of module?.styles || []) {
                        if (typeof loadStyle === "function") await loadStyle();
                    }
                }
                if (!cancelled) setModuleCardRenderers(renderers);
            } catch (err) {
                if (!cancelled) console.warn("Employee WebApp module renderer load failed", err);
            }
        }
        loadEmployeeModuleRenderers();
        return () => { cancelled = true; };
    }, []);

    useEffect(() => {
        let cancelled = false;

        async function bootTelegramWebApp() {
            if (previewMode) {
                setAuthState("ready");
                setAuthMessage("");
                return;
            }

            setAuthMessage("Загружаю Telegram WebApp SDK...");

            try {
                await ensureTelegramWebAppScript();
            } catch (err) {
                if (cancelled) return;
                setAuthState("blocked");
                setAuthMessage(err.message || "Telegram WebApp SDK не загрузился.");
                setError(err.message || "Telegram WebApp SDK load failed");
                return;
            }

            if (!cancelled) {
                await authenticateTelegramWebApp();
                applyTelegramTheme();
            }
        }

        bootTelegramWebApp();

        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        if (previewMode) {
            applyTelegramTheme();
            return undefined;
        }

        let cancelled = false;
        let tg = null;
        const syncTheme = () => applyTelegramTheme();

        async function attachThemeEvents() {
            try {
                await ensureTelegramWebAppScript();
            } catch {
                return;
            }

            if (cancelled) return;
            tg = getTelegramWebAppOrNull();
            syncTheme();
            tg?.onEvent?.("themeChanged", syncTheme);
            tg?.onEvent?.("viewportChanged", syncTheme);
        }

        attachThemeEvents();

        return () => {
            cancelled = true;
            tg?.offEvent?.("themeChanged", syncTheme);
            tg?.offEvent?.("viewportChanged", syncTheme);
        };
    }, []);

    useEffect(() => {
        if (authState === "ready") {
            loadBootstrap();
        }
    }, [authState]);

    useEffect(() => {
        async function approveCodeFromQuery() {
            const code = qrCodeFromQueryRef.current;

            if (!code || !employeeToken) {
                return;
            }

            try {
                const biometric = await requestBiometricConfirmation("Подтверди QR-вход в Slime");
                if (!biometric.ok) {
                    setError(biometric.message || "Биометрия не подтверждена.");
                    return;
                }
                const metadata = collectTelegramWebAppMetadata({ qr_scan_method: "query_param", biometric });
                const geo = await requestGeo();
                await approveEmployeeQrLoginRequest(code, employeeToken, metadata, geo);
                setError("QR login подтверждён. Можно вернуться на страницу входа.");
            } catch (err) {
                setError(err.message || "Не удалось подтвердить QR");
            }
        }

        approveCodeFromQuery();
    }, [employeeToken]);


    async function authenticateTelegramWebApp(options = {}) {
        const ignoreStoredDeviceToken = Boolean(options.ignoreStoredDeviceToken || ignoreStoredDeviceTokenOnceRef.current);
        ignoreStoredDeviceTokenOnceRef.current = false;

        setCanClearSecureStorage(false);
        setSecureStorageStatus("");

        const tg = getTelegramWebAppOrNull();
        tg?.ready?.();
        tg?.expand?.();

        if (!isTelegramWebAppReadyForAuth()) {
            setAuthState("blocked");
            setAuthMessage("Открой этот экран именно из Telegram Mini App. Без initData WebApp не запускается.");
            setError("Telegram WebApp initData отсутствует.");
            return;
        }

        if (!hasTelegramSecureStorage()) {
            setAuthState("blocked");
            setAuthMessage("Текущий Telegram клиент не поддерживает SecureStorage. Обнови Telegram и открой WebApp снова.");
            setError("SecureStorage недоступен, device-token хранить нельзя.");
            return;
        }

        setAuthState("checking");
        setAuthMessage("Проверяю Telegram initData и device-token...");

        let storedDeviceToken = "";

        if (!ignoreStoredDeviceToken) {
            try {
                storedDeviceToken = await getSecureDeviceToken();
            } catch (err) {
                setAuthState("blocked");
                setAuthMessage("Не удалось прочитать SecureStorage. QR WebApp закрыт до исправления хранилища.");
                setError(err.message || "SecureStorage read failed");
                return;
            }
        }

        try {
            const metadata = collectTelegramWebAppMetadata({
                auth_stage: storedDeviceToken ? "device_validation" : "first_device_binding",
                secure_storage: "telegram_secure_storage",
                has_device_token: Boolean(storedDeviceToken),
                ignored_stored_device_token: ignoreStoredDeviceToken,
            });

            let result;

            try {
                result = await authEmployeeWebAppTelegramRequest(
                    tg.initData,
                    storedDeviceToken || null,
                    metadata,
                    null,
                );
            } catch (err) {
                if (!isGeoRequiredError(err)) {
                    throw err;
                }

                setAuthMessage("Эта роль требует геопозицию. Запрашиваю геометку...");
                const geo = await requestGeo();
                result = await authEmployeeWebAppTelegramRequest(
                    tg.initData,
                    storedDeviceToken || null,
                    {
                        ...metadata,
                        geo_prompt_reason: "role_geo_required",
                    },
                    geo,
                );
            }

            if (!storedDeviceToken || result.token !== storedDeviceToken) {
                await setSecureDeviceToken(result.token);
            }

            setEmployeeToken(result.token);
            setWebappUser(result.user || null);
            if (result.user?.language) {
                await setLanguage(result.user.language, { persistRemote: false });
            }
            setAuthState("ready");
            setAuthMessage("");
        } catch (err) {
            if (storedDeviceToken) {
                setCanClearSecureStorage(true);
                setAuthMessage("Device-token неверный или отозван. Очисти локальный SecureStorage token на этом устройстве и запусти проверку заново.");
            } else {
                setAuthMessage("Не удалось привязать это устройство. Проверь, что Telegram аккаунт уже привязан в Slime.");
            }

            setAuthState("blocked");
            setError(err.message || "Telegram WebApp auth failed");
        }
    }

    async function clearSecureStorageAndRetry() {
        setSecureStorageStatus("Очищаю Telegram SecureStorage...");

        try {
            await removeSecureDeviceToken();
            setEmployeeToken("");
            setWebappUser(null);
            setCanClearSecureStorage(false);
            setError("");
            setAuthState("checking");
            setAuthMessage("SecureStorage очищен. Выпускаю новый device-token для этого устройства...");
            setSecureStorageStatus("SecureStorage очищен. Старый token больше не будет отправлен на backend.");
            ignoreStoredDeviceTokenOnceRef.current = true;
            await authenticateTelegramWebApp({ ignoreStoredDeviceToken: true });
        } catch (err) {
            setAuthState("blocked");
            setCanClearSecureStorage(true);
            setSecureStorageStatus(err.message || "Не удалось очистить SecureStorage.");
        }
    }

    async function loadBootstrap() {
        setError("");

        try {
            const params = new URLSearchParams(window.location.search);
            const roleId = previewMode
                ? params.get("role_id") || null
                : webappUser?.role_id || params.get("role_id") || null;
            const data = await getEmployeeWebAppRuntimeBootstrapRequest(roleId, previewMode, employeeToken);
            setBootstrap(data);

            if (!readStoredSettings()) {
                const inheritedSettings = { ...DEFAULT_RUNTIME_SETTINGS };
                setSettings(inheritedSettings);
                applyTelegramTheme(inheritedSettings);
            }

            if (data.sections?.some((section) => section.key === "core.home")) {
                setActiveKey("core.home");
            } else if (data.sections?.[0]?.key) {
                setActiveKey(data.sections[0].key);
            }
        } catch (err) {
            setError(err.message || "Ошибка загрузки WebApp");
        }
    }

    function getSectionKeyFromPointer(event) {
        const element = document.elementFromPoint(event.clientX, event.clientY);
        const target = element?.closest?.("[data-section-key]");
        return target?.dataset?.sectionKey || null;
    }

    async function handleEmployeeLogout() {
        try { await removeSecureDeviceToken(); } catch {}
        setEmployeeToken("");
        setWebappUser(null);
        setAuthState("blocked");
        setAuthMessage("Смена закрыта. Выполнен выход из Employee WebApp и активных рабочих сессий.");
        setError("");
    }

    function updateHoverFromPointer(event) {
        setHoverKey(getSectionKeyFromPointer(event));
    }

    function startBurgerPointer(event) {
        event.currentTarget.setPointerCapture?.(event.pointerId);
        longPressRef.current = false;
        setHoverKey(null);

        holdTimerRef.current = window.setTimeout(() => {
            longPressRef.current = true;
            setDrawerOpen(false);
            setQuickOpen(true);
        }, 230);
    }

    function moveBurgerPointer(event) {
        if (!quickOpen) return;
        updateHoverFromPointer(event);
    }

    function finishBurgerPointer(event) {
        if (holdTimerRef.current) {
            window.clearTimeout(holdTimerRef.current);
            holdTimerRef.current = null;
        }

        if (quickOpen) {
            const releaseKey = getSectionKeyFromPointer(event) || hoverKey;

            if (releaseKey) {
                setActiveKey(releaseKey);
            }

            setQuickOpen(false);
            setHoverKey(null);
            return;
        }

        if (!longPressRef.current) {
            setDrawerOpen((prev) => !prev);
        }
    }

    function openSection(key) {
        setActiveKey(key);
        setDrawerOpen(false);
        setQuickOpen(false);
    }

    async function changeEmployeeLanguage(nextLanguage) {
        const previous = language;
        await setLanguage(nextLanguage, { persistRemote: false });
        if (previewMode || !employeeToken) return;
        try {
            await updateEmployeeWebAppLanguageRequest(nextLanguage, employeeToken);
            setWebappUser((current) => current ? { ...current, language: nextLanguage } : current);
        } catch (err) {
            await setLanguage(previous, { persistRemote: false });
            setError(err.message || "Не удалось сохранить язык интерфейса");
        }
    }

    if (authState !== "ready") {
        return (
            <div className={`employee-webapp-shell employee-webapp-burger-${settings.burgerPosition} ${previewMode ? "employee-webapp-preview-mode" : ""}`}>
                <div className="ewa-access-gate">
                    <Smartphone size={42} />
                    <h1>Telegram WebApp</h1>
                    <p>{authMessage}</p>
                    {error && <div className="ewa-error">{error}</div>}
                    {canClearSecureStorage && (
                        <div className="ewa-access-actions">
                            <Button type="button" onClick={clearSecureStorageAndRetry}>
                                Очистить SecureStorage token
                            </Button>
                            <span>После очистки WebApp попробует заново выпустить device-token для этого Telegram-аккаунта.</span>
                        </div>
                    )}
                    {secureStorageStatus && <div className="ewa-inline-status">{secureStorageStatus}</div>}
                    {authState === "checking" && <LoadingLogo inline label="Проверка" />}
                </div>
            </div>
        );
    }

    return (
        <div className={`employee-webapp-shell employee-webapp-burger-${settings.burgerPosition} ${previewMode ? "employee-webapp-preview-mode" : ""}`}>
            <header className="ewa-header">
                <div>
                    <span>Slime Employee</span>
                    <h1>{getTitle(activeSection)}</h1>
                </div>
                <div className="ewa-header-actions">
                    <div className="ewa-language-switch" aria-label="Язык интерфейса">
                        {supportedLanguages.map((item) => (
                            <button
                                key={item.value}
                                type="button"
                                className={language === item.value ? "active" : ""}
                                onClick={() => changeEmployeeLanguage(item.value)}
                            >
                                {item.short}
                            </button>
                        ))}
                    </div>
                    <div className="ewa-role-chip">
                        {previewMode ? "preview" : (bootstrap.role_name || "default")}
                    </div>
                </div>
            </header>

            {error && <div className="ewa-error">{error}</div>}

            <main className="ewa-main">
                {activeSection ? renderSection(activeSection, settings, setSettings, employeeToken, webappUser, previewMode, moduleCardRenderers, handleEmployeeLogout) : (
                    <div className="ewa-section-card">Нет доступных разделов</div>
                )}
            </main>

            {drawerOpen && (
                <button
                    className="ewa-drawer-backdrop"
                    type="button"
                    aria-label="Закрыть меню"
                    onClick={() => setDrawerOpen(false)}
                />
            )}

            <aside className={`ewa-side-drawer ${drawerOpen ? "open" : ""}`}>
                <div className="ewa-drawer-header">
                    <div>
                        <b>Разделы</b>
                        <span>{sections.length} доступно</span>
                    </div>
                    <button type="button" onClick={() => setDrawerOpen(false)} aria-label="Закрыть">
                        <X size={18} />
                    </button>
                </div>
                <div className="ewa-drawer-list">
                    {sections.map((section) => (
                        <button
                            key={section.key}
                            className={activeSection?.key === section.key ? "active" : ""}
                            type="button"
                            onClick={() => openSection(section.key)}
                        >
                            <span>{getIcon(section, 18)}</span>
                            <span>{getTitle(section)}</span>
                        </button>
                    ))}
                </div>
            </aside>

            <button
                className="ewa-burger"
                type="button"
                onPointerDown={startBurgerPointer}
                onPointerMove={moveBurgerPointer}
                onPointerUp={finishBurgerPointer}
                onPointerCancel={finishBurgerPointer}
                aria-label="Меню разделов"
            >
                <Menu size={26} />
            </button>

            {quickOpen && (
                <div className="ewa-quick-menu">
                    {quickSections.map((section, index) => (
                        <button
                            key={section.key}
                            className={`ewa-quick-item ${hoverKey === section.key ? "active" : ""}`}
                            data-section-key={section.key}
                            type="button"
                            style={{ "--quick-index": index }}
                        >
                            {getIcon(section, 20)}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
