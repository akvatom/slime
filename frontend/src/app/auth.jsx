import React from "react";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import {
    getMeRequest,
    loginRequest,
    logoutRequest,
    refreshTokenRequest,
    clearApiCache,
} from "../modules/core/api";
import { clearAccessToken, getAccessToken, setAccessToken } from "../shared/auth/tokenStore";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [isLoading, setIsLoading] = useState(true);

    async function establishFromRefreshCookie() {
        const data = await refreshTokenRequest();
        if (!data?.access_token) {
            throw new Error("Session refresh failed");
        }
        setAccessToken(data.access_token);
        return data;
    }

    async function refreshCurrentUser() {
        try {
            if (!getAccessToken()) {
                await establishFromRefreshCookie();
            }
            const me = await getMeRequest({ force: true });
            setUser(me);
        } catch {
            clearAccessToken();
            clearApiCache();
            setUser(null);
        } finally {
            setIsLoading(false);
        }
    }

    async function login(username, password, otpCode = "", rememberDevice = false) {
        const data = await loginRequest(username, password, otpCode, rememberDevice);

        setAccessToken(data.access_token);
        const me = await getMeRequest({ force: true });
        setUser(me);
        return me;
    }

    async function logout() {
        try {
            await logoutRequest();
        } catch {
        } finally {
            clearAccessToken();
            clearApiCache();
            setUser(null);
        }
    }

    function hasFlag(flagCode) {
        return !!user?.flags?.includes(flagCode);
    }

    const value = useMemo(() => ({
        user,
        isLoading,
        isAuthenticated: !!user,
        login,
        logout,
        hasFlag,
        refreshCurrentUser,
    }), [user, isLoading]);

    useEffect(() => {
        // One-time cleanup after migrating browser auth from localStorage to
        // HttpOnly refresh cookies + in-memory access tokens.
        try {
            localStorage.removeItem("access_token");
            localStorage.removeItem("refresh_token");
        } catch {
            // Storage may be unavailable in hardened/private browser modes.
        }
        refreshCurrentUser();
    }, []);

    useEffect(() => {
        const interval = setInterval(async () => {
            if (!user) return;
            try {
                await establishFromRefreshCookie();
                clearApiCache();
                const me = await getMeRequest({ force: true });
                setUser(me);
            } catch {
                clearAccessToken();
                clearApiCache();
                setUser(null);
            }
        }, 10 * 60 * 1000);

        return () => clearInterval(interval);
    }, [user]);

    useEffect(() => {
        async function handleVisibilityChange() {
            if (document.visibilityState !== "visible" || !user) return;
            try {
                await establishFromRefreshCookie();
                clearApiCache();
                const me = await getMeRequest({ force: true });
                setUser(me);
            } catch {
                clearAccessToken();
                clearApiCache();
                setUser(null);
            }
        }

        document.addEventListener("visibilitychange", handleVisibilityChange);
        return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
    }, [user]);

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) throw new Error("useAuth must be used inside AuthProvider");
    return context;
}
