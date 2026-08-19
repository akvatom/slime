import React, { useEffect, useState } from "react";

import Page from "../../../shared/ui/Page";
import Card from "../../../shared/ui/Card";
import Button from "../../../shared/ui/Button";
import Field from "../../../shared/ui/Field";
import Switch from "../../../shared/ui/Switch";
import TextInput from "../../../shared/ui/TextInput";
import { FloatingAlerts } from "../../../shared/ui/Toast";

import {
    getTelegramBotSettingsRequest,
    updateTelegramBotSettingsRequest,
    testTelegramBotRequest,
    setTelegramWebhookRequest,
    deleteTelegramWebhookRequest,
    regenerateTelegramWebhookCredentialsRequest,
} from "../api";
import Actions from "../../../shared/ui/Actions";

export default function TelegramBotPage() {
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const [settings, setSettings] = useState({
        enabled: false,
        bot_token: "",
    });

    const [meta, setMeta] = useState(null);

    useEffect(() => {
        loadSettings();
    }, []);

    async function loadSettings() {
        setLoading(true);
        setError("");

        try {
            const data = await getTelegramBotSettingsRequest();

            setMeta(data);
            setSettings({
                enabled: data.enabled || false,
                bot_token: "",
            });
        } catch (err) {
            setError(err.message || "Ошибка загрузки Telegram settings");
        } finally {
            setLoading(false);
        }
    }

    async function handleSave(event) {
        event.preventDefault();

        setSaving(true);
        setError("");
        setSuccess("");

        try {
            const data = await updateTelegramBotSettingsRequest(settings);

            setMeta(data);
            setSettings((prev) => ({
                ...prev,
                bot_token: "",
            }));

            setSuccess("Настройки сохранены");
        } catch (err) {
            setError(err.message || "Ошибка сохранения");
        } finally {
            setSaving(false);
        }
    }

    async function handleTestBot() {
        setError("");
        setSuccess("");

        try {
            const result = await testTelegramBotRequest();

            if (result.ok) {
                setSuccess(`Bot connected: @${result.result?.username || "unknown"}`);
                await loadSettings();
            } else {
                setError(result.error || "Bot test failed");
            }
        } catch (err) {
            setError(err.message || "Ошибка тестирования");
        }
    }

    async function handleSetWebhook() {
        setError("");
        setSuccess("");

        try {
            const result = await setTelegramWebhookRequest();

            if (result.ok) {
                setSuccess("Webhook установлен");
                await loadSettings();
            } else {
                setError(result.error || "Ошибка установки webhook");
            }
        } catch (err) {
            setError(err.message || "Ошибка webhook");
        }
    }

    async function handleDeleteWebhook() {
        setError("");
        setSuccess("");

        try {
            const result = await deleteTelegramWebhookRequest();

            if (result.ok) {
                setSuccess("Webhook удалён в Telegram. Локальные URL/secret сохранены.");
                await loadSettings();
            } else {
                setError(result.error || "Ошибка удаления webhook");
            }
        } catch (err) {
            setError(err.message || "Ошибка webhook");
        }
    }

    async function handleRegenerateCredentials() {
        const ok = window.confirm(
            "Сгенерировать новый webhook URL и secret? После этого нужно заново нажать Set webhook."
        );

        if (!ok) {
            return;
        }

        setError("");
        setSuccess("");

        try {
            const result = await regenerateTelegramWebhookCredentialsRequest();

            if (result.ok) {
                setSuccess("Webhook URL и secret обновлены. Нажми Set webhook, чтобы применить их в Telegram.");
                await loadSettings();
            } else {
                setError(result.error || "Ошибка генерации webhook credentials");
            }
        } catch (err) {
            setError(err.message || "Ошибка генерации webhook credentials");
        }
    }

    return (
        <Page
            title="Telegram Bot"
            subtitle="Системный бот сотрудников: account linking, WebApp auth и QR login"
            actions={
                <Button onClick={loadSettings}>
                    Обновить
                </Button>
            }
        >
            <FloatingAlerts error={error} success={success} onDismissError={() => setError("")} onDismissSuccess={() => setSuccess("")} />

            <Card title="Bot settings">
                <form className="telegram-settings-form" onSubmit={handleSave}>
                    <Field label="Bot enabled">
                        <Switch
                            checked={settings.enabled}
                            onChange={(checked) =>
                                setSettings((prev) => ({
                                    ...prev,
                                    enabled: checked,
                                }))
                            }
                            label="Enabled"
                        />
                    </Field>

                    <Field label="Bot token">
                        <TextInput
                            value={settings.bot_token}
                            onChange={(e) =>
                                setSettings((prev) => ({
                                    ...prev,
                                    bot_token: e.target.value,
                                }))
                            }
                            placeholder={
                                meta?.bot_token_masked ||
                                "123456:telegram-bot-token"
                            }
                        />
                    </Field>

                    <Field label="Webhook URL">
                        <TextInput
                            value={meta?.webhook_url || ""}
                            readOnly
                            placeholder="Будет сгенерирован backend'ом"
                        />
                    </Field>

                    <Field label="Webhook secret">
                        <TextInput
                            value={meta?.webhook_secret_masked || ""}
                            readOnly
                            placeholder="Будет сгенерирован backend'ом"
                        />
                    </Field>

                    <Actions>
                        <Button type="submit" disabled={saving || loading}>
                            Сохранить
                        </Button>

                        <Button
                            type="button"
                            variant="secondary"
                            onClick={handleTestBot}
                        >
                            Test bot
                        </Button>

                        <Button
                            type="button"
                            variant="secondary"
                            onClick={handleSetWebhook}
                        >
                            Set webhook
                        </Button>

                        <Button
                            type="button"
                            variant="secondary"
                            onClick={handleRegenerateCredentials}
                        >
                            Regenerate URL/secret
                        </Button>

                        <Button
                            type="button"
                            variant="danger"
                            onClick={handleDeleteWebhook}
                        >
                            Delete webhook
                        </Button>
                    </Actions>
                </form>
            </Card>

            <Card title="Current state">
                <div className="account-grid">
                    <div>
                        <div className="account-label">Enabled</div>
                        <div className="account-value">
                            {meta?.enabled ? "Yes" : "No"}
                        </div>
                    </div>

                    <div>
                        <div className="account-label">Bot username</div>
                        <div className="account-value">
                            {meta?.bot_username
                                ? `@${meta.bot_username}`
                                : "-"}
                        </div>
                    </div>

                    <div>
                        <div className="account-label">Webhook URL</div>
                        <div className="account-value account-url-value">
                            {meta?.webhook_url || "-"}
                        </div>
                    </div>

                    <div>
                        <div className="account-label">Webhook secret</div>
                        <div className="account-value">
                            {meta?.webhook_secret_masked || "-"}
                        </div>
                    </div>
                </div>
            </Card>
        </Page>
    );
}
