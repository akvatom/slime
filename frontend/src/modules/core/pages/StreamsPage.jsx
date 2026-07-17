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
    getStreamDlqRequest,
    replayStreamDlqMessageRequest,
} from "../api";

export default function StreamsPage() {
    const [streams, setStreams] = useState([]);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const [dlqModalOpen, setDlqModalOpen] = useState(false);
    const [dlqMessages, setDlqMessages] = useState([]);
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

    async function handleShowDlq(name) {
        try {
            const data = await getStreamDlqRequest(name);
            setSelectedStream(name);
            setDlqMessages(data);
            setDlqModalOpen(true);
        } catch (err) {
            setError(err.message || "Ошибка загрузки DLQ");
        }
    }

    async function handleReplayDlqMessage(messageId) {
        if (!selectedStream) return;

        const confirmed = window.confirm("Replay this DLQ message?");
        if (!confirmed) return;

        try {
            await replayStreamDlqMessageRequest(selectedStream, messageId);

            const data = await getStreamDlqRequest(selectedStream);
            setDlqMessages(data);

            await loadStreams();
        } catch (err) {
            setError(err.message || "Ошибка replay DLQ");
        }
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
                title={`DLQ: ${selectedStream || ""}`}
                onClose={() => setDlqModalOpen(false)}
            >
                <div className="dlq-list">
                    {dlqMessages.map((item) => (
                        <div key={item.message_id} className="dlq-item">
                            <div className="dlq-header">
                                <div>
                                    <b>{item.error || "Unknown error"}</b>
                                    <span>{item.failed_at || "-"}</span>
                                </div>

                                <div className="dlq-actions">
                                    <code>{item.message_id}</code>

                                    <Button
                                        variant="secondary"
                                        onClick={() => handleReplayDlqMessage(item.message_id)}
                                    >
                                        Replay
                                    </Button>
                                </div>
                            </div>

                            <div className="dlq-meta">
                                Source: {item.source_stream || "-"} / {item.source_message_id || "-"}
                            </div>

                            <pre className="pretty-json">
                                {prettyJson(item.payload)}
                            </pre>
                        </div>
                    ))}

                    {!dlqMessages.length && (
                        <div className="stream-empty">
                            DLQ пустой
                        </div>
                    )}
                </div>
            </Modal>
        </Page>
    );
}