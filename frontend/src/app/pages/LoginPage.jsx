import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { branding } from "../branding";
import Button from "../../shared/ui/Button";
import Field from "../../shared/ui/Field";
import Switch from "../../shared/ui/Switch";
import TextInput from "../../shared/ui/TextInput";
import { FloatingAlerts } from "../../shared/ui/Toast";

export default function LoginPage() {
    const navigate = useNavigate();
    const { login } = useAuth();
    const [form, setForm] = useState({username: "", password: ""});
    const [requires2fa, setRequires2fa] = useState(false);
    const [otpCode, setOtpCode] = useState("");
    const [rememberDevice, setRememberDevice] = useState(false);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    function handleChange(event) {
        const {name, value} = event.target;
        setForm((prev) => ({...prev, [name]: value}));
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setLoading(true);
        setError("");
        try {
            const result = await login(form.username, form.password, otpCode, rememberDevice);
            if (result?.requires_2fa) {
                setRequires2fa(true);
                setError("Введите код из Authenticator app");
                return;
            }
            navigate("/");
        } catch (err) {
            setError(err.message || "Login failed");
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="login-shell">
            <div className="login-card login-card-single-method">
                <div className="login-page-title">
                    <span>{branding.productName}</span>
                    <h1>{branding.loginTitle}</h1>
                    {branding.loginSubtitle && <p>{branding.loginSubtitle}</p>}
                </div>

                <section className="login-method-card login-password-section">
                    <div className="login-method-head">
                        <h2>{requires2fa ? "Подтверждение входа" : "Логин и пароль"}</h2>
                        <p>{requires2fa ? "Введите код 2FA или backup code." : "Вход в Slime Core через сайт."}</p>
                    </div>
                    <form onSubmit={handleSubmit} className="form-grid login-form-grid">
                        {!requires2fa && (
                            <>
                                <Field label="Username">
                                    <TextInput name="username" value={form.username} onChange={handleChange} autoComplete="username" required />
                                </Field>
                                <Field label="Password">
                                    <TextInput type="password" name="password" value={form.password} onChange={handleChange} autoComplete="current-password" required />
                                </Field>
                            </>
                        )}
                        {requires2fa && (
                            <Field label="2FA или backup code">
                                <TextInput value={otpCode} onChange={(event) => setOtpCode(event.target.value)} autoComplete="one-time-code" autoFocus required />
                            </Field>
                        )}
                        <Switch checked={rememberDevice} onChange={setRememberDevice} label="Запомнить доверенное устройство" />
                        <Button type="submit" disabled={loading}>
                            {loading ? "Вход..." : requires2fa ? "Подтвердить" : "Войти"}
                        </Button>
                        {requires2fa && (
                            <Button type="button" variant="secondary" onClick={() => {setRequires2fa(false); setOtpCode(""); setError("");}}>
                                Назад
                            </Button>
                        )}
                    </form>
                </section>
                <FloatingAlerts error={error} onDismissError={() => setError("")} />
            </div>
        </div>
    );
}
