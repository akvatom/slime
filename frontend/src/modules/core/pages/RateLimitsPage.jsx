import React, { useEffect, useMemo, useState } from "react";
import "../styles/rate-limits.css";
import {
    createRateLimitWhitelistRequest,
    deleteRateLimitWhitelistRequest,
    getRateLimitsRequest,
    getRateLimitWhitelistRequest,
    refreshRateLimitWhitelistRequest,
    getRateLimitMetricsRequest,
} from "../api";
import Page from "../../../shared/ui/Page";
import { FloatingAlerts } from "../../../shared/ui/Toast";
import Card from "../../../shared/ui/Card";
import Button from "../../../shared/ui/Button";
import Field from "../../../shared/ui/Field";
import TableShell from "../../../shared/ui/TableShell";
import Select from "../../../shared/ui/Select";
import TextInput from "../../../shared/ui/TextInput";
import SearchField from "../../../shared/ui/SearchField";
import LoadingLogo from "../../../shared/ui/LoadingLogo";
import {
    LineChart,
    Line,
    CartesianGrid,
    XAxis,
    YAxis,
    Tooltip,
    ResponsiveContainer,
} from "recharts";
import LoadHeatmap from "../components/LoadHeatmap";
import { getLoadHeatmapRequest } from "../api";
import { format, parseISO } from "date-fns";

export default function RateLimitsPage() {
    const [activeTab, setActiveTab] = useState("counters");

    const [counters, setCounters] = useState([]);
    const [whitelist, setWhitelist] = useState([]);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [counterFilter, setCounterFilter] = useState("");

    const [metrics, setMetrics] = useState(null);
    const [metricsRange, setMetricsRange] = useState(60);

    const [heatmap, setHeatmap] = useState([]);
    const [heatmapDays, setHeatmapDays] = useState(7);

    const [whitelistForm, setWhitelistForm] = useState({
        type: "ip",
        value: "",
    });

    async function loadCounters() {
        const data = await getRateLimitsRequest();
        setCounters(data);
    }

    async function loadMetrics(minutes = metricsRange) {
        const data = await getRateLimitMetricsRequest(minutes);
        setMetrics(data);
    }

    async function loadWhitelist() {
        const data = await getRateLimitWhitelistRequest();
        setWhitelist(data);
    }

    async function loadData() {
        setLoading(true);
        setError("");

        try {
            await Promise.all([
                loadCounters(),
                loadWhitelist(),
                loadMetrics(metricsRange),
            ]);
        } catch (err) {
            setError(err.message || "Не удалось загрузить rate limits");
        } finally {
            setLoading(false);
        }
    }

    async function loadHeatmap() {
        const data = await getLoadHeatmapRequest(heatmapDays);
        setHeatmap(data);
    }
    async function handleMetricsRangeChange(minutes) {
        setMetricsRange(minutes);
        setError("");

        try {
            await loadMetrics(minutes);
        } catch (err) {
            setError(err.message || "Не удалось загрузить метрики");
        }
    }

    useEffect(() => {
        loadData();
    }, []);

    useEffect(() => {
        loadHeatmap();
    }, [heatmapDays]);

    const filteredCounters = useMemo(() => {
        return counters.filter((item) =>
            item.key.toLowerCase().includes(counterFilter.toLowerCase())
        );
    }, [counters, counterFilter]);

    function handleWhitelistChange(event) {
        const { name, value } = event.target;

        setWhitelistForm((prev) => ({
            ...prev,
            [name]: value,
        }));
    }

    async function handleCreateWhitelist(event) {
        event.preventDefault();

        if (!whitelistForm.value.trim()) {
            setError("Укажи значение whitelist");
            return;
        }

        setError("");

        try {
            await createRateLimitWhitelistRequest({
                type: whitelistForm.type,
                value: whitelistForm.value.trim(),
            });

            setWhitelistForm({
                type: "ip",
                value: "",
            });

            await loadWhitelist();
        } catch (err) {
            setError(err.message || "Не удалось добавить whitelist");
        }
    }

    async function handleDeleteWhitelist(itemId) {
        const confirmed = window.confirm("Удалить whitelist запись?");
        if (!confirmed) return;

        try {
            await deleteRateLimitWhitelistRequest(itemId);
            await loadWhitelist();
        } catch (err) {
            setError(err.message || "Не удалось удалить whitelist");
        }
    }

    async function handleRefreshWhitelistCache() {
        try {
            await refreshRateLimitWhitelistRequest();
            await loadWhitelist();
        } catch (err) {
            setError(err.message || "Не удалось обновить whitelist cache");
        }
    }

    return (
        <Page
            title="Rate limits"
            subtitle="Valkey-счётчики ограничений и whitelist"
            actions={
                <Button variant="secondary" onClick={loadData}>
                    Обновить
                </Button>
            }
        >
            <div className="tabs">
                <button
                    type="button"
                    className={`tab-button ${activeTab === "counters" ? "active" : ""}`}
                    onClick={() => setActiveTab("counters")}
                >
                    Counters
                </button>

                <button
                    type="button"
                    className={`tab-button ${activeTab === "whitelist" ? "active" : ""}`}
                    onClick={() => setActiveTab("whitelist")}
                >
                    Whitelist
                </button>

                <button
                    type="button"
                    className={`tab-button ${activeTab === "metrics" ? "active" : ""}`}
                    onClick={() => setActiveTab("metrics")}
                >
                    Metrics
                </button>
            </div>

            <FloatingAlerts error={error} onDismissError={() => setError("")} />

            {activeTab === "counters" && (
                <>
                    <Card title="Фильтр">
                        <Field label="Поиск по ключу">
                            <SearchField
                                value={counterFilter}
                                onChange={(event) => setCounterFilter(event.target.value)}
                                placeholder="rate:user:general:1"
                            />
                        </Field>
                    </Card>

                    <TableShell>
                        {loading ? (
                            <LoadingLogo inline label="Загрузка rate limits" />
                        ) : (
                            <table className="table">
                                <thead>
                                    <tr>
                                        <th>Ключ</th>
                                        <th>Тип</th>
                                        <th>Значение</th>
                                        <th>Статус</th>
                                        <th>TTL, сек</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredCounters.map((item) => (
                                        <tr key={item.key}>
                                            <td>{item.key}</td>
                                            <td>{item.kind || "counter"}</td>
                                            <td>{item.reason || item.value}</td>
                                            <td>{item.status || "active"}</td>
                                            <td>{item.ttl}</td>
                                        </tr>
                                    ))}

                                    {!filteredCounters.length && (
                                        <tr>
                                            <td colSpan="5">Нет активных лимитов</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        )}
                    </TableShell>
                </>
            )}

            {activeTab === "metrics" && (
                <>
                    <div className="stats-grid">
                        <div className="stat-card">
                            <div className="stat-label">Активные сессии</div>
                            <div className="stat-value">{metrics?.active_sessions ?? 0}</div>
                        </div>
                    </div>
                    <Card title="Период">
                        <div className="range-buttons">
                            <button
                                type="button"
                                className={`tab-button ${metricsRange === 15 ? "active" : ""}`}
                                onClick={() => handleMetricsRangeChange(15)}
                            >
                                15 минут
                            </button>

                            <button
                                type="button"
                                className={`tab-button ${metricsRange === 60 ? "active" : ""}`}
                                onClick={() => handleMetricsRangeChange(60)}
                            >
                                1 час
                            </button>

                            <button
                                type="button"
                                className={`tab-button ${metricsRange === 1440 ? "active" : ""}`}
                                onClick={() => handleMetricsRangeChange(1440)}
                            >
                                24 часа
                            </button>
                        </div>
                    </Card>

                    <Card title="Запросы за последние 60 минут">
                        <div className="chart-box">
                            <ResponsiveContainer width="100%" height={280}>
                                <LineChart data={metrics?.requests_total || []}>
                                    <CartesianGrid strokeDasharray="3 3" />
                                    <XAxis
                                        dataKey="time"
                                        tickFormatter={(value) => format(parseISO(value), metricsRange === 1440 ? "HH:mm" : "HH:mm")}
                                    />
                                    <YAxis allowDecimals={false} />
                                    <Tooltip />
                                    <Line
                                        type="monotone"
                                        dataKey="value"
                                        stroke="var(--accent)"
                                        strokeWidth={2}
                                        dot={false}
                                    />
                                </LineChart>
                            </ResponsiveContainer>
                        </div>
                    </Card>

                    <Card title="Rate limit срабатывания за последние 60 минут">
                        <div className="chart-box">
                            <ResponsiveContainer width="100%" height={280}>
                                <LineChart data={metrics?.rate_limited_total || []}>
                                    <CartesianGrid strokeDasharray="3 3" />
                                    <XAxis
                                        dataKey="time"
                                        tickFormatter={(value) => format(parseISO(value), metricsRange === 1440 ? "HH:mm" : "HH:mm")}
                                    />
                                    <YAxis allowDecimals={false} />
                                    <Tooltip />
                                    <Line
                                        type="monotone"
                                        dataKey="value"
                                        stroke="var(--accent)"
                                        strokeWidth={2}
                                        dot={false}
                                    />
                                </LineChart>
                            </ResponsiveContainer>
                        </div>
                    </Card>
                    <Card title="Heatmap нагрузки">
                        <div className="range-buttons">
                            {[1, 7, 14, 30].map((days) => (
                                <Button
                                    key={days}
                                    variant={heatmapDays === days ? "primary" : "secondary"}
                                    onClick={() => setHeatmapDays(days)}
                                >
                                    {days} дн.
                                </Button>
                            ))}
                        </div>

                        <LoadHeatmap data={heatmap} />
                    </Card>
                </>
            )}

            {activeTab === "whitelist" && (
                <>
                    <Card title="Добавить whitelist">
                        <form onSubmit={handleCreateWhitelist} className="rate-whitelist-form">
                            <Field label="Тип">
                                <Select
                                    value={whitelistForm.type}
                                    onChange={(value) =>
                                        setWhitelistForm((prev) => ({
                                            ...prev,
                                            type: value,
                                        }))
                                    }
                                    options={[
                                        { value: "ip", label: "IP" },
                                        { value: "role", label: "Role" },
                                    ]}
                                />
                            </Field>

                            <Field label="Значение">
                                <TextInput
                                    name="value"
                                    value={whitelistForm.value}
                                    onChange={handleWhitelistChange}
                                    placeholder={whitelistForm.type === "ip" ? "127.0.0.1" : "admin"}
                                />
                            </Field>

                            <div className="rate-whitelist-actions">
                                <Button type="submit">
                                    Добавить
                                </Button>

                                <Button
                                    type="button"
                                    variant="secondary"
                                    onClick={handleRefreshWhitelistCache}
                                >
                                    Обновить cache
                                </Button>
                            </div>
                        </form>
                    </Card>

                    <TableShell>
                        {loading ? (
                            <LoadingLogo inline label="Загрузка rate limits" />
                        ) : (
                            <table className="table">
                                <thead>
                                    <tr>
                                        <th>ID</th>
                                        <th>Тип</th>
                                        <th>Значение</th>
                                        <th>Активен</th>
                                        <th>Создано</th>
                                        <th>Действия</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {whitelist.map((item) => (
                                        <tr key={item.id}>
                                            <td>{item.id}</td>
                                            <td>{item.type}</td>
                                            <td>{item.value}</td>
                                            <td>{item.is_active ? "Да" : "Нет"}</td>
                                            <td>{item.created_at}</td>
                                            <td>
                                                <div className="table-actions">
                                                    <Button
                                                        variant="danger"
                                                        onClick={() => handleDeleteWhitelist(item.id)}
                                                    >
                                                        Удалить
                                                    </Button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}

                                    {!whitelist.length && (
                                        <tr>
                                            <td colSpan="6">Whitelist пуст</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        )}
                    </TableShell>
                </>
            )}
        </Page>
    );
}