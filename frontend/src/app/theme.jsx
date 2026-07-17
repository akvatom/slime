import React, {
    createContext,
    useContext,
    useEffect,
    useMemo,
    useState,
} from "react";

const STORAGE_KEY = "slime_theme_settings";
export const GLOBAL_ANIMATION_KEY = "slime_global_animations_enabled";

const ACCENT_COLORS = {
    blue: {
        label: "Blue",
        primary: "#2563eb",
        primaryHover: "#1d4ed8",
    },

    sky: {
        label: "Sky",
        primary: "#0ea5e9",
        primaryHover: "#0284c7",
    },

    emerald: {
        label: "Emerald",
        primary: "#10b981",
        primaryHover: "#059669",
    },

    lime: {
        label: "Lime",
        primary: "#84cc16",
        primaryHover: "#65a30d",
    },

    violet: {
        label: "Violet",
        primary: "#7c3aed",
        primaryHover: "#6d28d9",
    },

    pink: {
        label: "Pink",
        primary: "#ec4899",
        primaryHover: "#db2777",
    },

    rose: {
        label: "Rose",
        primary: "#f43f5e",
        primaryHover: "#e11d48",
    },

    orange: {
        label: "Orange",
        primary: "#f97316",
        primaryHover: "#ea580c",
    },

    amber: {
        label: "Amber",
        primary: "#f59e0b",
        primaryHover: "#d97706",
    },

    red: {
        label: "Red",
        primary: "#dc2626",
        primaryHover: "#b91c1c",
    },

    cyan: {
        label: "Cyan",
        primary: "#06b6d4",
        primaryHover: "#0891b2",
    },

    teal: {
        label: "Teal",
        primary: "#14b8a6",
        primaryHover: "#0f766e",
    },
};

const DEFAULT_THEME = {
    theme: "classic-dark",
    accent: "blue",
    customPrimary: "#2563eb",
    customPrimaryHover: "#1d4ed8",

    showBranding: true,
    brandText: "based on Slime",
};

const ThemeContext = createContext(null);


function normalizeHexColor(value) {
    if (typeof value !== "string") {
        return null;
    }

    const raw = value.trim().replace(/^#/, "");

    if (/^[0-9a-fA-F]{3}$/.test(raw)) {
        return `#${raw.split("").map((part) => part + part).join("")}`;
    }

    if (/^[0-9a-fA-F]{6}$/.test(raw)) {
        return `#${raw}`;
    }

    return null;
}

function invertHexColor(value, fallback = "#da9c14") {
    const hex = normalizeHexColor(value);

    if (!hex) {
        return fallback;
    }

    const number = Number.parseInt(hex.slice(1), 16);
    const r = 255 - ((number >> 16) & 255);
    const g = 255 - ((number >> 8) & 255);
    const b = 255 - (number & 255);

    return `#${[r, g, b]
        .map((channel) => channel.toString(16).padStart(2, "0"))
        .join("")}`;
}

function readableTextColor(background, dark = "#0f172a", light = "#ffffff") {
    const hex = normalizeHexColor(background);

    if (!hex) {
        return dark;
    }

    const number = Number.parseInt(hex.slice(1), 16);
    const r = (number >> 16) & 255;
    const g = (number >> 8) & 255;
    const b = number & 255;
    const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

    return luminance > 0.58 ? dark : light;
}

function withAlpha(hexColor, alphaHex) {
    const hex = normalizeHexColor(hexColor);
    return hex ? `${hex}${alphaHex}` : hexColor;
}

function loadTheme() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);

        if (!raw) {
            return DEFAULT_THEME;
        }

        return {
            ...DEFAULT_THEME,
            ...JSON.parse(raw),
        };
    } catch {
        return DEFAULT_THEME;
    }
}

function saveTheme(theme) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(theme));
}

function loadGlobalAnimationSetting() {
    try {
        const saved = localStorage.getItem(GLOBAL_ANIMATION_KEY);
        return saved === null ? true : saved !== "false";
    } catch {
        return true;
    }
}

function applyGlobalAnimationSetting(enabled) {
    document.documentElement.classList.toggle("slime-animations-off", !enabled);
}

function applyTheme(theme) {
    const root = document.documentElement;

    root.dataset.theme = theme.theme;

    const accent =
        theme.accent === "custom"
            ? {
                primary: theme.customPrimary,
                primaryHover: theme.customPrimaryHover,
            }
            : ACCENT_COLORS[theme.accent] || ACCENT_COLORS.blue;

    root.style.setProperty("--primary", accent.primary);
    root.style.setProperty("--primary-hover", accent.primaryHover);
    root.style.setProperty("--primary-light", accent.primary);

    root.style.setProperty("--accent", accent.primary);
    root.style.setProperty("--accent-hover", accent.primaryHover);

    const accentInverse = invertHexColor(accent.primary);
    const accentInverseHover = invertHexColor(accent.primaryHover);

    root.style.setProperty("--accent-inverse", accentInverse);
    root.style.setProperty("--accent-inverse-hover", accentInverseHover);
    root.style.setProperty("--accent-inverse-soft", withAlpha(accentInverse, "29"));
    root.style.setProperty("--accent-inverse-glow", withAlpha(accentInverse, "66"));
    root.style.setProperty("--accent-on-inverse", readableTextColor(accentInverse));

    root.style.setProperty("--scrollbar-thumb", accent.primary);
    root.style.setProperty("--scrollbar-thumb-hover", accent.primaryHover);

    root.style.setProperty("--primary-focus", `${accent.primary}1f`);

    root.style.setProperty("--primary-soft", `${accent.primary}38`);
    root.style.setProperty("--primary-soft-2", `${accent.primary}29`);

    root.style.setProperty("--primary-soft-16", `${accent.primary}29`);
    root.style.setProperty("--primary-soft-20", `${accent.primary}33`);
    root.style.setProperty("--primary-soft-22", `${accent.primary}38`);
    root.style.setProperty("--primary-soft-24", `${accent.primary}3d`);

    root.style.setProperty("--primary-alpha-80", `${accent.primary}cc`);
    root.style.setProperty("--primary-alpha-100", accent.primary);

    root.style.setProperty("--primary-border-20", `${accent.primary}33`);
    root.style.setProperty("--primary-border-22", `${accent.primary}38`);
}

export function ThemeProvider({ children }) {
    const [theme, setThemeState] = useState(loadTheme);
    const [animationsEnabled, setAnimationsEnabledState] = useState(loadGlobalAnimationSetting);

    useEffect(() => {
        applyTheme(theme);
        saveTheme(theme);
    }, [theme]);

    useEffect(() => {
        applyGlobalAnimationSetting(animationsEnabled);
        localStorage.setItem(GLOBAL_ANIMATION_KEY, String(animationsEnabled));
    }, [animationsEnabled]);

    function setTheme(nextTheme) {
        setThemeState((prev) => ({
            ...prev,
            ...nextTheme,
        }));
    }

    function resetTheme() {
        setThemeState(DEFAULT_THEME);
    }

    function setAnimationsEnabled(enabled) {
        setAnimationsEnabledState(!!enabled);
    }

    const value = useMemo(
        () => ({
            theme,
            setTheme,
            resetTheme,
            accentColors: ACCENT_COLORS,
            animationsEnabled,
            setAnimationsEnabled,
        }),
        [theme, animationsEnabled],
    );

    return (
        <ThemeContext.Provider value={value}>
            {children}
        </ThemeContext.Provider>
    );
}

export function useTheme() {
    const context = useContext(ThemeContext);

    if (!context) {
        throw new Error("useTheme must be used inside ThemeProvider");
    }

    return context;
}