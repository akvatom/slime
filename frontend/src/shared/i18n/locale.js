// Presentation locale only. Never use it to serialize API dates or business values.
export const LANGUAGE_STORAGE_KEY = "slime_language";
export function normalizeLanguage(value) {
    return String(value || "").trim().toLowerCase().replace("_", "-").startsWith("en") ? "en" : "ru";
}
export function initialLanguage() {
    try {
        const stored = globalThis.localStorage?.getItem(LANGUAGE_STORAGE_KEY);
        if (stored) return normalizeLanguage(stored);
    } catch { /* storage unavailable */ }
    return normalizeLanguage(globalThis.navigator?.language || "ru");
}
let activeLanguage = initialLanguage();
export function setActiveLanguage(value) { activeLanguage = normalizeLanguage(value); }
export function getActiveLanguage() { return activeLanguage; }
export function getIntlLocale(language = activeLanguage) {
    return normalizeLanguage(language) === "en" ? "en-US" : "ru-RU";
}
export function formatLocalDateTime(value, locale = getIntlLocale()) {
    if (value == null || value === "") return "—";
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toLocaleString(locale) : "—";
}
export function formatMoneyDisplay(value, currency = "UZS", locale = getIntlLocale()) {
    const number = Number(value || 0);
    return `${Number.isFinite(number) ? number.toLocaleString(locale, { maximumFractionDigits: 4 }) : value} ${currency}`;
}

export function formatPickerDisplay(date, dateOnly = false, locale = getIntlLocale()) {
    if (!date || !Number.isFinite(date.getTime())) return "";
    const pad = value => String(value).padStart(2, "0");
    const day = pad(date.getDate()), month = pad(date.getMonth() + 1), year = date.getFullYear();
    const value = normalizeLanguage(locale) === "en" ? `${month}/${day}/${year}` : `${day}.${month}.${year}`;
    return dateOnly ? value : `${value} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
