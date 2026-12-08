import { createApiError } from "../i18n/apiErrors.js";
import { clearAccessToken, getAccessToken, setAccessToken } from "../auth/tokenStore";

function getApiBaseUrl() {
    const configuredUrl = import.meta.env.VITE_API_URL || "/api/v1";

    if (typeof window === "undefined") {
        return configuredUrl;
    }

    if (configuredUrl.startsWith("/")) {
        return configuredUrl.replace(/\/$/, "");
    }

    try {
        const url = new URL(configuredUrl);

        if (
            window.location.protocol === "https:" &&
            url.protocol === "http:" &&
            url.host === window.location.host
        ) {
            url.protocol = "https:";
        }

        return url.toString().replace(/\/$/, "");
    } catch {
        return "/api/v1";
    }
}

const API_BASE_URL = getApiBaseUrl();

export function apiErrorMessage(error, fallback = "Не удалось выполнить запрос") {
    if (!error) return fallback;
    if (error.validation?.messages?.length) return error.validation.messages.join("; ");
    return error.message || fallback;
}
let refreshPromise = null;

async function performRefresh() {
    if (!refreshPromise) {
        refreshPromise = (async () => {
            const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({}),
            });

            let data = null;
            try {
                data = await response.json();
            } catch {
                data = null;
            }

            if (!response.ok || !data?.access_token) {
                clearAccessToken();
                throw createApiError(response.status, data, "Session expired");
            }

            setAccessToken(data.access_token);
            return data;
        })().finally(() => {
            refreshPromise = null;
        });
    }

    return refreshPromise;
}

export async function refreshAccessToken() {
    return performRefresh();
}

export async function apiRequest(path, options = {}, retry = true) {
    const token = getAccessToken();
    const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
    const headers = {
        ...(isFormData ? {} : { "Content-Type": "application/json" }),
        ...(options.headers || {}),
    };

    if (token && !headers.Authorization) {
        headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(`${API_BASE_URL}${path}`, {
        ...options,
        credentials: "include",
        headers,
    });

    let data = null;
    try {
        data = await response.json();
    } catch {
        data = null;
    }

    if (response.status === 401 && retry && path !== "/auth/refresh") {
        try {
            await performRefresh();
            return apiRequest(path, options, false);
        } catch {
            clearAccessToken();
        }
    }

    if (!response.ok) {
        throw createApiError(response.status, data);
    }

    return data;
}

export async function apiBlobRequest(path, options = {}, retry = true) {
    const token = getAccessToken();
    const headers = {
        "Content-Type": "application/json",
        ...(options.headers || {}),
    };

    if (token && !headers.Authorization) {
        headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(`${API_BASE_URL}${path}`, {
        ...options,
        credentials: "include",
        headers,
    });

    if (response.status === 401 && retry && path !== "/auth/refresh") {
        try {
            await performRefresh();
            return apiBlobRequest(path, options, false);
        } catch {
            clearAccessToken();
        }
    }

    if (!response.ok) {
        let data = null;
        try { data = await response.json(); } catch { /* non-JSON response */ }
        throw createApiError(response.status, data);
    }

    return {
        blob: await response.blob(),
        contentDisposition: response.headers.get("Content-Disposition") || "",
        contentType: response.headers.get("Content-Type") || "",
    };
}
