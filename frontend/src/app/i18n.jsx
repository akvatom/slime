import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./auth";
import { updateAccountPreferencesRequest } from "../modules/core/api";
import { LANGUAGE_STORAGE_KEY, normalizeLanguage, getIntlLocale, initialLanguage, setActiveLanguage } from "../shared/i18n/locale.js";
import { API_ERROR_RU } from "../shared/i18n/apiErrors.js";
import { EXTRA_RU, EXTRA_EN } from "../shared/i18n/uiTranslations.js";
export { LANGUAGE_STORAGE_KEY, normalizeLanguage, getIntlLocale };

export const SUPPORTED_LANGUAGES = [
    { value: "ru", label: "Русский", short: "RU", intl: "ru-RU" },
    { value: "en", label: "English", short: "EN", intl: "en-US" },
];

const catalogs = { ru: Object.create(null), en: Object.create(null) };
const patterns = { ru: [], en: [] };
const registryListeners = new Set();

export function registerTranslations(language, entries = {}) {
    const locale = normalizeLanguage(language);
    Object.assign(catalogs[locale], entries || {});
    registryListeners.forEach((listener) => listener());
}

export function registerTranslationPatterns(language, entries = []) {
    const locale = normalizeLanguage(language);
    patterns[locale].push(...entries.filter(Boolean));
    registryListeners.forEach((listener) => listener());
}

function interpolate(template, params = {}) {
    return String(template).replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key) => (
        Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : match
    ));
}

function translateRaw(language, value, params = {}) {
    const locale = normalizeLanguage(language);
    const source = String(value ?? "");
    if (!source) return interpolate(source, params);

    const exact = catalogs[locale][source];
    if (exact !== undefined) return interpolate(exact, params);

    for (const entry of patterns[locale]) {
        const match = source.match(entry.pattern);
        if (!match) continue;
        return typeof entry.replace === "function"
            ? entry.replace(match, params)
            : source.replace(entry.pattern, entry.replace);
    }

    return interpolate(source, params);
}

function translatePreservingWhitespace(language, value) {
    const source = String(value ?? "");
    const match = source.match(/^(\s*)([\s\S]*?)(\s*)$/);
    if (!match) return translateRaw(language, source);
    const [, leading, core, trailing] = match;
    if (!core) return source;
    return `${leading}${translateRaw(language, core)}${trailing}`;
}

const I18nContext = createContext(null);

const BASE_EN = {
    // Global navigation/module labels must follow the selected interface language.
    "Автоматизация": "Automation",
    "Аудит": "Audit",
    "Клиенты": "Customers",
    "Архив": "Archive",
    "Канбан": "Kanban",
    "Сделки": "Deals",
    "Календарь": "Calendar",
    "Воронки": "Pipelines",
    "База знаний": "Knowledge Base",
    "Статьи": "Articles",
    "Глубокий поиск": "Deep search",
    "Структура": "Structure",
    "Классификация": "Classification",
    "Маршрутизация": "Routing",
    "Поля сущностей": "Entity fields",
    "Чаты": "Chats",
    "Диспетчерская": "Dispatcher",
    "Закрытые обращения": "Closed requests",
    "Скрипты": "Scripts",
    "Настройки": "Settings",
    "Рабочие места": "Workplaces",
    "Смены": "Shifts",
    "Рабочее время": "Work time",
    "Статусы": "Statuses",
    "Ручные отметки": "Manual time entries",
    "Замены": "Replacements",
    "Больничные": "Sick leaves",
    "Метрики": "Metrics",
    "Датасеты": "Datasets",
    "Дашборды": "Dashboards",
    "Графики": "Charts",
    "Исследование": "Explore",
    "Планы оплаты": "Compensation plans",
    "Расчётные периоды": "Payroll periods",
    "Хранилище": "Storage",
    "Без классификации": "Unclassified",
    "Загрузка Taxonomy…": "Loading classification…",
    "Загрузка классификации…": "Loading classification…",
    "Корень классификации": "Classification root",
    "1 уровень Taxonomy": "Classification root",
    "Следующих уровней нет": "No child levels",
    "Темы не найдены": "No topics found",
    "Tab — первое значение · Enter/клик вне поля — зафиксировать уровень": "Tab — first value · Enter/click outside — confirm level",
    "Найти клиента": "Find customer",
    "Поиск…": "Searching…",
    "Клиенты не найдены": "No customers found",
    "Очистить": "Clear",
    "Закрыть": "Close",
    "Отмена": "Cancel",
    "Подтвердить": "Confirm",
    "Сохранить": "Save",
    "Обновить": "Refresh",
    "Удалить": "Delete",
    "Редактировать": "Edit",
    "Добавить": "Add",
    "Создать": "Create",
    "Выбрать": "Select",
    "Нет вариантов": "No options",
    "Загрузка": "Loading",
    "Ошибка загрузки": "Loading error",
    "Назад": "Back",
    "Далее": "Next",
    "Сегодня": "Today",
    "Дата": "Date",
    "Название": "Name",
    "Описание": "Description",
    "Комментарий": "Comment",
    "Причина": "Reason",
    "Сотрудник": "Employee",
    "Роль": "Role",
    "Статус": "Status",
    "Активен": "Active",
    "Отклонить": "Reject",
    "Одобрить": "Approve",
    "Одобрено": "Approved",
    "Отклонено": "Rejected",
    "Включено": "Enabled",
    "Выключено": "Disabled",
    "Уведомления": "Notifications",
    "Уведомлений нет": "No notifications",
    "Прочитать все": "Mark all as read",
    "Ссылки разработчика": "Developer links",
    "Развернуть меню": "Expand menu",
    "Свернуть меню": "Collapse menu",
    "Метод входа": "Sign-in method",
    "Введите код из Authenticator app": "Enter the code from your Authenticator app",
    "Не удалось создать QR login": "Could not create QR login",
    "Создать QR": "Create QR",
    "QR истёк — создать новый": "QR expired — create a new one",
    "QR активен — жду сканирования": "QR is active — waiting for scan",
    "Дождись завершения QR-таймера": "Wait until the QR timer finishes",
    "QR авторизация": "QR sign-in",
    "Вход через привязанный Telegram Employee WebApp.": "Sign in through the linked Telegram Employee WebApp.",
    "Код появится здесь": "The code will appear here",
    "истёк": "expired",
    "Подтверждение входа": "Sign-in confirmation",
    "Логин и пароль": "Username and password",
    "Введи код 2FA, чтобы завершить вход.": "Enter the 2FA code to finish signing in.",
    "Обычный вход администратора или сотрудника через сайт.": "Standard administrator or employee sign-in through the website.",
    "2FA или backup code": "2FA or backup code",
    "Запомнить это устройство на 30 дней": "Remember this device for 30 days",
    "Язык": "Language",
    "Язык интерфейса": "Interface language",
    "Русский": "Russian",
    "Английский": "English",
    "Изменение языка применяется сразу и сохраняется в аккаунте.": "The language changes immediately and is saved to your account.",
    "123456 или abcd1234-ef567890": "123456 or abcd1234-ef567890",
    "Нет доступа": "Access denied",
    "У вашей роли нет прав для просмотра этой страницы.": "Your role does not have permission to view this page.",
    "Страница не найдена": "Page not found",
    "Такой страницы нет или она была перемещена.": "This page does not exist or has been moved.",
    "Ошибка сервера": "Server error",
    "Что-то пошло не так. Попробуйте обновить страницу.": "Something went wrong. Try refreshing the page.",
    "На главную": "Go home",
    "Предыдущий месяц": "Previous month",
    "Следующий месяц": "Next month",
    "Время": "Time",
    "Часы": "Hours",
    "Минуты": "Minutes",
    "Уведомление": "Notification",
    "непрочитанных": "unread",

    "Январь": "January", "Февраль": "February", "Март": "March", "Апрель": "April",
    "Май": "May", "Июнь": "June", "Июль": "July", "Август": "August",
    "Сентябрь": "September", "Октябрь": "October", "Ноябрь": "November", "Декабрь": "December",
    "Пн": "Mon", "Вт": "Tue", "Ср": "Wed", "Чт": "Thu", "Пт": "Fri", "Сб": "Sat", "Вс": "Sun",
    "дд.мм.гггг": "mm/dd/yyyy",
    "дд.мм.гггг --:--": "mm/dd/yyyy --:--",
};

registerTranslations("ru", {
    "Analytics": "Аналитика",
    "Workforce": "Персонал",
    "Payroll": "Расчёт зарплаты",
    "Customers": "Клиенты",
    "Knowledge Base": "База знаний",
    "Routing Engine": "Движок маршрутизации",
    "Entity Fields": "Поля сущностей",
    "Taxonomy": "Классификация",
    "Helpdesk": "Поддержка",
    "Customer": "Клиент",
    "Login failed": "Ошибка входа",
    "Signing in...": "Выполняется вход...",
    "QR WebSocket connection failed": "Ошибка подключения QR WebSocket",
    "Request failed": "Ошибка запроса",
    "UI error:": "Ошибка интерфейса:",
    "Logout": "Выйти",
    "Sign in": "Войти",
    "Sign in to continue": "Войдите, чтобы продолжить",
    "Based on Slime Core": "На базе Slime Core",
    "Login": "Войти",
    "Form": "Форма",
    "Audit": "Аудит",
    "Constructor": "Конструктор",
    "Constructor Registry": "Реестр конструктора",
    "Transport Layers": "Транспортные слои",
    "Telegram Transport": "Telegram транспорт",
    "Demo": "Демо",
    "Rate limits": "Лимиты запросов",
    "Alerts": "Оповещения",
    "System Telegram Bot": "Системный Telegram-бот",
    "Streams": "Потоки",
});
registerTranslations("en", { ...BASE_EN,
    "Logout": "Logout",
    "Ядро": "Core",
    "Мой аккаунт": "My account",
    "Пользователи": "Users",
    "Роли": "Roles",
    "Флаги": "Flags",
    "Сессии": "Sessions",
    "Справочник": "Reference",
});
registerTranslationPatterns("en", [
    { pattern: /^совпадение: (.+)$/, replace: (m) => `match: ${m[1]}` },
    { pattern: /^Customer #(\d+)$/, replace: (m) => `Customer #${m[1]}` },
    { pattern: /^(\d+) непрочитанных$/, replace: (m) => `${m[1]} unread` },
    { pattern: /^(\d+) мин$/, replace: (m) => `${m[1]} min` },
    { pattern: /^(\d+) сек$/, replace: (m) => `${m[1]} sec` },
    { pattern: /^(\d+) мин (\d+) сек$/, replace: (m) => `${m[1]} min ${m[2]} sec` },
    { pattern: /^(\d+) ч$/, replace: (m) => `${m[1]} h` },
    { pattern: /^(\d+) ч (\d+) мин$/, replace: (m) => `${m[1]} h ${m[2]} min` },
    { pattern: /^Смены · (.+)$/, replace: (m) => `Shifts · ${m[1]}` },
    { pattern: /^Рабочее время · (.+)$/, replace: (m) => `Work time · ${m[1]}` },
    { pattern: /^Загрузка: (.+)$/, replace: (m) => `Loading: ${m[1]}` },
]);

registerTranslationPatterns("ru", [
    { pattern: /^Customer #(\d+)$/, replace: (m) => `Клиент #${m[1]}` },
]);

registerTranslations("ru", { ...API_ERROR_RU, ...EXTRA_RU });
registerTranslations("en", EXTRA_EN);

export function I18nProvider({ children }) {
    const { user, isAuthenticated, refreshCurrentUser } = useAuth();
    const [language, setLanguageState] = useState(initialLanguage);
    const [registryVersion, setRegistryVersion] = useState(0);
    const textMetaRef = useRef(new WeakMap());
    const attrMetaRef = useRef(new WeakMap());

    useEffect(() => {
        const listener = () => setRegistryVersion((value) => value + 1);
        registryListeners.add(listener);
        return () => registryListeners.delete(listener);
    }, []);

    useEffect(() => {
        if (!user?.language) return;
        const next = normalizeLanguage(user.language);
        setActiveLanguage(next);
        setLanguageState((current) => current === next ? current : next);
        try { localStorage.setItem(LANGUAGE_STORAGE_KEY, next); } catch { /* ignore */ }
    }, [user?.language]);

    useEffect(() => {
        setActiveLanguage(language);
        document.documentElement.lang = language;
    }, [language]);

    const t = useCallback((key, params = {}) => translateRaw(language, key, params), [language, registryVersion]);
    const translateText = useCallback((value) => translatePreservingWhitespace(language, value), [language, registryVersion]);

    const setLanguage = useCallback(async (nextLanguage, options = {}) => {
        const next = normalizeLanguage(nextLanguage);
        setLanguageState(next);
        setActiveLanguage(next);
        try { localStorage.setItem(LANGUAGE_STORAGE_KEY, next); } catch { /* ignore */ }

        if (options.persistRemote === false || !isAuthenticated) return next;

        try {
            await updateAccountPreferencesRequest({ language: next });
            await refreshCurrentUser?.();
        } catch {
            // Local language still remains usable if the preference endpoint is temporarily unavailable.
        }
        return next;
    }, [isAuthenticated, refreshCurrentUser]);

    useLayoutEffect(() => {
        const textMeta = textMetaRef.current;
        const attrMeta = attrMetaRef.current;
        const translatableAttributes = ["title", "placeholder", "aria-label"];

        function isTranslationIgnored(node) {
            const element = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
            return Boolean(element?.closest?.('[data-i18n-ignore="true"]'));
        }

        function translateTextNode(node) {
            if (!node?.nodeValue || !node.nodeValue.trim() || isTranslationIgnored(node) || node.parentElement?.closest('script, style, pre, code, textarea, [contenteditable]:not([contenteditable="false"])')) return;
            const current = node.nodeValue;
            let meta = textMeta.get(node);
            if (!meta || current !== meta.rendered) {
                meta = { source: current, rendered: current };
            }
            const rendered = translatePreservingWhitespace(language, meta.source);
            meta.rendered = rendered;
            textMeta.set(node, meta);
            if (current !== rendered) node.nodeValue = rendered;
        }

        function translateAttributes(element) {
            if (!(element instanceof Element) || isTranslationIgnored(element)) return;
            let elementMeta = attrMeta.get(element);
            if (!elementMeta) elementMeta = new Map();

            for (const attribute of translatableAttributes) {
                if (!element.hasAttribute(attribute)) { elementMeta.delete(attribute); continue; }
                const current = element.getAttribute(attribute) || "";
                const previous = elementMeta.get(attribute);
                const source = !previous || current !== previous.rendered ? current : previous.source;
                const rendered = translateRaw(language, source);
                elementMeta.set(attribute, { source, rendered });
                if (current !== rendered) element.setAttribute(attribute, rendered);
            }
            attrMeta.set(element, elementMeta);
        }

        function scan(root) {
            if (!root || isTranslationIgnored(root)) return;
            if (root.nodeType === Node.TEXT_NODE) {
                translateTextNode(root);
                return;
            }
            if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;
            if (root.nodeType === Node.ELEMENT_NODE) translateAttributes(root);
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
            let node = walker.nextNode();
            while (node) {
                if (node.nodeType === Node.TEXT_NODE) translateTextNode(node);
                else translateAttributes(node);
                node = walker.nextNode();
            }
        }

        scan(document.body);
        const observer = new MutationObserver((mutations) => {
            for (const mutation of mutations) {
                if (mutation.type === "characterData") translateTextNode(mutation.target);
                if (mutation.type === "attributes") translateAttributes(mutation.target);
                for (const node of mutation.addedNodes || []) scan(node);
            }
        });
        observer.observe(document.body, {
            subtree: true,
            childList: true,
            characterData: true,
            attributes: true,
            attributeFilter: translatableAttributes,
        });
        return () => observer.disconnect();
    }, [language, registryVersion]);

    const value = useMemo(() => ({
        language,
        locale: language,
        intlLocale: getIntlLocale(language),
        supportedLanguages: SUPPORTED_LANGUAGES,
        setLanguage,
        t,
        translateText,
    }), [language, setLanguage, t, translateText]);

    return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
    const context = useContext(I18nContext);
    if (!context) throw new Error("useI18n must be used inside I18nProvider");
    return context;
}
