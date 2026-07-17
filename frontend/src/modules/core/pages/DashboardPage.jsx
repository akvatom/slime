import React, { useEffect, useState } from "react";
import Page from "../../../shared/ui/Page";
import Card from "../../../shared/ui/Card";
import Button from "../../../shared/ui/Button";
import Switch from "../../../shared/ui/Switch";
import { useTheme } from "../../../app/theme";
import {
    getNotificationsCountRequest,
    getNotificationsRequest,
} from "../api";

export default function DashboardPage() {
    const {
        theme,
        setTheme,
        resetTheme,
        accentColors,
        animationsEnabled,
        setAnimationsEnabled,
    } = useTheme();

    const [notificationCount, setNotificationCount] = useState({
        unread: 0,
        total: 0,
    });

    const [latestNotifications, setLatestNotifications] = useState([]);
    useEffect(() => {
        loadDashboardNotifications();
    }, []);

    async function loadDashboardNotifications() {
        try {
            const [countData, notificationsData] = await Promise.all([
                getNotificationsCountRequest(),
                getNotificationsRequest(3),
            ]);

            setNotificationCount(countData);
            setLatestNotifications(notificationsData);
        } catch {
            setNotificationCount({ unread: 0, total: 0 });
            setLatestNotifications([]);
        }
    }

    return (
        <Page
            title="Dashboard"
            subtitle="Overview of notifications, appearance and global interface effects"
            className="dashboard-page"
        >
            <Card title="Уведомления">
                <div className="dashboard-notifications">
                    <div className="dashboard-notification-summary">
                        <div>
                            <span>Непрочитанные</span>
                            <b>{notificationCount.unread}</b>
                        </div>

                        <div>
                            <span>Всего</span>
                            <b>{notificationCount.total}</b>
                        </div>
                    </div>

                    <div className="dashboard-notification-list">
                        {latestNotifications.map((item) => (
                            <div
                                key={item.id}
                                className={
                                    item.read
                                        ? "dashboard-notification-item"
                                        : "dashboard-notification-item dashboard-notification-item-unread"
                                }
                            >
                                <div>
                                    <b>{item.title}</b>
                                    {item.body && <p>{item.body}</p>}
                                </div>

                                <span>{item.module}</span>
                            </div>
                        ))}

                        {!latestNotifications.length && (
                            <div className="dashboard-notification-empty">
                                Уведомлений нет
                            </div>
                        )}
                    </div>
                </div>
            </Card>

            <Card title="Анимации интерфейса">
                <div className="dashboard-settings-grid">
                    <div className="theme-row">
                        <div>
                            <b>Глобальные эффекты</b>
                            <p>Отключает анимации и быстрые переходы во всём интерфейсе Slime.</p>
                        </div>

                        <Switch
                            checked={animationsEnabled}
                            onChange={setAnimationsEnabled}
                            label={animationsEnabled ? "Включены" : "Отключены"}
                        />
                    </div>
                </div>
            </Card>

            <Card title="Внешний вид">
                <div className="theme-settings">
                    <div className="theme-row">
                        <div>
                            <b>Тема</b>
                            <p>Выберите светлый или тёмный режим интерфейса.</p>
                        </div>

                        <div className="theme-mode-toggle">
                            <Button
                                variant={theme.theme === "classic-dark" ? "primary" : "secondary"}
                                onClick={() => setTheme({ theme: "classic-dark" })}
                            >
                                Classic Dark
                            </Button>

                            <Button
                                variant={theme.theme === "classic-light" ? "primary" : "secondary"}
                                onClick={() => setTheme({ theme: "classic-light" })}
                            >
                                Classic Light
                            </Button>

                            <Button
                                variant={theme.theme === "midnight" ? "primary" : "secondary"}
                                onClick={() => setTheme({ theme: "midnight" })}
                            >
                                Midnight
                            </Button>

                            <Button
                                variant={theme.theme === "graphite" ? "primary" : "secondary"}
                                onClick={() => setTheme({ theme: "graphite" })}
                            >
                                Graphite
                            </Button>
                        </div>
                    </div>

                    <div className="theme-row">
                        <div>
                            <b>Акцентный цвет</b>
                            <p>Цвет кнопок, активных элементов и фокуса.</p>
                        </div>

                        <div className="accent-grid">
                            {Object.entries(accentColors).map(([key, color]) => (
                                <button
                                    key={key}
                                    type="button"
                                    className={
                                        theme.accent === key
                                            ? "accent-option accent-option-active"
                                            : "accent-option"
                                    }
                                    style={{ "--accent-preview": color.primary }}
                                    onClick={() => setTheme({ accent: key })}
                                    title={color.label}
                                >
                                    <span />
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="theme-actions">
                        <Button variant="secondary" onClick={resetTheme}>
                            Сбросить тему
                        </Button>
                    </div>
                </div>
            </Card>
        </Page>
    );
}
