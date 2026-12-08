import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "./auth";
import AppLayout from "../widgets/layout/AppLayout";
import { loadEnabledModules } from "../modules/registry";
import DashboardPage from "../modules/core/pages/DashboardPage";
import ForbiddenPage from "./pages/errors/ForbiddenPage";
import NotFoundPage from "./pages/errors/NotFoundPage";
import LoadingLogo from "../shared/ui/LoadingLogo";

function RouteFallback({ full = false }) {
    return <LoadingLogo full={full} inline={!full} />;
}

function routeHasAccess(route, hasFlag) {
    if (!route) return false;
    if (route.requiredFlag && !hasFlag(route.requiredFlag)) return false;
    if (Array.isArray(route.requiredAllFlags) && route.requiredAllFlags.length
        && !route.requiredAllFlags.every((flag) => hasFlag(flag))) return false;
    if (Array.isArray(route.requiredAnyFlags) && route.requiredAnyFlags.length) {
        return route.requiredAnyFlags.some((flag) => hasFlag(flag));
    }
    return true;
}

function getModuleRoutes(modules) {
    const routes = [];

    for (const module of modules) {
        for (const route of module.routes || []) {
            routes.push({
                ...route,
                module,
            });
        }
    }

    return routes;
}

export default function ProtectedApp() {
    const { hasFlag } = useAuth();
    const location = useLocation();
    const [modules, setModules] = useState([]);
    const [modulesLoading, setModulesLoading] = useState(true);
    const [modulesError, setModulesError] = useState(null);

    useEffect(() => {
        let cancelled = false;

        async function loadModules() {
            try {
                const loadedModules = await loadEnabledModules();
                if (!cancelled) {
                    setModules(loadedModules);
                    setModulesError(null);
                }
            } catch (error) {
                if (!cancelled) {
                    setModulesError(error);
                }
            } finally {
                if (!cancelled) {
                    setModulesLoading(false);
                }
            }
        }

        loadModules();

        return () => {
            cancelled = true;
        };
    }, []);

    const routes = useMemo(() => getModuleRoutes(modules), [modules]);
    const activeRoute = routes.find((route) => route.path === location.pathname);

    useEffect(() => {
        let cancelled = false;

        async function loadActiveModuleStyles() {
            if (!activeRoute?.module?.styles?.length) return;

            for (const loadStyle of activeRoute.module.styles) {
                if (cancelled || typeof loadStyle !== "function") return;
                await loadStyle();
            }
        }

        loadActiveModuleStyles();

        return () => {
            cancelled = true;
        };
    }, [activeRoute]);

    if (modulesLoading) {
        return <RouteFallback full />;
    }

    if (modulesError) {
        return <ForbiddenPage />;
    }

    let content;

    if (location.pathname === "/") {
        content = <DashboardPage />;
    } else if (!activeRoute) {
        content = <NotFoundPage />;
    } else if (!routeHasAccess(activeRoute, hasFlag)) {
        content = <ForbiddenPage />;
    } else {
        const Component = activeRoute.component;
        content = <Component />;
    }

    if (activeRoute?.standalone) {
        return <Suspense fallback={<RouteFallback full />}>{content}</Suspense>;
    }

    return (
        <AppLayout modules={modules}>
            <Suspense fallback={<RouteFallback />}>
                <div key={location.pathname} className="route-wave-frame">
                    {content}
                </div>
            </Suspense>
        </AppLayout>
    );
}
