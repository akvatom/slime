import React, { useEffect, useState } from "react";
import {
    getSessionsRequest,
    revokeSessionRequest,
    revokeAllUserSessionsRequest,
} from "../api";
import Page from "../../../shared/ui/Page";
import { FloatingAlerts } from "../../../shared/ui/Toast";
import Card from "../../../shared/ui/Card";
import Button from "../../../shared/ui/Button";
import Field from "../../../shared/ui/Field";
import TableShell from "../../../shared/ui/TableShell";
import TextInput from "../../../shared/ui/TextInput";
import LoadingLogo from "../../../shared/ui/LoadingLogo";
import { useAuth } from "../../../app/auth";
import Badge from "../../../shared/ui/Badge";

export default function SessionsPage() {
    const { hasFlag } = useAuth();
    const canManageSessions = hasFlag("sessions_manage");
    const [sessions, setSessions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [filters, setFilters] = useState({
        user: "",
        ip: "",
        role: "",
        browser: "",
        device: "",
    });

    async function loadSessions() {
        setLoading(true);
        setError("");

        try {
            const data = await getSessionsRequest(filters);
            setSessions(data);
        } catch (err) {
            setError(err.message || "Не удалось загрузить сессии");
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        loadSessions();
    }, []);

    function handleChange(event) {
        const { name, value } = event.target;

        setFilters((prev) => ({
            ...prev,
            [name]: value,
        }));
    }


    async function handleRevoke(sessionId) {
        const confirmed = window.confirm("Отозвать эту сессию?");
        if (!confirmed) return;

        try {
            await revokeSessionRequest(sessionId);
            await loadSessions();
        } catch (err) {
            setError(err.message || "Не удалось отозвать сессию");
        }
    }

    async function handleRevokeAll(userId) {
        const confirmed = window.confirm("Отозвать все сессии этого пользователя?");
        if (!confirmed) return;

        try {
            await revokeAllUserSessionsRequest(userId);
            await loadSessions();
        } catch (err) {
            setError(err.message || "Не удалось отозвать все сессии");
        }
    }

    return (
        <Page
            className="sessions-page"
            title="Активные сессии"
            subtitle="Refresh-сессии пользователей, которые сейчас живут в Valkey"
            actions={
                <Button variant="secondary" onClick={loadSessions}>
                    Обновить
                </Button>
            }
        >
            <Card title="Фильтры">
                <div className="sessions-filters">
                    <Field label="Пользователь / ID">
                        <TextInput
                            name="user"
                            value={filters.user}
                            onChange={handleChange}
                            placeholder="admin или 1"
                        />
                    </Field>

                    <Field label="IP">
                        <TextInput
                            name="ip"
                            value={filters.ip}
                            onChange={handleChange}
                        />
                    </Field>

                    <Field label="Роль">
                        <TextInput
                            name="role"
                            value={filters.role}
                            onChange={handleChange}
                        />
                    </Field>
                    <Field label="Browser">
                        <TextInput
                            name="browser"
                            value={filters.browser}
                            onChange={handleChange}
                            placeholder="Chrome"
                        />
                    </Field>

                    <Field label="Device">
                        <TextInput
                            name="device"
                            value={filters.device}
                            onChange={handleChange}
                            placeholder="Windows"
                        />
                    </Field>
                </div>
                <div className="audit-filter-actions">
                    <Button onClick={loadSessions}>Применить</Button>
                    <Button
                        type="button"
                        variant="secondary"
                        onClick={() => setFilters({
                            user: "",
                            ip: "",
                            role: "",
                            browser: "",
                            device: "",
                        })}
                    >
                        Сбросить
                    </Button>
                </div>
            </Card>

            <FloatingAlerts error={error} onDismissError={() => setError("")} />

            <Card title="Список сессий">
                {loading ? (
                    <LoadingLogo inline label="Загрузка сессий" />
                ) : (
                    <div className="sessions-list">
                        {sessions.map((session) => (
                            <div key={session.session_id} className="session-card">
                                <div className="session-card-main">
                                    <div className="session-card-label">Пользователь</div>
                                    <div className="session-card-title">
                                        {session.full_name || session.username || `ID ${session.user_id}`}
                                    </div>
                                    <div className="session-card-subtitle">
                                        @{session.username || "-"} / ID {session.user_id} / {session.role || "-"}
                                    </div>
                                </div>

                                <div className="session-card-meta">
                                    <div className="session-card-label">Устройство</div>
                                    <div className="session-card-line">IP: {session.ip_address || "-"}</div>
                                    <div className="session-card-line">Browser: {session.browser || "-"}</div>
                                    <div className="session-card-line">Device: {session.device || "-"}</div>
                                    <div className="session-card-agent">{session.user_agent || "-"}</div>
                                </div>

                                <div className="session-card-meta">
                                    <div className="session-card-label">Время</div>
                                    <div className="session-card-line">Создано: {session.created_at}</div>
                                    <div className="session-card-line">Активность: {session.last_activity || "-"}</div>
                                    <div className="session-card-line">Истекает: {session.expires_at}</div>
                                    <div className="session-card-line">
                                        <Badge>{session.login_source || "site"}</Badge> {session.auth_method || "password"}
                                    </div>
                                </div>

                                <div className="session-card-actions">
                                    {canManageSessions && session.can_manage ? (
                                        <>
                                            <Button
                                                variant="danger"
                                                onClick={() => handleRevoke(session.session_id)}
                                            >
                                                Отозвать
                                            </Button>

                                            <Button
                                                variant="danger"
                                                onClick={() => handleRevokeAll(session.user_id)}
                                            >
                                                Все
                                            </Button>
                                        </>
                                    ) : (
                                        <span className="text-muted">Недоступно по иерархии</span>
                                    )}
                                </div>
                            </div>
                        ))}

                        {!sessions.length && (
                            <div className="session-card-empty">Нет активных сессий</div>
                        )}
                    </div>
                )}
            </Card>
        </Page>
    );
}