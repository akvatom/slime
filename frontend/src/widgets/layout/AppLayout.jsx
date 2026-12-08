import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { Bell, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Github, Home, Instagram, Menu, Send, X } from "lucide-react";
import { useAuth } from "../../app/auth";
import { useI18n } from "../../app/i18n";
import { branding } from "../../app/branding";
import SlimeLogo from "../../shared/ui/SlimeLogo";
import { triggerSlimeSplash } from "../../shared/ui/slimeSplash";
import Button from "../../shared/ui/Button";
import { focusElement, topModal } from "../../shared/ui/modalScope";
import {
    getNotificationsCountRequest,
    getNotificationsRequest,
    markNotificationReadRequest,
    markAllNotificationsReadRequest,
} from "../../modules/core/api";

const NOTIFICATION_SETTINGS_KEY = "slime_notification_settings";

function getNotificationSettings() {
    try {
        const raw = localStorage.getItem(NOTIFICATION_SETTINGS_KEY);

        if (!raw) {
            return {
                enabled: true,
                sound: false,
            };
        }

        return {
            enabled: true,
            sound: false,
            ...JSON.parse(raw),
        };
    } catch {
        return {
            enabled: true,
            sound: false,
        };
    }
}

function playNotificationSound() {
    try {
        const audioContext = new AudioContext();
        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();

        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(880, audioContext.currentTime);

        gain.gain.setValueAtTime(0.08, audioContext.currentTime);
        gain.gain.exponentialRampToValueAtTime(
            0.001,
            audioContext.currentTime + 0.18,
        );

        oscillator.connect(gain);
        gain.connect(audioContext.destination);

        oscillator.start();
        oscillator.stop(audioContext.currentTime + 0.18);
    } catch {
        // ignore
    }
}


function playSlimePressSound() {
    try {
        const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;

        if (!AudioContextConstructor) {
            return;
        }

        const audioContext = new AudioContextConstructor();
        const mainOscillator = audioContext.createOscillator();
        const wobbleOscillator = audioContext.createOscillator();
        const filter = audioContext.createBiquadFilter();
        const gain = audioContext.createGain();
        const wobbleGain = audioContext.createGain();
        const now = audioContext.currentTime;

        mainOscillator.type = "triangle";
        mainOscillator.frequency.setValueAtTime(116, now);
        mainOscillator.frequency.exponentialRampToValueAtTime(54, now + 0.18);

        wobbleOscillator.type = "sine";
        wobbleOscillator.frequency.setValueAtTime(9, now);
        wobbleGain.gain.setValueAtTime(18, now);

        wobbleOscillator.connect(wobbleGain);
        wobbleGain.connect(mainOscillator.frequency);

        filter.type = "lowpass";
        filter.frequency.setValueAtTime(720, now);
        filter.frequency.exponentialRampToValueAtTime(220, now + 0.2);
        filter.Q.setValueAtTime(6, now);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.12, now + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

        mainOscillator.connect(filter);
        filter.connect(gain);
        gain.connect(audioContext.destination);

        mainOscillator.start(now);
        wobbleOscillator.start(now);
        mainOscillator.stop(now + 0.24);
        wobbleOscillator.stop(now + 0.24);

        window.setTimeout(() => {
            audioContext.close?.();
        }, 420);
    } catch {
        // ignore sound issues
    }
}

function routeHasAccess(route, hasFlag) {
    if (route.requiredFlag && !hasFlag(route.requiredFlag)) return false;
    if (Array.isArray(route.requiredAllFlags) && route.requiredAllFlags.length
        && !route.requiredAllFlags.every((flag) => hasFlag(flag))) return false;
    if (Array.isArray(route.requiredAnyFlags) && route.requiredAnyFlags.length) {
        return route.requiredAnyFlags.some((flag) => hasFlag(flag));
    }
    return true;
}

function getVisibleModules(modules, hasFlag) {
    const visible = modules
        .map((module) => {
            const visibleRoutes = (module.routes || []).filter((route) => !route.navHidden && routeHasAccess(route, hasFlag));
            return { ...module, visibleRoutes };
        })
        .filter((module) => module.visibleRoutes.length > 0);

    const result = [];
    const grouped = new Map();
    for (const module of visible) {
        const group = module.navigationGroup;
        if (!group?.key) {
            result.push(module);
            continue;
        }
        let target = grouped.get(group.key);
        if (!target) {
            target = {
                key: group.key,
                title: group.title || module.title,
                icon: group.icon || module.icon,
                collapsedIcon: group.collapsedIcon || group.icon || module.collapsedIcon || module.icon,
                forceRouteGroup: true,
                visibleRoutes: [],
            };
            grouped.set(group.key, target);
            result.push(target);
        }
        target.visibleRoutes.push(...module.visibleRoutes.map((route) => ({ ...route, sourceModuleKey: module.key })));
    }
    return result;
}

function CollapsedModuleMenu({ menu, menuRef, onClose }) {
    if (!menu?.module?.visibleRoutes?.length || !menu.anchorRect) return null;

    const viewportPadding = 10;
    const gap = 8;
    const rowHeight = 42;
    const availableHeight = Math.max(rowHeight, window.innerHeight - (viewportPadding * 2));
    const menuGap = 4;
    const maxRows = Math.max(1, Math.floor((availableHeight - 16 + menuGap) / (rowHeight + menuGap)));
    const rows = Math.min(menu.module.visibleRoutes.length, maxRows);
    const columns = Math.max(1, Math.ceil(menu.module.visibleRoutes.length / rows));
    const desiredWidth = (columns * 220) + 16 + ((columns - 1) * menuGap);
    const width = Math.min(desiredWidth, Math.max(120, window.innerWidth - (viewportPadding * 2)));
    const height = Math.min((rows * rowHeight) + 16 + ((rows - 1) * menuGap), availableHeight);
    const columnWidth = Math.max(0, (width - 16 - ((columns - 1) * menuGap)) / columns);

    let left = menu.anchorRect.right + gap;
    if (left + width > window.innerWidth - viewportPadding) {
        left = menu.anchorRect.left - width - gap;
    }
    left = Math.max(viewportPadding, Math.min(left, window.innerWidth - width - viewportPadding));
    const top = Math.max(
        viewportPadding,
        Math.min(menu.anchorRect.top, window.innerHeight - height - viewportPadding),
    );

    return createPortal(
        <div
            ref={menuRef}
            className="sidebar-collapsed-menu"
            style={{
                left,
                top,
                width,
                gridTemplateRows: `repeat(${rows}, ${rowHeight}px)`,
                gridAutoColumns: `${columnWidth}px`,
            }}
            role="menu"
            aria-label={menu.module.title}
        >
            {menu.module.visibleRoutes.map((route) => {
                const RouteIcon = route.icon;
                return (
                    <NavLink
                        key={route.key}
                        to={route.path}
                        role="menuitem"
                        title={`${menu.module.title} / ${route.navLabel}`}
                        onPointerDown={triggerSlimeSplash}
                        onClick={onClose}
                        className={({ isActive }) => `sidebar-collapsed-menu-item slime-interactive ${isActive ? "active" : ""}`}
                    >
                        <span className="sidebar-icon">{RouteIcon ? <RouteIcon size={17} /> : null}</span>
                        <span>{route.navLabel}</span>
                    </NavLink>
                );
            })}
        </div>,
        document.body,
    );
}


function Clock() {
    const { intlLocale } = useI18n();
    const [time, setTime] = useState("");

    useEffect(() => {
        function updateTime() {
            const now = new Date();
            const formatted = now.toLocaleTimeString(intlLocale, {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
            });

            setTime(formatted);
        }

        updateTime();

        const interval = setInterval(updateTime, 1000);
        return () => clearInterval(interval);
    }, [intlLocale]);

    return <div className="topbar-clock">{time}</div>;
}


function DeveloperCoreModal({ closing = false, onClose }) {
    return (
        <div
            className={`developer-modal-backdrop ${closing ? "developer-modal-backdrop-out" : "developer-modal-backdrop-in"}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="developer-core-title"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                    onClose();
                }
            }}
        >
            <div
                className={`developer-modal-shell ${closing ? "developer-modal-shell-out" : "developer-modal-shell-in"}`}
                onMouseDown={(event) => event.stopPropagation()}
            >
                <div className="developer-modal">
                    <button
                        type="button"
                        className="developer-modal-close slime-interactive"
                        onPointerDown={triggerSlimeSplash}
                        onClick={onClose}
                        aria-label="Закрыть"
                    >
                        <X size={18} />
                    </button>

                    <div className="developer-modal-logo" aria-hidden="true">
                        <SlimeLogo />
                    </div>

                    <p className="developer-modal-kicker">Platform Core</p>
                    <h2 id="developer-core-title">Developer Info</h2>
                    <p>
                        Developer who makes with soul, discovers zen in learning something new, contacts for communication below.
                    </p>

                    <div className="developer-modal-author-card">
                        <span>Developer</span>
                        <b>Omar Akhmetov</b>
                        <small>@akvatom</small>
                    </div>

                    <div className="developer-social-links" aria-label="Ссылки разработчика">
                        <a href="https://t.me/akvatom" target="_blank" rel="noreferrer">
                            <Send size={18} />
                            <span>Telegram</span>
                        </a>
                        <a href="https://instagr.am/akvatom" target="_blank" rel="noreferrer">
                            <Instagram size={18} />
                            <span>Instagram</span>
                        </a>
                        <a href="https://github.com/akvatom" target="_blank" rel="noreferrer">
                            <Github size={18} />
                            <span>GitHub</span>
                        </a>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function AppLayout({ children = null, modules = [] }) {
    const { user, logout, hasFlag } = useAuth();
    const { intlLocale, language } = useI18n();
    const location = useLocation();

    const [desktopCollapsed, setDesktopCollapsed] = useState(() => localStorage.getItem("sidebar_collapsed") === "true");
    const [isMobile, setIsMobile] = useState(() => window.matchMedia("(max-width: 960px)").matches);
    const [mobileOpen, setMobileOpen] = useState(false);
    const drawerOpen = isMobile && mobileOpen;
    const isCollapsed = !isMobile && desktopCollapsed;
    const mobileToggleRef = useRef(null);
    const sidebarRef = useRef(null);
    const drawerCloseRef = useRef(null);
    const wasDrawerOpen = useRef(false);
    const mobileLabel = language === "ru" ? "Открыть меню" : "Open menu";
    const closeLabel = language === "ru" ? "Закрыть меню" : "Close menu";
    const navLabel = language === "ru" ? "Навигация" : "Navigation";

    useEffect(() => {
        const mq = window.matchMedia("(max-width: 960px)");
        const update = () => { setIsMobile(mq.matches); setMobileOpen(false); };
        mq.addEventListener("change", update);
        return () => mq.removeEventListener("change", update);
    }, []);
    useEffect(() => { setMobileOpen(false); }, [location.pathname]);
    useEffect(() => {
        if (!drawerOpen) {
            if (wasDrawerOpen.current && isMobile) focusElement(mobileToggleRef.current);
            wasDrawerOpen.current = false;
            return undefined;
        }
        wasDrawerOpen.current = true;
        focusElement(drawerCloseRef.current);
        function handleKey(event) {
            if (event.defaultPrevented || topModal()) return;
            if (event.key === "Escape") { event.preventDefault(); setMobileOpen(false); }
            if (event.key === "Tab") {
                const controls = Array.from(sidebarRef.current?.querySelectorAll('a[href],button:not(:disabled)') || []).filter(el => el.getClientRects().length);
                if (!controls.length) return;
                const index = controls.indexOf(document.activeElement);
                if (index < 0 || (event.shiftKey ? index === 0 : index === controls.length - 1)) {
                    event.preventDefault(); focusElement(event.shiftKey ? controls.at(-1) : controls[0]);
                }
            }
        }
        window.addEventListener("keydown", handleKey);
        return () => window.removeEventListener("keydown", handleKey);
    }, [drawerOpen, isMobile]);
    const [collapsedGroups, setCollapsedGroups] = useState({});
    const [collapsedModuleMenu, setCollapsedModuleMenu] = useState(null);

    const visibleModules = useMemo(() => getVisibleModules(modules, hasFlag), [modules, hasFlag]);

    const [notificationsOpen, setNotificationsOpen] = useState(false);
    const [notifications, setNotifications] = useState([]);
    const [notificationCount, setNotificationCount] = useState({
        unread: 0,
        total: 0,
    });
    const notificationCountRef = useRef(notificationCount);
    const collapsedModuleMenuRef = useRef(null);
    const notificationCloseTimerRef = useRef(null);
    const brandClickTimesRef = useRef([]);
    const brandLongPressTimerRef = useRef(null);
    const brandLongPressTriggeredRef = useRef(false);
    const slimeMeltdownTimerRef = useRef(null);
    const developerModalCloseTimerRef = useRef(null);
    const [notificationPanelClosing, setNotificationPanelClosing] = useState(false);
    const [developerModalOpen, setDeveloperModalOpen] = useState(false);
    const [developerModalClosing, setDeveloperModalClosing] = useState(false);
    useEffect(() => { if (developerModalOpen) setMobileOpen(false); }, [developerModalOpen]);

    useEffect(() => {
        notificationCountRef.current = notificationCount;
    }, [notificationCount]);

    useEffect(() => () => {
        window.clearTimeout(notificationCloseTimerRef.current);
        window.clearTimeout(brandLongPressTimerRef.current);
        window.clearTimeout(slimeMeltdownTimerRef.current);
        window.clearTimeout(developerModalCloseTimerRef.current);
        document.documentElement.classList.remove("slime-meltdown-active");
    }, []);

    useEffect(() => {
        if (!developerModalOpen) {
            return undefined;
        }

        function handleKeyDown(event) {
            if (event.key === "Escape") {
                closeDeveloperModal();
            }
        }

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [developerModalOpen]);


    useEffect(() => {
        const savedGroups = localStorage.getItem("sidebar_collapsed_groups");
        if (savedGroups) {
            try {
                setCollapsedGroups(JSON.parse(savedGroups));
            } catch {
                setCollapsedGroups({});
            }
        }
    }, []);

    useEffect(() => {
        localStorage.setItem("sidebar_collapsed", String(desktopCollapsed));
    }, [desktopCollapsed]);

    useEffect(() => {
        localStorage.setItem("sidebar_collapsed_groups", JSON.stringify(collapsedGroups));
    }, [collapsedGroups]);

    useEffect(() => {
        setCollapsedModuleMenu(null);
    }, [location.pathname, isCollapsed, isMobile]);

    useEffect(() => {
        if (!collapsedModuleMenu) return undefined;

        function closeOnOutside(event) {
            if (collapsedModuleMenuRef.current?.contains(event.target)) return;
            if (event.target?.closest?.("[data-collapsed-module-trigger='true']")) return;
            setCollapsedModuleMenu(null);
        }

        function closeMenu() {
            setCollapsedModuleMenu(null);
        }

        function closeOnEscape(event) {
            if (event.key === "Escape") closeMenu();
        }

        document.addEventListener("mousedown", closeOnOutside);
        window.addEventListener("resize", closeMenu);
        window.addEventListener("scroll", closeMenu, true);
        window.addEventListener("keydown", closeOnEscape);
        return () => {
            document.removeEventListener("mousedown", closeOnOutside);
            window.removeEventListener("resize", closeMenu);
            window.removeEventListener("scroll", closeMenu, true);
            window.removeEventListener("keydown", closeOnEscape);
        };
    }, [collapsedModuleMenu]);

    function openCollapsedModuleMenu(module, element) {
        const rect = element.getBoundingClientRect();
        setCollapsedModuleMenu((current) => (current?.module?.key === module.key
            ? null
            : {
                module,
                anchorRect: {
                    top: rect.top,
                    left: rect.left,
                    right: rect.right,
                    bottom: rect.bottom,
                },
            }));
    }

    function isModuleActive(module) {
        return module.visibleRoutes.some((route) => location.pathname === route.path);
    }

    function toggleGroup(moduleKey) {
        setCollapsedGroups((prev) => ({
            ...prev,
            [moduleKey]: !prev[moduleKey],
        }));
    }

    function startSlimeMeltdown() {
        document.documentElement.classList.remove("slime-meltdown-active");
        window.clearTimeout(slimeMeltdownTimerRef.current);

        window.requestAnimationFrame(() => {
            document.documentElement.classList.add("slime-meltdown-active");
        });

        slimeMeltdownTimerRef.current = window.setTimeout(() => {
            document.documentElement.classList.remove("slime-meltdown-active");
        }, 9000);
    }

    function openDeveloperModal() {
        window.clearTimeout(developerModalCloseTimerRef.current);
        setDeveloperModalClosing(false);
        setDeveloperModalOpen(true);
    }

    function closeDeveloperModal() {
        if (!developerModalOpen || developerModalClosing) {
            return;
        }

        setDeveloperModalClosing(true);
        window.clearTimeout(developerModalCloseTimerRef.current);
        developerModalCloseTimerRef.current = window.setTimeout(() => {
            setDeveloperModalOpen(false);
            setDeveloperModalClosing(false);
        }, 260);
    }

    function clearBrandLongPress() {
        window.clearTimeout(brandLongPressTimerRef.current);
        brandLongPressTimerRef.current = null;
    }

    function handleBrandPointerDown(event) {
        triggerSlimeSplash(event);
        playSlimePressSound();
        brandLongPressTriggeredRef.current = false;
        clearBrandLongPress();

        brandLongPressTimerRef.current = window.setTimeout(() => {
            brandLongPressTriggeredRef.current = true;
            openDeveloperModal();
        }, 10000);
    }

    function handleBrandPointerUp() {
        clearBrandLongPress();
    }

    function handleBrandClick() {
        if (brandLongPressTriggeredRef.current) {
            brandLongPressTriggeredRef.current = false;
            return;
        }

        const now = Date.now();
        brandClickTimesRef.current = [...brandClickTimesRef.current, now].filter(
            (clickedAt) => now - clickedAt <= 1000,
        );

        if (brandClickTimesRef.current.length >= 8) {
            brandClickTimesRef.current = [];
            startSlimeMeltdown();
        }
    }

    function closeNotifications() {
        if (!notificationsOpen || notificationPanelClosing) {
            return;
        }

        setNotificationPanelClosing(true);
        window.clearTimeout(notificationCloseTimerRef.current);
        notificationCloseTimerRef.current = window.setTimeout(() => {
            setNotificationsOpen(false);
            setNotificationPanelClosing(false);
        }, 240);
    }



    async function loadNotificationCount() {
        const settings = getNotificationSettings();

        if (!settings.enabled) {
            setNotificationCount({ unread: 0, total: 0 });
            return;
        }

        try {
            const data = await getNotificationsCountRequest();
            const prevUnread = notificationCountRef.current.unread || 0;

            setNotificationCount(data);

            const settings = getNotificationSettings();

            if (settings.sound && data.unread > prevUnread) {
                playNotificationSound();
            }

            setNotificationCount(data);
        } catch {
            setNotificationCount({ unread: 0, total: 0 });
        }
    }

    useEffect(() => {
        loadNotificationCount();

        const interval = window.setInterval(loadNotificationCount, 30000);
        const handleVisibility = () => {
            if (document.visibilityState === "visible") {
                loadNotificationCount();
            }
        };

        window.addEventListener("focus", loadNotificationCount);
        document.addEventListener("visibilitychange", handleVisibility);

        return () => {
            window.clearInterval(interval);
            window.removeEventListener("focus", loadNotificationCount);
            document.removeEventListener("visibilitychange", handleVisibility);
        };
    }, []);

    async function openNotifications() {
        const settings = getNotificationSettings();

        if (!settings.enabled) {
            return;
        }

        window.clearTimeout(notificationCloseTimerRef.current);
        setNotificationPanelClosing(false);
        setNotificationsOpen(true);

        try {
            const data = await getNotificationsRequest(20);
            setNotifications(data);
            await loadNotificationCount();
        } catch {
            setNotifications([]);
        }
    }

    async function toggleNotifications() {
        if (notificationsOpen) {
            closeNotifications();
            return;
        }

        await openNotifications();
    }

    async function handleMarkRead(notification) {
        if (!notification?.id) return;

        try {
            await markNotificationReadRequest(notification.id);

            if (notification.link) {
                window.location.href = notification.link;
                return;
            }

            const data = await getNotificationsRequest(20);
            setNotifications(data);
            await loadNotificationCount();
        } catch {
            // ignore
        }
    }

    async function handleMarkAllRead() {
        try {
            await markAllNotificationsReadRequest();
            const data = await getNotificationsRequest(20);
            setNotifications(data);
            await loadNotificationCount();
        } catch {
            // ignore
        }
    }

    const notificationSettings = getNotificationSettings();

    return (
        <div className={`app-shell ${isCollapsed ? "app-shell-collapsed" : ""} ${drawerOpen ? "app-shell-drawer-open" : ""}`}>
            {drawerOpen && <div className="mobile-sidebar-backdrop" aria-hidden="true" onClick={() => setMobileOpen(false)} />}
            <aside ref={sidebarRef} id="slime-main-navigation" className={`sidebar ${isCollapsed ? "sidebar-collapsed" : ""}`}
                role={drawerOpen ? "dialog" : undefined} aria-modal={drawerOpen || undefined} aria-label={navLabel}>

                <div className="sidebar-top">
                    <div className="brand-wrap">
                        {!isCollapsed && (
                            <button
                                type="button"
                                className="brand brand-clickable slime-interactive"
                                onPointerDown={handleBrandPointerDown}
                                onPointerUp={handleBrandPointerUp}
                                onPointerCancel={handleBrandPointerUp}
                                onPointerLeave={handleBrandPointerUp}
                                onClick={handleBrandClick}
                                aria-label={branding.navbarTitle}
                            >
                                <span className="brand-slime-logo" aria-hidden="true"><SlimeLogo /></span>
                                <span>{branding.navbarTitle}</span>
                            </button>
                        )}
                        <button
                            ref={drawerCloseRef}
                            className="sidebar-toggle slime-interactive"
                            type="button"
                            onPointerDown={triggerSlimeSplash}
                            onClick={() => isMobile ? setMobileOpen(false) : setDesktopCollapsed((prev) => !prev)}
                            aria-label={isMobile ? closeLabel : (isCollapsed ? "Развернуть меню" : "Свернуть меню")}
                        >
                            {isMobile ? <X size={20} /> : isCollapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
                        </button>
                    </div>
                </div>

                <nav className="sidebar-group" aria-label={navLabel} onClick={(event) => { if (isMobile && event.target.closest("a[href]")) setMobileOpen(false); }}>
                    <NavLink
                        to="/"
                        end
                        className={({ isActive }) =>
                            `sidebar-link sidebar-link-with-icon slime-interactive ${isActive ? "active" : ""}`
                        }
                        title={isCollapsed ? "Dashboard" : undefined}
                        onPointerDown={triggerSlimeSplash}
                    >
                        <span className="sidebar-icon">
                            <Home size={18} />
                        </span>
                        {!isCollapsed && <span>Dashboard</span>}
                    </NavLink>

                    {visibleModules.map((module) => {
                        const moduleIcon = module.icon;
                        const moduleCollapsedIcon = module.collapsedIcon || module.icon;
                        const groupIsCollapsed = !!collapsedGroups[module.key];

                        if (module.visibleRoutes.length === 1 && (!module.forceRouteGroup || isCollapsed)) {
                            const route = module.visibleRoutes[0];
                            const Icon = isCollapsed
                                ? moduleCollapsedIcon
                                : (route.icon || moduleIcon || moduleCollapsedIcon);

                            return (
                                <NavLink
                                    key={route.key}
                                    to={route.path}
                                    className={({ isActive }) =>
                                        `sidebar-link sidebar-link-with-icon slime-interactive ${isActive ? "active" : ""}`
                                    }
                                    title={`${module.title} / ${route.navLabel}`}
                                    onPointerDown={triggerSlimeSplash}
                                >
                                    <span className="sidebar-icon">
                                        {Icon ? <Icon size={18} /> : null}
                                    </span>

                                    {!isCollapsed && (
                                        <span>{module.title} / {route.navLabel}</span>
                                    )}
                                </NavLink>
                            );
                        }

                        if (isCollapsed) {
                            const Icon = moduleCollapsedIcon || moduleIcon;

                            return (
                                <button
                                    key={module.key}
                                    type="button"
                                    data-collapsed-module-trigger="true"
                                    className={`sidebar-link sidebar-link-with-icon sidebar-link-collapsed-group sidebar-collapsed-group-button slime-interactive ${isModuleActive(module) ? "active" : ""}`}
                                    title={module.title}
                                    aria-haspopup="menu"
                                    aria-expanded={collapsedModuleMenu?.module?.key === module.key}
                                    onPointerDown={triggerSlimeSplash}
                                    onClick={(event) => openCollapsedModuleMenu(module, event.currentTarget)}
                                >
                                    <span className="sidebar-icon">
                                        {Icon ? <Icon size={18} /> : null}
                                    </span>
                                </button>
                            );
                        }

                        return (
                            <div
                                key={module.key}
                                className={`sidebar-module ${isModuleActive(module) ? "sidebar-module-active" : ""}`}
                            >
                                <button
                                    type="button"
                                    className="sidebar-module-toggle slime-interactive"
                                    onPointerDown={triggerSlimeSplash}
                                    onClick={() => toggleGroup(module.key)}
                                    title={module.title}
                                    aria-expanded={!groupIsCollapsed}
                                >
                                    <div className="sidebar-module-title-left">
                                        {moduleIcon && (() => {
                                            const ModuleIcon = moduleIcon;

                                            return (
                                                <span className="sidebar-icon sidebar-module-icon">
                                                    <ModuleIcon size={16} />
                                                </span>
                                            );
                                        })()}
                                        <span className="sidebar-module-title">
                                            {module.title}
                                        </span>
                                    </div>

                                    <span className="sidebar-module-chevron">
                                        {groupIsCollapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
                                    </span>
                                </button>

                                {!groupIsCollapsed && (
                                    <div className="sidebar-module-routes">
                                        {module.visibleRoutes.map((route) => {
                                            const RouteIcon = route.icon;

                                            return (
                                                <NavLink
                                                    key={route.key}
                                                    to={route.path}
                                                    title={`${module.title} / ${route.navLabel}`}
                                                    onPointerDown={triggerSlimeSplash}
                                                    className={({ isActive }) =>
                                                        `sidebar-link sidebar-link-nested slime-interactive ${isActive ? "active" : ""}`
                                                    }
                                                >
                                                    {RouteIcon && (
                                                        <span className="sidebar-icon">
                                                            <RouteIcon size={16} />
                                                        </span>
                                                    )}
                                                    <span>{route.navLabel}</span>
                                                </NavLink>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </nav>
                {branding.showPoweredBy && (
                    <div className="sidebar-branding">
                        {branding.poweredByText}
                    </div>
                )}
            </aside>

            <CollapsedModuleMenu
                menu={collapsedModuleMenu}
                menuRef={collapsedModuleMenuRef}
                onClose={() => setCollapsedModuleMenu(null)}
            />

            <div className="content-shell" inert={drawerOpen || undefined}>
                <header className="topbar">
                    <div className="topbar-left">
                        {isMobile && <button ref={mobileToggleRef} type="button" className="mobile-sidebar-toggle slime-interactive" aria-label={mobileLabel} aria-controls="slime-main-navigation" aria-expanded={drawerOpen} onClick={() => setMobileOpen(true)}><Menu size={22} aria-hidden="true" /></button>}
                        <Clock />
                    </div>

                    <div className="topbar-user">
                        {notificationSettings.enabled && (
                            <div className="notification-widget">
                                <button
                                    type="button"
                                    className={`notification-button slime-interactive ${notificationCount.unread > 0 ? "notification-button-unread" : ""}`}
                                    onPointerDown={triggerSlimeSplash}
                                    onClick={toggleNotifications}
                                    title="Уведомления"
                                >
                                    <Bell size={18} />

                                    {notificationCount.unread > 0 && (
                                        <span className="notification-badge">
                                            {notificationCount.unread > 99 ? "99+" : notificationCount.unread}
                                        </span>
                                    )}
                                </button>

                                {notificationsOpen && (
                                    <div className={`notification-panel ${notificationPanelClosing ? "notification-panel-out" : "notification-panel-in"}`}>
                                        <div className="notification-panel-header">
                                            <div>
                                                <b>Уведомления</b>
                                                <span>{notificationCount.unread} непрочитанных</span>
                                            </div>

                                            <button
                                                type="button"
                                                className="notification-close slime-interactive"
                                                onPointerDown={triggerSlimeSplash}
                                                onClick={closeNotifications}
                                            >
                                                ×
                                            </button>
                                        </div>

                                        <div className="notification-list">
                                            {notifications.map((item) => (
                                                <button
                                                    key={item.id}
                                                    type="button"
                                                    className={
                                                        item.read
                                                            ? "notification-item"
                                                            : "notification-item notification-item-unread"
                                                    }
                                                    onClick={() => handleMarkRead(item)}
                                                >
                                                    <div className="notification-item-title">
                                                        {item.title}
                                                    </div>

                                                    {item.body && (
                                                        <div className="notification-item-body">
                                                            {item.body}
                                                        </div>
                                                    )}

                                                    <div className="notification-item-meta">
                                                        <span>{item.module}</span>
                                                        <span>{item.created_at ? new Intl.DateTimeFormat(intlLocale, { dateStyle: "short", timeStyle: "short" }).format(new Date(item.created_at)) : ""}</span>
                                                    </div>
                                                </button>
                                            ))}

                                            {!notifications.length && (
                                                <div className="notification-empty">
                                                    Уведомлений нет
                                                </div>
                                            )}
                                        </div>

                                        {notifications.length > 0 && (
                                            <div className="notification-panel-footer">
                                                <button
                                                    type="button"
                                                    className="notification-mark-all slime-interactive"
                                                    onPointerDown={triggerSlimeSplash}
                                                    onClick={handleMarkAllRead}
                                                >
                                                    Прочитать все
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}
                        <span>{user?.full_name}</span>
                        <Button variant="secondary" onClick={logout}>
                            Logout
                        </Button>
                    </div>
                </header>

                {children || <Outlet />}
            </div>

            {developerModalOpen && (
                <DeveloperCoreModal
                    closing={developerModalClosing}
                    onClose={closeDeveloperModal}
                />
            )}
        </div>
    );
}