import React, { Suspense, lazy } from "react";
import { createBrowserRouter, Navigate, Outlet } from "react-router-dom";
import { useAuth } from "./auth";
import LoadingLogo from "../shared/ui/LoadingLogo";

const LoginPage = lazy(() => import("./pages/LoginPage"));
const EmployeeWebAppRuntimePage = lazy(() => import("../modules/core/pages/EmployeeWebAppRuntimePage"));
const ProtectedApp = lazy(() => import("./ProtectedApp"));

function RouteFallback({ full = false }) {
    return <LoadingLogo full={full} />;
}

function ProtectedRoute() {
    const { isAuthenticated, isLoading } = useAuth();

    if (isLoading) return <RouteFallback full />;
    if (!isAuthenticated) return <Navigate to="/login" replace />;

    return (
        <Suspense fallback={<RouteFallback full />}>
            <ProtectedApp />
        </Suspense>
    );
}

function GuestRoute() {
    const { isAuthenticated, isLoading } = useAuth();

    if (isLoading) return <RouteFallback full />;
    if (isAuthenticated) return <Navigate to="/" replace />;

    return <Outlet />;
}

const router = createBrowserRouter([
    {
        path: "/employee-webapp",
        element: (
            <Suspense fallback={<RouteFallback full />}>
                <EmployeeWebAppRuntimePage />
            </Suspense>
        ),
    },
    {
        element: <GuestRoute />,
        children: [
            {
                path: "/login",
                element: (
                    <Suspense fallback={<RouteFallback full />}>
                        <LoginPage />
                    </Suspense>
                ),
            },
        ],
    },
    {
        path: "*",
        element: <ProtectedRoute />,
    },
]);

export default router;
