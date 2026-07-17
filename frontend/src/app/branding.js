const env = import.meta.env;

function envBool(value, fallback = false) {
    if (value === undefined || value === null || value === "") {
        return fallback;
    }

    return String(value).toLowerCase() === "true";
}

export const branding = Object.freeze({
    productName: env.VITE_BRANDING_PRODUCT_NAME || "Slime",
    coreName: env.VITE_BRANDING_CORE_NAME || "Slime Core",
    showPoweredBy: envBool(env.VITE_BRANDING_SHOW_POWERED_BY, true),
    poweredByText: env.VITE_BRANDING_POWERED_BY_TEXT || "Based on Slime Core",
    loginTitle: env.VITE_BRANDING_LOGIN_TITLE || "Sign in",
    loginSubtitle: env.VITE_BRANDING_LOGIN_SUBTITLE || "Sign in to continue",
    navbarTitle: env.VITE_BRANDING_NAVBAR_TITLE || env.VITE_BRANDING_PRODUCT_NAME || "Slime",
});

export function applyBrandingToDocument() {
    if (typeof document === "undefined") {
        return;
    }

    document.title = branding.productName;
}
