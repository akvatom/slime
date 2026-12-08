import React, { Suspense, lazy } from "react";
import { createBrowserRouter, Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "./auth";
import { articleLoginTarget } from "../shared/navigation/articleLinks";
import LoadingLogo from "../shared/ui/LoadingLogo";

const LoginPage = lazy(() => import("./pages/LoginPage"));
const EmployeeWebAppRuntimePage = lazy(() => import("../modules/core/pages/EmployeeWebAppRuntimePage"));
const ProtectedApp = lazy(() => import("./ProtectedApp"));

function RouteFallback({ full = false }) {
    return <LoadingLogo full={full} />;
}

function ProtectedRoute() {
    const location = useLocation();
    const { isAuthenticated, isLoading } = useAuth();

    if (isLoading) return <RouteFallback full />;
    if (!isAuthenticated) {
        const next = articleLoginTarget(`${location.pathname}${location.search}`);
        return <Navigate to={next === "/" ? "/login" : `/login?${new URLSearchParams({ next })}`} replace />;
    }

    return (
        <Suspense fallback={<RouteFallback full />}>
            <ProtectedApp />
        </Suspense>
    );
}

function GuestRoute() {
    const location = useLocation();
    const { isAuthenticated, isLoading } = useAuth();

    if (isLoading) return <RouteFallback full />;
    if (isAuthenticated) return <Navigate to={articleLoginTarget(new URLSearchParams(location.search).get("next"))} replace />;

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
