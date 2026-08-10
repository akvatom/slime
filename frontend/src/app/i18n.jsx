import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./auth";
import { apiRequest } from "../shared/api/client";
import Button from "../shared/ui/Button";
import "./i18n.css";

export const SUPPORTED_LANGUAGES = [
    { value: "ru", label: "Русский", short: "RU", intl: "ru-RU" },
    { value: "en", label: "English", short: "EN", intl: "en-US" },
];

export const LANGUAGE_STORAGE_KEY = "slime_language";
const DEFAULT_LANGUAGE = "ru";
const catalogs = { ru: Object.create(null), en: Object.create(null) };
const patterns = { ru: [], en: [] };
let activeLanguage = DEFAULT_LANGUAGE;
const registryListeners = new Set();

export function normalizeLanguage(value) {
    const normalized = String(value || "").trim().toLowerCase().replace("_", "-");
    if (normalized.startsWith("en")) return "en";
    return "ru";
}

export function getIntlLocale(language = activeLanguage) {
    return normalizeLanguage(language) === "en" ? "en-US" : "ru-RU";
}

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

registerTranslations("en", {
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
    "Роль": "Role",
    "Статус": "Status",
    "Активен": "Active",
    "Отклонить": "Reject",
    "Одобрить": "Approve",
    "Включено": "Enabled",
    "Выключено": "Disabled",
    "Уведомления": "Notifications",
    "Уведомлений нет": "No notifications",
    "Прочитать все": "Mark all as read",
    "Развернуть меню": "Expand menu",
    "Свернуть меню": "Collapse menu",
    "Подтверждение входа": "Sign-in confirmation",
    "Логин и пароль": "Username and password",
    "Введите код из Authenticator app": "Enter the code from your Authenticator app",
    "Введите код 2FA или backup code.": "Enter a 2FA or backup code.",
    "Вход в Slime Core через сайт.": "Sign in to Slime Core through the website.",
    "2FA или backup code": "2FA or backup code",
    "Запомнить доверенное устройство": "Remember this trusted device",
    "Вход...": "Signing in...",
    "Войти": "Sign in",
    "Нет доступа": "Access denied",
    "У вашей роли нет прав для просмотра этой страницы.": "Your role does not have permission to view this page.",
    "Страница не найдена": "Page not found",
    "Такой страницы нет или она была перемещена.": "This page does not exist or has been moved.",
    "Ошибка сервера": "Server error",
    "Что-то пошло не так. Попробуйте обновить страницу.": "Something went wrong. Try refreshing the page.",
    "На главную": "Go home",
    "Январь": "January", "Февраль": "February", "Март": "March", "Апрель": "April",
    "Май": "May", "Июнь": "June", "Июль": "July", "Август": "August",
    "Сентябрь": "September", "Октябрь": "October", "Ноябрь": "November", "Декабрь": "December",
    "Пн": "Mon", "Вт": "Tue", "Ср": "Wed", "Чт": "Thu", "Пт": "Fri", "Сб": "Sat", "Вс": "Sun",
});

registerTranslations("ru", {
    "Login failed": "Ошибка входа",
    "Logout": "Выйти",
    "Username": "Логин",
    "Password": "Пароль",
    "Dashboard": "Главная",
    "Overview of notifications, appearance and global interface effects": "Сводка уведомлений, внешнего вида и глобальных эффектов интерфейса",
    "Rate limits": "Лимиты запросов",
    "Alerts": "Оповещения",
    "Streams": "Потоки",
    "Request failed": "Ошибка запроса",
    "Unknown error": "Неизвестная ошибка",
});

registerTranslationPatterns("en", [
    { pattern: /^(\d+) непрочитанных$/, replace: (m) => `${m[1]} unread` },
]);

function getInitialLanguage() {
    try {
        const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
        if (stored) return normalizeLanguage(stored);
    } catch {
        // ignore storage restrictions
    }
    return normalizeLanguage(navigator.language || DEFAULT_LANGUAGE);
}

function LanguageSwitcher({ language, setLanguage }) {
    return (
        <div className="i18n-language-switcher" aria-label={language === "en" ? "Interface language" : "Язык интерфейса"}>
            {SUPPORTED_LANGUAGES.map((item) => (
                <Button
                    key={item.value}
                    variant="secondary"
                    className={language === item.value ? "is-active" : ""}
                    aria-pressed={language === item.value}
                    title={item.label}
                    onClick={() => setLanguage(item.value)}
                >
                    {item.short}
                </Button>
            ))}
        </div>
    );
}

export function I18nProvider({ children }) {
    const { user, isAuthenticated } = useAuth();
    const [language, setLanguageState] = useState(getInitialLanguage);
    const [registryVersion, setRegistryVersion] = useState(0);
    const applyingRef = useRef(false);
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
        setLanguageState((current) => current === next ? current : next);
        try { localStorage.setItem(LANGUAGE_STORAGE_KEY, next); } catch { /* ignore */ }
    }, [user?.language]);

    useEffect(() => {
        activeLanguage = language;
        document.documentElement.lang = language;
    }, [language]);

    const t = useCallback((key, params = {}) => translateRaw(language, key, params), [language, registryVersion]);
    const translateText = useCallback((value) => translatePreservingWhitespace(language, value), [language, registryVersion]);

    const setLanguage = useCallback(async (nextLanguage, options = {}) => {
        const next = normalizeLanguage(nextLanguage);
        setLanguageState(next);
        activeLanguage = next;
        try { localStorage.setItem(LANGUAGE_STORAGE_KEY, next); } catch { /* ignore */ }

        if (options.persistRemote === false || !isAuthenticated) return next;

        try {
            await apiRequest("/account/preferences", {
                method: "PUT",
                body: JSON.stringify({ language: next }),
            });
        } catch {
            // Keep the local language usable even if remote persistence is temporarily unavailable.
        }
        return next;
    }, [isAuthenticated]);

    useLayoutEffect(() => {
        const textMeta = textMetaRef.current;
        const attrMeta = attrMetaRef.current;
        const translatableAttributes = ["title", "placeholder", "aria-label"];

        function translateTextNode(node) {
            if (!node?.nodeValue || !node.nodeValue.trim()) return;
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
            if (!(element instanceof Element)) return;
            let elementMeta = attrMeta.get(element);
            if (!elementMeta) elementMeta = new Map();

            for (const attribute of translatableAttributes) {
                if (!element.hasAttribute(attribute)) continue;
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
            if (!root) return;
            applyingRef.current = true;
            try {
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
            } finally {
                queueMicrotask(() => { applyingRef.current = false; });
            }
        }

        scan(document.body);
        const observer = new MutationObserver((mutations) => {
            if (applyingRef.current) return;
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

    return (
        <I18nContext.Provider value={value}>
            {children}
            <LanguageSwitcher language={language} setLanguage={setLanguage} />
        </I18nContext.Provider>
    );
}

export function useI18n() {
    const context = useContext(I18nContext);
    if (!context) throw new Error("useI18n must be used inside I18nProvider");
    return context;
}
