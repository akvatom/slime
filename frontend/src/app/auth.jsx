import React from "react";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import {
    getMeRequest,
    loginRequest,
    logoutRequest,
    refreshTokenRequest,
    clearApiCache,
} from "../modules/core/api";


const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [isLoading, setIsLoading] = useState(true);

    async function refreshCurrentUser() {
        const token = localStorage.getItem("access_token");

        if (!token) {
            setUser(null);
            setIsLoading(false);
            return;
        }

        try {
            const me = await getMeRequest();
            setUser(me);
        } catch {
            localStorage.removeItem("access_token");
            localStorage.removeItem("refresh_token");
            setUser(null);
        } finally {
            setIsLoading(false);
        }
    }

    async function login(username, password, otpCode = "", rememberDevice = false) {
        const data = await loginRequest(username, password, otpCode, rememberDevice);

        if (data.requires_2fa) {
            return data;
        }
        localStorage.setItem("access_token", data.access_token);
        localStorage.setItem("refresh_token", data.refresh_token);

        const me = await getMeRequest();
        setUser(me);

        return me;
    }


    async function logout() {
        const refreshToken = localStorage.getItem("refresh_token");

        try {
            if (refreshToken) {
                await logoutRequest(refreshToken);
            }
        } catch {
        } finally {
            localStorage.removeItem("access_token");
            localStorage.removeItem("refresh_token");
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
        refreshCurrentUser();
    }, []);

    useEffect(() => {
        const interval = setInterval(async () => {
            const refreshToken = localStorage.getItem("refresh_token");

            if (!refreshToken) {
                return;
            }

            try {
                const data = await refreshTokenRequest(refreshToken);

                localStorage.setItem("access_token", data.access_token);
                localStorage.setItem("refresh_token", data.refresh_token);

                clearApiCache();

                const me = await getMeRequest({ force: true });
                setUser(me);
            } catch {
                localStorage.removeItem("access_token");
                localStorage.removeItem("refresh_token");
                clearApiCache();
                setUser(null);
            }
        }, 10 * 60 * 1000);

        return () => clearInterval(interval);
    }, []);

    useEffect(() => {
        async function handleVisibilityChange() {
            if (document.visibilityState !== "visible") {
                return;
            }

            const refreshToken = localStorage.getItem("refresh_token");

            if (!refreshToken) {
                return;
            }

            try {
                const data = await refreshTokenRequest(refreshToken);

                localStorage.setItem("access_token", data.access_token);
                localStorage.setItem("refresh_token", data.refresh_token);

                clearApiCache();

                const me = await getMeRequest({ force: true });
                setUser(me);
            } catch {
                localStorage.removeItem("access_token");
                localStorage.removeItem("refresh_token");
                clearApiCache();
                setUser(null);
            }
        }

        document.addEventListener("visibilitychange", handleVisibilityChange);

        return () => {
            document.removeEventListener("visibilitychange", handleVisibilityChange);
        };
    }, []);

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);

    if (!context) {
        throw new Error("useAuth must be used inside AuthProvider");
    }

    return context;
}