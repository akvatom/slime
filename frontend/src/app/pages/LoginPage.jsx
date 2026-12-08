import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { articleLoginTarget } from "../../shared/navigation/articleLinks";
import { useAuth } from "../auth";
import { useI18n } from "../i18n";
import { branding } from "../branding";
import Button from "../../shared/ui/Button";
import Field from "../../shared/ui/Field";
import Switch from "../../shared/ui/Switch";
import TextInput from "../../shared/ui/TextInput";
import { FloatingAlerts } from "../../shared/ui/Toast";
import {
    createQrLoginSocket,
    getQrLoginStatusRequest,
    startQrLoginRequest,
} from "../../modules/core/api";
import FormGrid from "../../shared/ui/FormGrid";

export default function LoginPage() {
    const navigate = useNavigate();
    const location = useLocation();
    const loginTarget = articleLoginTarget(new URLSearchParams(location.search).get("next"));
    const { login } = useAuth();
    const { language, setLanguage, supportedLanguages } = useI18n();

    const [activeMethod, setActiveMethod] = useState("qr");
    const [form, setForm] = useState({
        username: "",
        password: "",
    });
    const [otpCode, setOtpCode] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const [rememberDevice, setRememberDevice] = useState(false);

    const [qrChallenge, setQrChallenge] = useState(null);
    const [qrSecondsLeft, setQrSecondsLeft] = useState(0);
    const qrSocketRef = useRef(null);

    function handleChange(event) {
        const { name, value } = event.target;
        setForm((prev) => ({
            ...prev,
            [name]: value,
        }));
    }

    const qrExpired = Boolean(qrChallenge && qrSecondsLeft <= 0);
    const qrLocked = Boolean(qrChallenge && !qrExpired);

    function switchMethod(method) {
        if (qrLocked && method !== "qr") {
            return;
        }

        setActiveMethod(method);
        setError("");
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setLoading(true);
        setError("");

        try {
            await login(
                form.username,
                form.password,
                otpCode,
                rememberDevice,
            );

            navigate(loginTarget, { replace: true });
        } catch (err) {
            setError(err.message || "Проверь логин, пароль и, если включена 2FA, код подтверждения");
        } finally {
            setLoading(false);
        }
    }

    async function startQrLogin() {
        if (qrLocked) {
            return;
        }

        setError("");

        try {
            const challenge = await startQrLoginRequest();
            setQrChallenge(challenge);
            setQrSecondsLeft(challenge.ttl_seconds || 30);
        } catch (err) {
            setError(err.message || "Не удалось создать QR login");
        }
    }

    useEffect(() => {
        if (!qrChallenge?.code) {
            return undefined;
        }

        if (qrSocketRef.current) {
            qrSocketRef.current.close();
            qrSocketRef.current = null;
        }

        const socket = createQrLoginSocket(qrChallenge.code);
        qrSocketRef.current = socket;

        socket.onmessage = (event) => {
            let payload = null;

            try {
                payload = JSON.parse(event.data);
            } catch {
                return;
            }

            if (payload.status === "approved") {
                socket.close();
                qrSocketRef.current = null;
                getQrLoginStatusRequest(qrChallenge.code)
                    .then((result) => {
                        if (!result?.access_token) {
                            throw new Error("QR login exchange failed");
                        }
                        window.location.href = loginTarget;
                    })
                    .catch((err) => {
                        setError(err.message || "Не удалось завершить QR login");
                    });
                return;
            }

            if (["expired", "used", "cancelled", "missing"].includes(payload.status)) {
                socket.close();
                qrSocketRef.current = null;
            }
        };

        socket.onerror = () => {
            setError("QR WebSocket connection failed");
        };

        socket.onclose = () => {
            if (qrSocketRef.current === socket) {
                qrSocketRef.current = null;
            }
        };

        return () => {
            socket.close();
            if (qrSocketRef.current === socket) {
                qrSocketRef.current = null;
            }
        };
    }, [qrChallenge, loginTarget]);

    useEffect(() => {
        if (!qrChallenge?.expires_at) {
            return undefined;
        }

        const timer = window.setInterval(() => {
            const expiresAt = new Date(qrChallenge.expires_at).getTime();
            const left = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
            setQrSecondsLeft(left);

            if (left <= 0) {
                window.clearInterval(timer);
            }
        }, 500);

        return () => window.clearInterval(timer);
    }, [qrChallenge]);

    const qrTtl = qrChallenge?.ttl_seconds || 30;
    const qrProgress = qrChallenge
        ? Math.max(0, Math.min(100, (qrSecondsLeft / qrTtl) * 100))
        : 0;
    const qrActionLabel = !qrChallenge
        ? "Создать QR"
        : qrExpired
            ? "QR истёк — создать новый"
            : "QR активен — жду сканирования";

    return (
        <div className="login-shell">
            <div className="login-card login-card-wide login-card-single-method">
                <div className="login-language-switch" aria-label="Язык интерфейса">
                    {supportedLanguages.map((item) => (
                        <button
                            key={item.value}
                            type="button"
                            className={language === item.value ? "active" : ""}
                            onClick={() => setLanguage(item.value, { persistRemote: false })}
                        >
                            {item.short}
                        </button>
                    ))}
                </div>
                <div className="login-page-title">
                    <span>{branding.productName}</span>
                    <h1>{branding.loginTitle}</h1>
                    {branding.loginSubtitle && <p>{branding.loginSubtitle}</p>}
                </div>

                <div className="login-method-toggle" role="tablist" aria-label="Метод входа">
                    <button
                        type="button"
                        className={activeMethod === "qr" ? "active" : ""}
                        onClick={() => switchMethod("qr")}
                    >
                        QR
                    </button>
                    <button
                        type="button"
                        className={activeMethod === "form" ? "active" : ""}
                        onClick={() => switchMethod("form")}
                        disabled={qrLocked}
                        title={qrLocked ? "Дождись завершения QR-таймера" : undefined}
                    >
                        Form
                    </button>
                </div>

                <div className={`login-mode-body login-mode-body-${activeMethod}`}>
                    <div className="login-mode-active-shell" key={activeMethod}>
                    {activeMethod === "qr" ? (
                        <section className="login-method-card login-qr-section login-mode-panel">
                            <div className="login-method-head">
                                <h2>QR авторизация</h2>
                                <p>Вход через привязанный Telegram Employee WebApp.</p>
                            </div>

                            <div className="login-qr-visual">
                                {qrChallenge ? (
                                    <div className="login-qr-code">
                                        <div className="login-qr-frame">
                                            <QRCodeSVG value={qrChallenge.qr_payload || qrChallenge.code} size={184} />
                                        </div>
                                    </div>
                                ) : (
                                    <div className="login-qr-placeholder">
                                        <span>QR</span>
                                        <small>Код появится здесь</small>
                                    </div>
                                )}
                            </div>

                            <button
                                type="button"
                                className={`login-qr-action ${qrChallenge ? "active" : ""} ${qrExpired ? "expired" : ""}`}
                                onClick={startQrLogin}
                                disabled={qrLocked}
                                aria-disabled={qrLocked}
                            >
                                <span>{qrActionLabel}</span>
                                {qrChallenge && (
                                    <b>{qrExpired ? "истёк" : `${qrSecondsLeft}s`}</b>
                                )}
                                {qrChallenge && (
                                    <i className="login-qr-action-progress" style={{ width: `${qrProgress}%` }} />
                                )}
                            </button>
                        </section>
                    ) : (
                        <section className="login-method-card login-password-section login-mode-panel">
                            <div className="login-method-head">
                                <h2>Логин и пароль</h2>
                                <p>Обычный вход через сайт. Если для учётной записи включена 2FA, укажи код подтверждения.</p>
                            </div>

                            <FormGrid as="form" onSubmit={handleSubmit} className="login-form-grid">
                                <Field label="Username">
                                    <TextInput
                                        type="text"
                                        name="username"
                                        value={form.username}
                                        onChange={handleChange}
                                    />
                                </Field>

                                <Field label="Password">
                                    <TextInput
                                        type="password"
                                        name="password"
                                        value={form.password}
                                        onChange={handleChange}
                                    />
                                </Field>

                                <Field label="2FA или backup code (если включена)">
                                    <TextInput
                                        value={otpCode}
                                        onChange={(e) => setOtpCode(e.target.value)}
                                        placeholder="123456 или abcd1234-ef567890"
                                    />
                                </Field>
                                <Switch
                                    checked={rememberDevice}
                                    onChange={setRememberDevice}
                                    label="Запомнить это устройство на 30 дней"
                                />

                                <Button type="submit" disabled={loading}>
                                    {loading ? "Signing in..." : "Login"}
                                </Button>
                            </FormGrid>
                        </section>
                    )}
                    </div>
                    {activeMethod === "form" && <div className="login-mode-spacer" aria-hidden="true" />}
                </div>

                <FloatingAlerts error={error} onDismissError={() => setError("")} />
            </div>
        </div>
    );
}
