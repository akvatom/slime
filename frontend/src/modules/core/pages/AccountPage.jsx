import React, { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import Page from "../../../shared/ui/Page";
import Card from "../../../shared/ui/Card";
import Button from "../../../shared/ui/Button";
import Field from "../../../shared/ui/Field";
import Switch from "../../../shared/ui/Switch";
import TextInput from "../../../shared/ui/TextInput";
import Modal from "../../../shared/ui/Modal";
import LoadingLogo from "../../../shared/ui/LoadingLogo";
import { useAuth } from "../../../app/auth";
import { useToast } from "../../../shared/ui/Toast";
import {
    changeAccountPasswordRequest,
    confirmTwoFactorRequest,
    disableTwoFactorRequest,
    getAccountSecurityRequest,
    getTrustedDevicesRequest,
    getTwoFactorStatusRequest,
    regenerateTwoFactorBackupCodesRequest,
    revokeAllTrustedDevicesRequest,
    revokeTrustedDeviceRequest,
    setupTwoFactorRequest,
} from "../api";

const NOTIFICATION_SETTINGS_KEY = "slime_notification_settings";
const DEFAULT_NOTIFICATION_SETTINGS = {enabled: true, sound: false};

export default function AccountPage() {
    const {user} = useAuth();
    const {showToast} = useToast();
    const [security, setSecurity] = useState(null);
    const [twoFactor, setTwoFactor] = useState(null);
    const [trustedDevices, setTrustedDevices] = useState([]);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [showTwoFactorModal, setShowTwoFactorModal] = useState(false);
    const [showPasswordModal, setShowPasswordModal] = useState(false);
    const [setup, setSetup] = useState(null);
    const [setupCode, setSetupCode] = useState("");
    const [disableCode, setDisableCode] = useState("");
    const [backupOtp, setBackupOtp] = useState("");
    const [backupCodes, setBackupCodes] = useState([]);
    const [passwordForm, setPasswordForm] = useState({current_password: "", new_password: "", confirm_password: "", otp_code: ""});
    const [notificationSettings, setNotificationSettings] = useState(() => {
        try {
            return {...DEFAULT_NOTIFICATION_SETTINGS, ...JSON.parse(localStorage.getItem(NOTIFICATION_SETTINGS_KEY) || "{}")}
        } catch {
            return DEFAULT_NOTIFICATION_SETTINGS;
        }
    });

    async function load() {
        setLoading(true);
        try {
            const [securityData, twoFactorData, devices] = await Promise.all([
                getAccountSecurityRequest(),
                getTwoFactorStatusRequest(),
                getTrustedDevicesRequest(),
            ]);
            setSecurity(securityData);
            setTwoFactor(twoFactorData);
            setTrustedDevices(devices || []);
        } catch (err) {
            showToast(err.message || "Не удалось загрузить аккаунт", "error");
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => { load(); }, []);

    function updateNotifications(patch) {
        const next = {...notificationSettings, ...patch};
        setNotificationSettings(next);
        localStorage.setItem(NOTIFICATION_SETTINGS_KEY, JSON.stringify(next));
    }

    async function startTwoFactor() {
        setBusy(true);
        try {
            const data = await setupTwoFactorRequest();
            setSetup(data);
            setSetupCode("");
        } catch (err) {
            showToast(err.message || "Не удалось начать настройку 2FA", "error");
        } finally { setBusy(false); }
    }

    async function confirmTwoFactor(event) {
        event.preventDefault();
        setBusy(true);
        try {
            const result = await confirmTwoFactorRequest(setupCode.trim());
            setBackupCodes(result.backup_codes || result.codes || []);
            setSetup(null);
            setSetupCode("");
            setTwoFactor({enabled: true});
            showToast("2FA включена", "success");
        } catch (err) {
            showToast(err.message || "Неверный код", "error");
        } finally { setBusy(false); }
    }

    async function disableTwoFactor(event) {
        event.preventDefault();
        setBusy(true);
        try {
            await disableTwoFactorRequest(disableCode.trim());
            setTwoFactor({enabled: false});
            setDisableCode("");
            setBackupCodes([]);
            setShowTwoFactorModal(false);
            showToast("2FA отключена", "success");
        } catch (err) {
            showToast(err.message || "Не удалось отключить 2FA", "error");
        } finally { setBusy(false); }
    }

    async function regenerateBackupCodes(event) {
        event.preventDefault();
        setBusy(true);
        try {
            const result = await regenerateTwoFactorBackupCodesRequest(backupOtp.trim());
            setBackupCodes(result.codes || []);
            setBackupOtp("");
            showToast("Backup codes пересозданы", "success");
        } catch (err) {
            showToast(err.message || "Не удалось пересоздать backup codes", "error");
        } finally { setBusy(false); }
    }

    async function changePassword(event) {
        event.preventDefault();
        if (passwordForm.new_password.length < 8) {
            showToast("Новый пароль должен быть минимум 8 символов", "error");
            return;
        }
        if (passwordForm.new_password !== passwordForm.confirm_password) {
            showToast("Новые пароли не совпадают", "error");
            return;
        }
        setBusy(true);
        try {
            await changeAccountPasswordRequest({
                current_password: passwordForm.current_password,
                new_password: passwordForm.new_password,
                otp_code: passwordForm.otp_code.trim(),
            });
            setPasswordForm({current_password: "", new_password: "", confirm_password: "", otp_code: ""});
            setShowPasswordModal(false);
            showToast("Пароль изменён", "success");
        } catch (err) {
            showToast(err.message || "Не удалось изменить пароль", "error");
        } finally { setBusy(false); }
    }

    async function revokeDevice(id) {
        try { await revokeTrustedDeviceRequest(id); await load(); showToast("Устройство отозвано", "success"); }
        catch (err) { showToast(err.message || "Не удалось отозвать устройство", "error"); }
    }

    async function revokeAllDevices() {
        if (!window.confirm("Отозвать все доверенные устройства?")) return;
        try { await revokeAllTrustedDevicesRequest(); await load(); showToast("Все устройства отозваны", "success"); }
        catch (err) { showToast(err.message || "Не удалось отозвать устройства", "error"); }
    }

    if (loading) return <LoadingLogo />;
    const flags = security?.flags || user?.flags || [];

    return (
        <Page title="Мой аккаунт" subtitle="Профиль, 2FA и доверенные устройства">
            <Card title="Профиль">
                <div className="account-profile-grid">
                    <div><span>Имя</span><b>{security?.full_name || user?.full_name || "-"}</b></div>
                    <div><span>Username</span><b>{security?.username || user?.username || "-"}</b></div>
                    <div><span>Роль</span><b>{security?.role || user?.role || "-"}</b></div>
                </div>
            </Card>

            <Card title="Уведомления">
                <div className="account-notification-settings">
                    <Switch checked={notificationSettings.enabled} onChange={(enabled) => updateNotifications({enabled})} label="Включены" />
                    <Switch checked={notificationSettings.sound} disabled={!notificationSettings.enabled} onChange={(sound) => updateNotifications({sound})} label="Звук" />
                </div>
            </Card>

            <Card title="Безопасность">
                <div className="account-security-list">
                    <div className="account-security-item">
                        <div><b>2FA / OTP</b><p>{twoFactor?.enabled ? "Двухфакторная аутентификация включена." : "Добавьте Authenticator-приложение и сохраните backup codes."}</p></div>
                        <div className="account-security-actions">
                            <Button onClick={() => {setShowTwoFactorModal(true); if (!twoFactor?.enabled) startTwoFactor();}}>{twoFactor?.enabled ? "Управлять 2FA" : "Настроить 2FA"}</Button>
                        </div>
                    </div>
                    <div className="account-security-item">
                        <div><b>Пароль</b><p>{twoFactor?.enabled ? "Для смены нужен текущий пароль и код 2FA." : "Смена пароля из профиля доступна после включения 2FA."}</p></div>
                        <div className="account-security-actions"><Button variant="secondary" disabled={!twoFactor?.enabled} onClick={() => setShowPasswordModal(true)}>Изменить пароль</Button></div>
                    </div>
                </div>
            </Card>

            <Card title="Доверенные устройства" actions={trustedDevices.length ? <Button variant="danger" onClick={revokeAllDevices}>Отозвать все</Button> : null}>
                <div className="trusted-devices-list">
                    {trustedDevices.map((device) => (
                        <div key={device.id} className="trusted-device-item">
                            <div>
                                <div className="trusted-device-title">{device.name || "Trusted browser"}{device.is_current && <span className="badge badge-success">current</span>}</div>
                                <div className="trusted-device-meta">IP: {device.ip_address || "-"}</div>
                                <div className="trusted-device-meta">Last used: {device.last_used_at || "-"}</div>
                                <div className="trusted-device-meta">Expires: {device.expires_at || "-"}</div>
                                <div className="trusted-device-agent">{device.user_agent || "-"}</div>
                            </div>
                            <Button variant="danger" onClick={() => revokeDevice(device.id)}>Отозвать</Button>
                        </div>
                    ))}
                    {!trustedDevices.length && <div className="trusted-device-empty">Нет доверенных устройств</div>}
                </div>
            </Card>

            <Card title="Флаги доступа"><div className="badge-list">{flags.length ? flags.map((flag) => <span key={flag} className="badge">{flag}</span>) : <span>Нет флагов</span>}</div></Card>

            <Modal open={showTwoFactorModal} title="2FA / OTP" onClose={() => setShowTwoFactorModal(false)}>
                {!twoFactor?.enabled && setup && (
                    <form className="form-grid" onSubmit={confirmTwoFactor}>
                        <p>Отсканируйте QR-код в Authenticator-приложении.</p>
                        <div className="two-factor-qr"><QRCodeSVG value={setup.otpauth_url} size={180} /></div>
                        <Field label="Secret"><TextInput value={setup.secret || ""} readOnly /></Field>
                        <Field label="Код подтверждения"><TextInput value={setupCode} onChange={(event) => setSetupCode(event.target.value)} autoComplete="one-time-code" required /></Field>
                        <Button type="submit" disabled={busy}>Подтвердить</Button>
                    </form>
                )}
                {!twoFactor?.enabled && !setup && <Button disabled={busy} onClick={startTwoFactor}>Создать настройку 2FA</Button>}
                {twoFactor?.enabled && (
                    <>
                        <form className="form-grid" onSubmit={regenerateBackupCodes}>
                            <Field label="Код 2FA"><TextInput value={backupOtp} onChange={(event) => setBackupOtp(event.target.value)} required /></Field>
                            <Button type="submit" variant="secondary" disabled={busy}>Пересоздать backup codes</Button>
                        </form>
                        {backupCodes.length > 0 && <div className="backup-code-list">{backupCodes.map((code) => <code key={code}>{code}</code>)}</div>}
                        <form className="form-grid" onSubmit={disableTwoFactor}>
                            <Field label="Код 2FA для отключения"><TextInput value={disableCode} onChange={(event) => setDisableCode(event.target.value)} required /></Field>
                            <Button type="submit" variant="danger" disabled={busy}>Отключить 2FA</Button>
                        </form>
                    </>
                )}
            </Modal>

            <Modal open={showPasswordModal} title="Изменить пароль" onClose={() => setShowPasswordModal(false)}>
                <form className="form-grid" onSubmit={changePassword}>
                    <Field label="Текущий пароль"><TextInput type="password" value={passwordForm.current_password} onChange={(e) => setPasswordForm((p) => ({...p, current_password: e.target.value}))} required /></Field>
                    <Field label="Новый пароль"><TextInput type="password" value={passwordForm.new_password} onChange={(e) => setPasswordForm((p) => ({...p, new_password: e.target.value}))} required /></Field>
                    <Field label="Повтор нового пароля"><TextInput type="password" value={passwordForm.confirm_password} onChange={(e) => setPasswordForm((p) => ({...p, confirm_password: e.target.value}))} required /></Field>
                    <Field label="Код 2FA"><TextInput value={passwordForm.otp_code} onChange={(e) => setPasswordForm((p) => ({...p, otp_code: e.target.value}))} required /></Field>
                    <Button type="submit" disabled={busy}>Сохранить</Button>
                </form>
            </Modal>
        </Page>
    );
}
