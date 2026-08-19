import React, { useEffect, useState } from "react";
import Page from "../../../shared/ui/Page";
import { FloatingAlerts } from "../../../shared/ui/Toast";
import Card from "../../../shared/ui/Card";
import Button from "../../../shared/ui/Button";
import Field from "../../../shared/ui/Field";
import TableShell from "../../../shared/ui/TableShell";
import TextInput from "../../../shared/ui/TextInput";
import Select from "../../../shared/ui/Select";
import Switch from "../../../shared/ui/Switch";
import {
    createAlertChannelRequest,
    deleteAlertChannelRequest,
    getAlertChannelsRequest,
    getAlertRulesRequest,
    updateAlertRuleRequest,
} from "../api";
import Actions from "../../../shared/ui/Actions";
import Table, { TableActions } from "../../../shared/ui/Table";

export default function AlertsPage() {
    const [rules, setRules] = useState([]);
    const [channels, setChannels] = useState([]);
    const [error, setError] = useState("");

    const [channelForm, setChannelForm] = useState({
        name: "",
        type: "telegram",
        enabled: true,
        bot_token: "",
        chat_id: "",
        webhook_url: "",
    });

    async function loadData() {
        setError("");

        try {
            const [rulesData, channelsData] = await Promise.all([
                getAlertRulesRequest(),
                getAlertChannelsRequest(),
            ]);

            setRules(rulesData);
            setChannels(channelsData);
        } catch (err) {
            setError(err.message || "Ошибка загрузки alerts");
        }
    }

    useEffect(() => {
        loadData();
    }, []);

    function updateRuleLocal(ruleId, field, value) {
        setRules((prev) =>
            prev.map((rule) =>
                rule.id === ruleId
                    ? { ...rule, [field]: value }
                    : rule
            )
        );
    }

    async function saveRule(rule) {
        await updateAlertRuleRequest(rule.id, {
            enabled: rule.enabled,
            threshold: Number(rule.threshold),
            window_seconds: Number(rule.window_seconds),
            cooldown_seconds: Number(rule.cooldown_seconds),
        });

        await loadData();
    }

    function handleChannelChange(event) {
        const { name, value, type, checked } = event.target;

        setChannelForm((prev) => ({
            ...prev,
            [name]: type === "checkbox" ? checked : value,
        }));
    }

    async function createChannel(event) {
        event.preventDefault();

        const config =
            channelForm.type === "telegram"
                ? {
                    bot_token: channelForm.bot_token.trim(),
                    chat_id: channelForm.chat_id.trim(),
                }
                : {
                    webhook_url: channelForm.webhook_url.trim(),
                };

        await createAlertChannelRequest({
            name: channelForm.name.trim(),
            type: channelForm.type,
            enabled: channelForm.enabled,
            config,
        });

        setChannelForm({
            name: "",
            type: "telegram",
            enabled: true,
            bot_token: "",
            chat_id: "",
            webhook_url: "",
        });

        await loadData();
    }

    async function deleteChannel(channelId) {
        const confirmed = window.confirm("Удалить канал alerts?");
        if (!confirmed) return;

        await deleteAlertChannelRequest(channelId);
        await loadData();
    }

    return (
        <Page
            title="Alerts"
            subtitle="Настройка правил и каналов уведомлений"
            actions={<Button onClick={loadData}>Обновить</Button>}
        >
            <FloatingAlerts error={error} onDismissError={() => setError("")} />

            <Card title="Alert rules">
                <TableShell>
                    <Table>
                        <thead>
                            <tr>
                                <th>Включен</th>
                                <th>Code</th>
                                <th>Название</th>
                                <th>Threshold</th>
                                <th>Window sec</th>
                                <th>Cooldown sec</th>
                                <th>Действия</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rules.map((rule) => (
                                <tr key={rule.id}>
                                    <td>
                                        <Switch
                                            checked={rule.enabled}
                                            onChange={(checked) =>
                                                updateRuleLocal(rule.id, "enabled", checked)
                                            }
                                        />
                                    </td>
                                    <td>{rule.code}</td>
                                    <td>{rule.title}</td>
                                    <td>
                                        <TextInput
                                            type="number"
                                            value={rule.threshold}
                                            onChange={(e) =>
                                                updateRuleLocal(rule.id, "threshold", e.target.value)
                                            }
                                        />
                                    </td>
                                    <td>
                                        <TextInput
                                            type="number"
                                            value={rule.window_seconds}
                                            onChange={(e) =>
                                                updateRuleLocal(rule.id, "window_seconds", e.target.value)
                                            }
                                        />
                                    </td>
                                    <td>
                                        <TextInput
                                            type="number"
                                            value={rule.cooldown_seconds}
                                            onChange={(e) =>
                                                updateRuleLocal(rule.id, "cooldown_seconds", e.target.value)
                                            }
                                        />
                                    </td>
                                    <td>
                                        <TableActions>
                                            <Button onClick={() => saveRule(rule)}>
                                                Сохранить
                                            </Button>
                                        </TableActions>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </Table>
                </TableShell>
            </Card>

            <Card title="Создать канал">
                <form onSubmit={createChannel} className="alerts-channel-form">
                    <Field label="Название">
                        <TextInput
                            name="name"
                            value={channelForm.name}
                            onChange={handleChannelChange}
                            required
                        />
                    </Field>

                    <Field label="Тип">
                        <Select
                            value={channelForm.type}
                            onChange={(value) =>
                                setChannelForm((prev) => ({
                                    ...prev,
                                    type: value,
                                }))
                            }
                            options={[
                                { value: "telegram", label: "Telegram" },
                                { value: "discord", label: "Discord" },
                                { value: "slack", label: "Slack" },
                            ]}
                        />
                    </Field>

                    {channelForm.type === "telegram" ? (
                        <>
                            <Field label="Telegram bot token">
                                <TextInput
                                    name="bot_token"
                                    value={channelForm.bot_token}
                                    onChange={handleChannelChange}
                                    required
                                />
                            </Field>

                            <Field label="Telegram chat ID">
                                <TextInput
                                    name="chat_id"
                                    value={channelForm.chat_id}
                                    onChange={handleChannelChange}
                                    required
                                />
                            </Field>
                        </>
                    ) : (
                        <Field label="Webhook URL">
                            <TextInput
                                name="webhook_url"
                                value={channelForm.webhook_url}
                                onChange={handleChannelChange}
                                required
                            />
                        </Field>
                    )}

                    <Switch
                        checked={channelForm.enabled}
                        onChange={(checked) =>
                            setChannelForm((prev) => ({
                                ...prev,
                                enabled: checked,
                            }))
                        }
                        label="Активен"
                    />

                    <Actions>
                        <Button type="submit">Создать канал</Button>
                    </Actions>
                </form>
            </Card>

            <Card title="Каналы">
                <TableShell>
                    <Table>
                        <thead>
                            <tr>
                                <th>ID</th>
                                <th>Название</th>
                                <th>Тип</th>
                                <th>Активен</th>
                                <th>Config</th>
                                <th>Действия</th>
                            </tr>
                        </thead>
                        <tbody>
                            {channels.map((channel) => (
                                <tr key={channel.id}>
                                    <td>{channel.id}</td>
                                    <td>{channel.name}</td>
                                    <td>{channel.type}</td>
                                    <td>{channel.enabled ? "Да" : "Нет"}</td>
                                    <td>
                                        <pre className="pretty-json">
                                            {JSON.stringify(channel.config || {}, null, 2)}
                                        </pre>
                                    </td>
                                    <td>
                                        <TableActions>
                                            <Button
                                                variant="danger"
                                                onClick={() => deleteChannel(channel.id)}
                                            >
                                                Удалить
                                            </Button>
                                        </TableActions>
                                    </td>
                                </tr>
                            ))}

                            {!channels.length && (
                                <tr>
                                    <td colSpan="6">Каналы не настроены</td>
                                </tr>
                            )}
                        </tbody>
                    </Table>
                </TableShell>
            </Card>
        </Page>
    );
}