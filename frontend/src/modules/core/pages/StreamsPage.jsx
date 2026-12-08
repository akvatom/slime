import React, { useEffect, useState } from "react";
import "../styles/streams.css";

import Page from "../../../shared/ui/Page";
import { FloatingAlerts } from "../../../shared/ui/Toast";
import Card from "../../../shared/ui/Card";
import Button from "../../../shared/ui/Button";
import Modal from "../../../shared/ui/Modal";

import {
    getStreamsRequest,
    clearStreamDlqRequest,
    clearStreamPendingRequest,
    getStreamDlqPageRequest,
    replayStreamDlqMessageRequest,
} from "../api";

const DLQ_PAGE_SIZE = 25;

function contextEntries(item) {
    const context = item?.context || {};
    const fields = [
        ["Flow", context.flow_id],
        ["Node", context.node_id],
        ["Chat", context.chat_id],
        ["Method", context.method],
        ["Type", context.type],
        ["Delivery", context.delivery_state],
        ["Retries", context.retries],
        ["Execution", context.execution_id],
        ["Delivery ID", context.delivery_id],
    ];

    return fields.filter(([, value]) => value !== null && value !== undefined && value !== "");
}

export default function StreamsPage() {
    const [streams, setStreams] = useState([]);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const [dlqModalOpen, setDlqModalOpen] = useState(false);
    const [dlqMessages, setDlqMessages] = useState([]);
    const [dlqTotal, setDlqTotal] = useState(0);
    const [dlqNextBefore, setDlqNextBefore] = useState(null);
    const [dlqLoading, setDlqLoading] = useState(false);
    const [dlqLoadingMore, setDlqLoadingMore] = useState(false);
    const [selectedStream, setSelectedStream] = useState(null);

    useEffect(() => {
        loadStreams();
    }, []);

    async function loadStreams() {
        setLoading(true);
        setError("");

        try {
            const data = await getStreamsRequest();
            setStreams(data);
        } catch (err) {
            setError(err.message || "Ошибка загрузки streams");
        } finally {
            setLoading(false);
        }
    }

    async function handleClearDlq(name) {
        const confirmed = window.confirm(`Очистить DLQ для ${name}?`);
        if (!confirmed) return;

        try {
            await clearStreamDlqRequest(name);
            if (selectedStream === name) {
                setDlqMessages([]);
                setDlqTotal(0);
                setDlqNextBefore(null);
            }
            await loadStreams();
        } catch (err) {
            setError(err.message || "Ошибка очистки DLQ");
        }
    }

    async function handleClearPending(name) {
        const confirmed = window.confirm(`ACK pending для ${name}?`);
        if (!confirmed) return;

        try {
            await clearStreamPendingRequest(name);
            await loadStreams();
        } catch (err) {
            setError(err.message || "Ошибка очистки pending");
        }
    }

    function getPendingTotal(stream) {
        return (stream.groups || []).reduce(
            (total, group) => total + Number(group.pending || 0),
            0,
        );
    }

    function prettyJson(value) {
        try {
            return JSON.stringify(value, null, 2);
        } catch {
            return String(value);
        }
    }

    async function loadDlqPage(name, before = "", append = false) {
        if (!name) return;

        append ? setDlqLoadingMore(true) : setDlqLoading(true);
        setError("");

        try {
            const data = await getStreamDlqPageRequest(name, DLQ_PAGE_SIZE, before);
            const items = Array.isArray(data?.items) ? data.items : [];
            setDlqMessages((current) => append ? [...current, ...items] : items);
            setDlqTotal(Number(data?.total || 0));
            setDlqNextBefore(data?.next_before || null);
        } catch (err) {
            setError(err.message || "Ошибка загрузки DLQ");
        } finally {
            append ? setDlqLoadingMore(false) : setDlqLoading(false);
        }
    }

    async function handleShowDlq(name) {
        setSelectedStream(name);
        setDlqMessages([]);
        setDlqTotal(0);
        setDlqNextBefore(null);
        setDlqModalOpen(true);
        await loadDlqPage(name);
    }

    async function handleLoadMoreDlq() {
        if (!selectedStream || !dlqNextBefore || dlqLoadingMore) return;
        await loadDlqPage(selectedStream, dlqNextBefore, true);
    }

    async function handleReplayDlqMessage(item) {
        if (!selectedStream || !item?.message_id) return;

        const unsafe = item?.replay_policy?.mode === "unsafe";
        const reason = item?.replay_policy?.reason || "";

        const confirmed = unsafe
            ? window.confirm(
                `ВНИМАНИЕ: результат предыдущей доставки неизвестен.\n\n${reason}\n\n` +
                "Принудительный replay может отправить сообщение или выполнить действие повторно. Продолжить?",
            )
            : window.confirm("Replay this DLQ message?");

        if (!confirmed) return;

        try {
            await replayStreamDlqMessageRequest(
                selectedStream,
                item.message_id,
                unsafe,
            );

            await loadDlqPage(selectedStream);
            await loadStreams();
        } catch (err) {
            setError(err.message || "Ошибка replay DLQ");
        }
    }

    function closeDlqModal() {
        setDlqModalOpen(false);
        setSelectedStream(null);
        setDlqMessages([]);
        setDlqTotal(0);
        setDlqNextBefore(null);
    }

    return (
        <Page
            title="Streams"
            subtitle="Valkey Streams, consumer groups, pending и DLQ"
            actions={
                <Button onClick={loadStreams} disabled={loading}>
                    Обновить
                </Button>
            }
        >
            <FloatingAlerts error={error} onDismissError={() => setError("")} />

            <div className="streams-grid">
                {streams.map((stream) => (
                    <Card
                        key={stream.name}
                        title={stream.title || stream.name}
                    >
                        <div className={`stream-card-head stream-card-head-${stream.kind || "generic"}`}>
                            <div>
                                <div className="stream-card-kicker">
                                    {stream.kind || "stream"}
                                    {stream.transport ? ` / ${stream.transport}` : ""}
                                </div>
                                <p>{stream.description || stream.name}</p>
                            </div>
                            <div className="stream-module-chip">
                                {stream.module || "core"}
                            </div>
                        </div>

                        <div className="stream-meta">
                            <div>
                                <span>Stream key</span>
                                <b>{stream.key}</b>
                            </div>

                            <div>
                                <span>Length</span>
                                <b>{stream.length}</b>
                            </div>

                            <div>
                                <span>DLQ</span>
                                <b>{stream.dlq_length}</b>
                            </div>
                        </div>

                        <div className="stream-groups">
                            <h4>Consumer groups</h4>

                            {stream.groups.map((group) => (
                                <div key={group.name} className="stream-group-item">
                                    <div>
                                        <b>{group.name}</b>
                                        <span>consumers: {group.consumers}</span>
                                    </div>

                                    <div>
                                        <span>pending</span>
                                        <b>{group.pending}</b>
                                    </div>

                                    <div>
                                        <span>lag</span>
                                        <b>{group.lag ?? "-"}</b>
                                    </div>
                                </div>
                            ))}

                            {!stream.groups.length && (
                                <div className="stream-empty">
                                    Нет consumer groups
                                </div>
                            )}
                        </div>

                        <div className="stream-actions">
                            <Button
                                variant="secondary"
                                onClick={() => handleShowDlq(stream.name)}
                                disabled={!stream.dlq_length}
                            >
                                Показать DLQ
                            </Button>

                            <Button
                                variant="secondary"
                                onClick={() => handleClearPending(stream.name)}
                                disabled={!getPendingTotal(stream)}
                            >
                                ACK pending
                            </Button>

                            <Button
                                variant="danger"
                                onClick={() => handleClearDlq(stream.name)}
                                disabled={!stream.dlq_length}
                            >
                                Очистить DLQ
                            </Button>
                        </div>
                    </Card>
                ))}
            </div>

            <Modal
                open={dlqModalOpen}
                title={`DLQ: ${selectedStream || ""}${dlqTotal ? ` · ${dlqTotal}` : ""}`}
                onClose={closeDlqModal}
            >
                <div className="dlq-list">
                    {dlqLoading && (
                        <div className="stream-empty">
                            Загрузка DLQ...
                        </div>
                    )}

                    {!dlqLoading && dlqMessages.map((item) => {
                        const unsafe = item?.replay_policy?.mode === "unsafe";
                        const context = contextEntries(item);

                        return (
                            <div
                                key={item.message_id}
                                className={`dlq-item ${unsafe ? "dlq-item-unsafe" : ""}`}
                            >
                                <div className="dlq-header">
                                    <div>
                                        <div className="dlq-title-row">
                                            <b>{item.error || "Unknown error"}</b>
                                            <span className={`dlq-policy dlq-policy-${unsafe ? "unsafe" : "safe"}`}>
                                                {unsafe ? "REPLAY RISK" : "REPLAY SAFE"}
                                            </span>
                                        </div>
                                        <span>{item.failed_at || "-"}</span>
                                    </div>

                                    <div className="dlq-actions">
                                        <code>{item.message_id}</code>

                                        <Button
                                            variant={unsafe ? "danger" : "secondary"}
                                            onClick={() => handleReplayDlqMessage(item)}
                                        >
                                            {unsafe ? "Принудительный replay" : "Replay"}
                                        </Button>
                                    </div>
                                </div>

                                {unsafe && (
                                    <div className="dlq-warning">
                                        {item?.replay_policy?.reason ||
                                            "Предыдущее действие могло уже выполниться. Автоматический replay запрещён."}
                                    </div>
                                )}

                                <div className="dlq-meta">
                                    Source: {item.source_stream || "-"} / {item.source_message_id || "-"}
                                </div>

                                {!!context.length && (
                                    <div className="dlq-context">
                                        {context.map(([label, value]) => (
                                            <div key={`${label}-${String(value)}`} className="dlq-context-item">
                                                <span>{label}</span>
                                                <b>{String(value)}</b>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                <details className="dlq-payload-details">
                                    <summary>Payload JSON</summary>
                                    <pre className="pretty-json">
                                        {prettyJson(item.payload)}
                                    </pre>
                                </details>
                            </div>
                        );
                    })}

                    {!dlqLoading && !dlqMessages.length && (
                        <div className="stream-empty">
                            DLQ пустой
                        </div>
                    )}

                    {!!dlqNextBefore && (
                        <div className="dlq-footer">
                            <span>
                                Показано {dlqMessages.length} из {dlqTotal}
                            </span>
                            <Button
                                variant="secondary"
                                onClick={handleLoadMoreDlq}
                                disabled={dlqLoadingMore}
                            >
                                {dlqLoadingMore ? "Загрузка..." : "Загрузить ещё"}
                            </Button>
                        </div>
                    )}
                </div>
            </Modal>
        </Page>
    );
}
