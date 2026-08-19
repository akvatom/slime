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

export async function apiRequest(path, options = {}, retry = true) {
    const token = localStorage.getItem("access_token");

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
        const refreshToken = localStorage.getItem("refresh_token");

        if (refreshToken) {
            try {
                const refreshed = await apiRequest(
                    "/auth/refresh",
                    {
                        method: "POST",
                        body: JSON.stringify({
                            refresh_token: refreshToken,
                        }),
                    },
                    false,
                );

                localStorage.setItem("access_token", refreshed.access_token);
                localStorage.setItem("refresh_token", refreshed.refresh_token);

                return apiRequest(path, options, false);
            } catch {
                localStorage.removeItem("access_token");
                localStorage.removeItem("refresh_token");
            }
        }
    }

    if (!response.ok) {
        let message = "Request failed";

        if (typeof data?.detail === "string") {
            message = data.detail;
        } else if (data?.detail?.message) {
            message = data.detail.message;
        } else if (data?.message) {
            message = data.message;
        }

        throw new Error(message);
    }

    return data;
}

export async function apiBlobRequest(path, options = {}, retry = true) {
    const token = localStorage.getItem("access_token");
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
        const refreshToken = localStorage.getItem("refresh_token");
        if (refreshToken) {
            try {
                const refreshed = await apiRequest(
                    "/auth/refresh",
                    {
                        method: "POST",
                        body: JSON.stringify({ refresh_token: refreshToken }),
                    },
                    false,
                );
                localStorage.setItem("access_token", refreshed.access_token);
                localStorage.setItem("refresh_token", refreshed.refresh_token);
                return apiBlobRequest(path, options, false);
            } catch {
                localStorage.removeItem("access_token");
                localStorage.removeItem("refresh_token");
            }
        }
    }

    if (!response.ok) {
        let message = "Request failed";
        try {
            const data = await response.json();
            if (typeof data?.detail === "string") message = data.detail;
            else if (data?.detail?.message) message = data.detail.message;
            else if (data?.message) message = data.message;
        } catch {
            try {
                message = await response.text();
            } catch {
                // keep default message
            }
        }
        throw new Error(message || "Request failed");
    }

    return {
        blob: await response.blob(),
        contentDisposition: response.headers.get("Content-Disposition") || "",
        contentType: response.headers.get("Content-Type") || "",
    };
}
