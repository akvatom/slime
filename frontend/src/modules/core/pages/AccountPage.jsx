import React, { useEffect, useState } from "react";
import Page from "../../../shared/ui/Page";
import Card from "../../../shared/ui/Card";
import { useAuth } from "../../../app/auth";
import { useI18n } from "../../../app/i18n";
import {
    getAccountSecurityRequest,
    changeAccountPasswordRequest,
    getTelegramLinkStatusRequest,
    startTelegramLinkRequest,
    cancelTelegramLinkRequest,
    unlinkTelegramAccountRequest,
    unlinkTelegramWebAppDeviceRequest,
    getTwoFactorStatusRequest,
    setupTwoFactorRequest,
    confirmTwoFactorRequest,
    disableTwoFactorRequest,
    regenerateTwoFactorBackupCodesRequest,
    getTrustedDevicesRequest,
    revokeTrustedDeviceRequest,
    revokeAllTrustedDevicesRequest,
} from "../api";
import Button from "../../../shared/ui/Button";
import Field from "../../../shared/ui/Field";
import Switch from "../../../shared/ui/Switch";
import TextInput from "../../../shared/ui/TextInput";
import Select from "../../../shared/ui/Select";
import Modal from "../../../shared/ui/Modal";
import LoadingLogo from "../../../shared/ui/LoadingLogo";
import { FloatingAlerts, useToast } from "../../../shared/ui/Toast";
import { QRCodeSVG } from "qrcode.react";
import SectionStack from "../../../shared/ui/SectionStack";
import Badge from "../../../shared/ui/Badge";
import BadgeList from "../../../shared/ui/BadgeList";
import { WizardActions, WizardPanel, WizardShell, WizardStep, WizardSteps } from "../../../shared/ui/Wizard";


const NOTIFICATION_SETTINGS_KEY = "slime_notification_settings";

const DEFAULT_NOTIFICATION_SETTINGS = {
    enabled: true,
    sound: false,
};

export default function AccountPage() {
    const { user } = useAuth();
    const { language, setLanguage, supportedLanguages, t } = useI18n();
    const { showToast } = useToast();
    const [telegram, setTelegram] = useState(null);
    const [phoneNumber, setPhoneNumber] = useState("");
    const [security, setSecurity] = useState(null);
    const flags = security?.flags || user?.flags || [];
    const geoRequired = !!security?.geo_required;
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [twoFactor, setTwoFactor] = useState(null);
    const [twoFactorSetup, setTwoFactorSetup] = useState(null);
    const [twoFactorCode, setTwoFactorCode] = useState("");
    const [twoFactorCurrentPassword, setTwoFactorCurrentPassword] = useState("");
    const [twoFactorCurrentCode, setTwoFactorCurrentCode] = useState("");
    const [twoFactorDisablePassword, setTwoFactorDisablePassword] = useState("");
    const [twoFactorDisableCode, setTwoFactorDisableCode] = useState("");
    const [backupCodes, setBackupCodes] = useState([]);
    const [backupCodeOtp, setBackupCodeOtp] = useState("");
    const [trustedDevices, setTrustedDevices] = useState([]);
    const [showTwoFactorModal, setShowTwoFactorModal] = useState(false);
    const [twoFactorStep, setTwoFactorStep] = useState(0);
    const [showTelegramModal, setShowTelegramModal] = useState(false);
    const [telegramStep, setTelegramStep] = useState(0);
    const [twoFactorBusy, setTwoFactorBusy] = useState(false);
    const [showPasswordModal, setShowPasswordModal] = useState(false);
    const [passwordBusy, setPasswordBusy] = useState(false);
    const [passwordForm, setPasswordForm] = useState({
        current_password: "",
        new_password: "",
        confirm_password: "",
        otp_code: "",
    });

    const [notificationSettings, setNotificationSettings] = useState(() => {
        try {
            const raw = localStorage.getItem(NOTIFICATION_SETTINGS_KEY);

            if (!raw) {
                return DEFAULT_NOTIFICATION_SETTINGS;
            }

            return {
                ...DEFAULT_NOTIFICATION_SETTINGS,
                ...JSON.parse(raw),
            };
        } catch {
            return DEFAULT_NOTIFICATION_SETTINGS;
        }
    });

    function notifyError(message) {
        setError(message);
        showToast(message, "error");
    }

    function notifySuccess(message) {
        setError("");
        showToast(message, "success");
    }

    async function loadTelegramStatus() {
        const data = await getTelegramLinkStatusRequest();
        setTelegram(data);
    }

    function updateNotificationSettings(nextSettings) {
        setNotificationSettings((prev) => {
            const updated = {
                ...prev,
                ...nextSettings,
            };

            localStorage.setItem(
                NOTIFICATION_SETTINGS_KEY,
                JSON.stringify(updated),
            );

            return updated;
        });
    }

    async function handleStartTelegramLink(event) {
        event.preventDefault();

        try {
            const data = await startTelegramLinkRequest(phoneNumber.trim());
            setTelegram(data);
        } catch (err) {
            notifyError(err.message || "Не удалось начать привязку Telegram");
        }
    }

    async function handleCancelTelegramLink() {
        try {
            const data = await cancelTelegramLinkRequest();
            setTelegram(data);
        } catch (err) {
            notifyError(err.message || "Не удалось отменить привязку Telegram");
        }
    }

    async function handleUnlinkTelegram() {
        const confirmed = window.confirm("Отвязать Telegram от аккаунта?");
        if (!confirmed) return;

        try {
            const data = await unlinkTelegramAccountRequest();
            setTelegram(data);
        } catch (err) {
            notifyError(err.message || "Не удалось отвязать Telegram");
        }
    }


    async function handleUnlinkTelegramWebAppDevice() {
        const confirmed = window.confirm(
            "Сбросить Telegram WebApp-устройство для QR-входа? Старый SecureStorage-токен на телефоне станет недействительным, а новый телефон сможет пройти первичную привязку при запуске WebApp.",
        );
        if (!confirmed) return;

        try {
            await unlinkTelegramWebAppDeviceRequest();
            const data = await getAccountSecurityRequest();
            setSecurity(data);
        } catch (err) {
            notifyError(err.message || "Не удалось сбросить WebApp-устройство");
        }
    }

    async function loadTwoFactorStatus() {
        const data = await getTwoFactorStatusRequest();
        setTwoFactor(data);
    }

    async function handleSetupTwoFactor() {
        setError("");

        try {
            const data = await setupTwoFactorRequest(
                twoFactorCurrentPassword,
                twoFactorCurrentCode.trim(),
            );
            setTwoFactorSetup(data);
            setTwoFactorStep(1);
        } catch (err) {
            notifyError(err.message || "Не удалось начать настройку 2FA");
        }
    }

    async function handleConfirmTwoFactor(event) {
        event.preventDefault();
        if (twoFactorBusy) return;
        setError("");
        setTwoFactorBusy(true);

        try {
            const result = await confirmTwoFactorRequest(twoFactorCode.trim());
            setBackupCodes(result.backup_codes || []);
            setTwoFactorCode("");
            setTwoFactorSetup(null);
            setTwoFactorStep(2);
            notifySuccess("2FA включена");
            await loadTwoFactorStatus();
        } catch (err) {
            notifyError(err.message || "Не удалось подтвердить 2FA");
        } finally {
            setTwoFactorBusy(false);
        }
    }

    async function handleDisableTwoFactor(event) {
        event.preventDefault();
        if (twoFactorBusy) return;
        setError("");
        setTwoFactorBusy(true);

        try {
            await disableTwoFactorRequest(
                twoFactorDisablePassword,
                twoFactorDisableCode.trim(),
            );
            setTwoFactorDisablePassword("");
            setTwoFactorDisableCode("");
            setBackupCodes([]);
            setShowTwoFactorModal(false);
            notifySuccess("2FA отключена");
            await loadTwoFactorStatus();
        } catch (err) {
            notifyError(err.message || "Не удалось отключить 2FA");
        } finally {
            setTwoFactorBusy(false);
        }
    }

    async function handleRegenerateBackupCodes(event) {
        event.preventDefault();
        if (twoFactorBusy) return;
        setError("");
        setTwoFactorBusy(true);

        try {
            const result = await regenerateTwoFactorBackupCodesRequest(backupCodeOtp.trim());
            setBackupCodes(result.codes || []);
            setBackupCodeOtp("");
            notifySuccess("Backup codes пересозданы");
        } catch (err) {
            notifyError(err.message || "Не удалось пересоздать backup codes");
        } finally {
            setTwoFactorBusy(false);
        }
    }

    function openPasswordModal() {
        setPasswordForm({
            current_password: "",
            new_password: "",
            confirm_password: "",
            otp_code: "",
        });
        setShowPasswordModal(true);
        setError("");
    }

    function handlePasswordFieldChange(event) {
        const { name, value } = event.target;
        setPasswordForm((prev) => ({ ...prev, [name]: value }));
    }

    async function handleChangePassword(event) {
        event.preventDefault();
        if (passwordBusy) return;

        if (passwordForm.new_password.length < 8) {
            notifyError("Новый пароль должен быть минимум 8 символов");
            return;
        }

        if (passwordForm.new_password !== passwordForm.confirm_password) {
            notifyError("Новые пароли не совпадают");
            return;
        }

        setPasswordBusy(true);
        setError("");

        try {
            await changeAccountPasswordRequest({
                current_password: passwordForm.current_password,
                new_password: passwordForm.new_password,
                otp_code: passwordForm.otp_code.trim(),
            });
            setShowPasswordModal(false);
            setPasswordForm({
                current_password: "",
                new_password: "",
                confirm_password: "",
                otp_code: "",
            });
            notifySuccess("Пароль изменён");
        } catch (err) {
            notifyError(err.message || "Не удалось изменить пароль");
        } finally {
            setPasswordBusy(false);
        }
    }

    async function loadTrustedDevices() {
        const data = await getTrustedDevicesRequest();
        setTrustedDevices(data);
    }

    async function handleRevokeTrustedDevice(deviceId) {
        const confirmed = window.confirm("Отозвать доверенное устройство?");
        if (!confirmed) return;

        await revokeTrustedDeviceRequest(deviceId);
        await loadTrustedDevices();
    }

    async function handleRevokeAllTrustedDevices() {
        const confirmed = window.confirm("Отозвать все доверенные устройства?");
        if (!confirmed) return;

        await revokeAllTrustedDevicesRequest();
        await loadTrustedDevices();
    }

    function openTwoFactorWizard() {
        setTwoFactorCode("");
        setTwoFactorCurrentPassword("");
        setTwoFactorCurrentCode("");
        setTwoFactorDisablePassword("");
        setTwoFactorDisableCode("");
        setBackupCodeOtp("");
        setBackupCodes([]);
        setTwoFactorStep(0);
        setShowTwoFactorModal(true);
    }

    async function handleTwoFactorNext() {
        if (twoFactorStep === 0) {
            await handleSetupTwoFactor();
            return;
        }
        if (twoFactorStep === 2) {
            setShowTwoFactorModal(false);
        }
    }

    function openTelegramWizard() {
        setTelegramStep(telegram?.pending ? 1 : telegram?.telegram_linked ? 2 : 0);
        setShowTelegramModal(true);
        setError("");
    }

    async function handleTelegramWizardStart(event) {
        event.preventDefault();
        setError("");
        try {
            const data = await startTelegramLinkRequest(phoneNumber.trim());
            setTelegram(data);
            setTelegramStep(1);
        } catch (err) {
            notifyError(err.message || "Не удалось начать привязку Telegram");
        }
    }

    async function refreshTelegramWizardStatus() {
        try {
            await loadTelegramStatus();
            const status = await getTelegramLinkStatusRequest();
            setTelegram(status);
            if (status.telegram_linked) {
                setTelegramStep(2);
                notifySuccess("Telegram привязан");
            } else {
                notifyError("Telegram ещё не привязан. Проверь контакт и код в боте.");
            }
        } catch (err) {
            notifyError(err.message || "Не удалось проверить Telegram привязку");
        }
    }


    useEffect(() => {
        function handleBeforeUnload(event) {
            if (!showTwoFactorModal && !showTelegramModal && !showPasswordModal) {
                return undefined;
            }

            event.preventDefault();
            event.returnValue = "";
            return "";
        }

        window.addEventListener("beforeunload", handleBeforeUnload);
        return () => window.removeEventListener("beforeunload", handleBeforeUnload);
    }, [showPasswordModal, showTwoFactorModal, showTelegramModal]);

    useEffect(() => {
        async function loadSecurity() {
            try {
                const data = await getAccountSecurityRequest();
                setSecurity(data);
                await loadTelegramStatus();
                await loadTwoFactorStatus();
                await loadTrustedDevices();
            } catch (err) {
                notifyError(err.message || "Ошибка загрузки аккаунта");
            } finally {
                setLoading(false);
            }
        }

        loadSecurity();
    }, []);

    function renderTwoFactorWizard() {
        if (twoFactor?.enabled) {
            return (
                <Modal
                    open={showTwoFactorModal}
                    title="Управление 2FA"
                    onClose={() => !twoFactorBusy && setShowTwoFactorModal(false)}
                    closeOnBackdrop={false}
                >
                    <WizardShell>
                        <WizardPanel>
                            <h4>2FA включена</h4>
                            <p>Здесь можно пересоздать backup codes или отключить двухфакторную аутентификацию. Для отключения нужны текущий пароль и одноразовый код.</p>

                            {backupCodes.length > 0 && (
                                <div className="backup-codes-box">
                                    <b>Backup codes</b>
                                    <p>Сохраните эти коды. Они показываются только один раз.</p>
                                    <div className="backup-codes-grid">
                                        {backupCodes.map((code) => <code key={code}>{code}</code>)}
                                    </div>
                                </div>
                            )}

                            <form onSubmit={handleRegenerateBackupCodes} className="two-factor-form">
                                <Field label="OTP код для пересоздания backup codes">
                                    <TextInput
                                        value={backupCodeOtp}
                                        onChange={(e) => setBackupCodeOtp(e.target.value)}
                                        placeholder="123456"
                                        required
                                    />
                                </Field>
                                <Button type="submit" variant="secondary" disabled={twoFactorBusy}>Пересоздать backup codes</Button>
                            </form>

                            <form onSubmit={handleDisableTwoFactor} className="two-factor-form">
                                <Field label="Текущий пароль">
                                    <TextInput
                                        type="password"
                                        value={twoFactorDisablePassword}
                                        onChange={(e) => setTwoFactorDisablePassword(e.target.value)}
                                        autoComplete="current-password"
                                        required
                                    />
                                </Field>
                                <Field label="Код для отключения 2FA">
                                    <TextInput
                                        value={twoFactorDisableCode}
                                        onChange={(e) => setTwoFactorDisableCode(e.target.value)}
                                        placeholder="123456"
                                        required
                                    />
                                </Field>
                                <Button type="submit" variant="danger" disabled={twoFactorBusy}>Отключить 2FA</Button>
                            </form>
                        </WizardPanel>

                        <WizardActions>
                            <Button type="button" variant="secondary" disabled={twoFactorBusy} onClick={() => setShowTwoFactorModal(false)}>Закрыть</Button>
                        </WizardActions>
                    </WizardShell>
                </Modal>
            );
        }

        return (
            <Modal
                open={showTwoFactorModal}
                title="Настройка 2FA"
                onClose={() => !twoFactorBusy && setShowTwoFactorModal(false)}
                closeOnBackdrop={false}
            >
                <WizardShell>
                    <WizardSteps>
                        {["Подготовка", "QR и код", "Backup codes"].map((step, index) => (
                            <WizardStep key={step} active={index === twoFactorStep}>
                                <span>{index + 1}</span>
                                <b>{step}</b>
                            </WizardStep>
                        ))}
                    </WizardSteps>

                    {twoFactorStep === 0 && (
                        <WizardPanel>
                            <h4>Подтверди текущую учётную запись</h4>
                            <p>Перед созданием нового 2FA-секрета нужен текущий пароль.</p>
                            <Field label="Текущий пароль">
                                <TextInput
                                    type="password"
                                    value={twoFactorCurrentPassword}
                                    onChange={(e) => setTwoFactorCurrentPassword(e.target.value)}
                                    autoComplete="current-password"
                                    required
                                />
                            </Field>
                            {twoFactor?.enabled && (
                                <Field label="Текущий 2FA код">
                                    <TextInput
                                        value={twoFactorCurrentCode}
                                        onChange={(e) => setTwoFactorCurrentCode(e.target.value)}
                                        placeholder="123456 или backup code"
                                        required
                                    />
                                </Field>
                            )}
                            <p>После проверки старый 2FA останется активным до подтверждения нового QR-кода.</p>
                        </WizardPanel>
                    )}

                    {twoFactorStep === 1 && twoFactorSetup && (
                        <WizardPanel as="form" onSubmit={handleConfirmTwoFactor} >
                            <div className="two-factor-setup two-factor-setup-modal">
                                <div className="two-factor-qr">
                                    <QRCodeSVG value={twoFactorSetup.otpauth_url} size={180} />
                                </div>
                                <SectionStack>
                                    <div>
                                        <div className="account-label">Secret</div>
                                        <div className="account-value">{twoFactorSetup.secret}</div>
                                    </div>
                                    <Field label="Код из приложения">
                                        <TextInput
                                            value={twoFactorCode}
                                            onChange={(e) => setTwoFactorCode(e.target.value)}
                                            placeholder="123456"
                                            required
                                        />
                                    </Field>
                                    <WizardActions>
                                        <Button type="submit" disabled={twoFactorBusy}>Подтвердить 2FA</Button>
                                    </WizardActions>
                                </SectionStack>
                            </div>
                        </WizardPanel>
                    )}

                    {twoFactorStep === 2 && (
                        <WizardPanel>
                            <h4>2FA включена</h4>
                            {backupCodes.length > 0 ? (
                                <div className="backup-codes-box">
                                    <b>Backup codes</b>
                                    <p>Сохраните эти коды. Они показываются только один раз.</p>
                                    <div className="backup-codes-grid">
                                        {backupCodes.map((code) => <code key={code}>{code}</code>)}
                                    </div>
                                </div>
                            ) : (
                                <p>Backup codes уже были показаны. Новые можно пересоздать позже через управление 2FA.</p>
                            )}
                        </WizardPanel>
                    )}

                    <WizardActions>
                        <Button type="button" variant="secondary" disabled={twoFactorBusy || twoFactorStep === 0} onClick={() => setTwoFactorStep((prev) => Math.max(0, prev - 1))}>Prev</Button>
                        {twoFactorStep !== 1 && (
                            <Button type="button" disabled={twoFactorBusy} onClick={handleTwoFactorNext}>{twoFactorStep === 2 ? "Готово" : "Next"}</Button>
                        )}
                    </WizardActions>
                </WizardShell>
            </Modal>
        );
    }

    function renderPasswordModal() {
        return (
            <Modal
                open={showPasswordModal}
                title="Смена пароля"
                onClose={() => !passwordBusy && setShowPasswordModal(false)}
                closeOnBackdrop={false}
            >
                <WizardShell as="form" onSubmit={handleChangePassword} >
                    <WizardPanel className="section-stack">
                        <p>Смена пароля доступна только при включённой 2FA. Подтверди действие текущим OTP-кодом или backup code.</p>

                        <Field label="Текущий пароль">
                            <TextInput
                                type="password"
                                name="current_password"
                                value={passwordForm.current_password}
                                onChange={handlePasswordFieldChange}
                                autoComplete="current-password"
                                required
                            />
                        </Field>

                        <Field label="Новый пароль" hint="Минимум 8 символов">
                            <TextInput
                                type="password"
                                name="new_password"
                                value={passwordForm.new_password}
                                onChange={handlePasswordFieldChange}
                                autoComplete="new-password"
                                minLength={8}
                                required
                            />
                        </Field>

                        <Field label="Повтор нового пароля">
                            <TextInput
                                type="password"
                                name="confirm_password"
                                value={passwordForm.confirm_password}
                                onChange={handlePasswordFieldChange}
                                autoComplete="new-password"
                                minLength={8}
                                required
                            />
                        </Field>

                        <Field label="Код 2FA">
                            <TextInput
                                name="otp_code"
                                value={passwordForm.otp_code}
                                onChange={handlePasswordFieldChange}
                                placeholder="123456 или backup code"
                                autoComplete="one-time-code"
                                required
                            />
                        </Field>
                    </WizardPanel>

                    <WizardActions>
                        <Button type="submit" disabled={passwordBusy}>
                            {passwordBusy ? "Смена..." : "Изменить пароль"}
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            disabled={passwordBusy}
                            onClick={() => setShowPasswordModal(false)}
                        >
                            Отмена
                        </Button>
                    </WizardActions>
                </WizardShell>
            </Modal>
        );
    }

    function renderTelegramWizard() {
        if (telegram?.telegram_linked) {
            return (
                <Modal
                    open={showTelegramModal}
                    title="Telegram привязка"
                    onClose={() => setShowTelegramModal(false)}
                    closeOnBackdrop={false}
                >
                    <WizardShell>
                        <WizardPanel>
                            <h4>Аккаунт привязан</h4>
                            <div className="account-grid">
                                <div>
                                    <div className="account-label">Username</div>
                                    <div className="account-value">@{telegram.telegram_username || "-"}</div>
                                </div>
                                <div>
                                    <div className="account-label">Телефон</div>
                                    <div className="account-value">{telegram.telegram_phone || "-"}</div>
                                </div>
                                <div>
                                    <div className="account-label">Telegram user ID</div>
                                    <div className="account-value">{telegram.telegram_user_id || "-"}</div>
                                </div>
                            </div>
                            <p>Здесь можно проверить актуальный статус или отвязать Telegram от аккаунта.</p>
                        </WizardPanel>
                        <WizardActions>
                            <Button type="button" variant="secondary" onClick={refreshTelegramWizardStatus}>Проверить статус</Button>
                            <Button type="button" variant="danger" onClick={handleUnlinkTelegram}>Отвязать</Button>
                        </WizardActions>
                    </WizardShell>
                </Modal>
            );
        }

        return (
            <Modal
                open={showTelegramModal}
                title="Привязка Telegram"
                onClose={() => setShowTelegramModal(false)}
                closeOnBackdrop={false}
            >
                <WizardShell>
                    <WizardSteps>
                        {["Телефон", "Бот", "Подтверждение"].map((step, index) => (
                            <WizardStep key={step} active={index === telegramStep}>
                                <span>{index + 1}</span>
                                <b>{step}</b>
                            </WizardStep>
                        ))}
                    </WizardSteps>

                    {telegramStep === 0 && (
                        <WizardPanel as="form" onSubmit={handleTelegramWizardStart} >
                            <h4>Укажи номер Telegram</h4>
                            <p>После старта бот попросит поделиться контактом и ввести одноразовый код.</p>
                            <Field label="Телефон">
                                <TextInput
                                    value={phoneNumber}
                                    onChange={(e) => setPhoneNumber(e.target.value)}
                                    placeholder="+998901234567"
                                    required
                                />
                            </Field>
                            <WizardActions>
                                <Button type="submit">Next</Button>
                            </WizardActions>
                        </WizardPanel>
                    )}

                    {telegramStep === 1 && (
                        <WizardPanel>
                            <h4>Подтверди в Telegram-боте</h4>
                            <p>Открой системного Telegram-бота, отправь /start, нажми «Поделиться контактом», затем отправь код ниже.</p>
                            <div className="constructor-node-help-card">
                                <b>{telegram?.code || "Код будет создан после старта"}</b>
                                <span>{telegram?.contact_verified ? "Контакт подтверждён, бот ждёт код" : "Сначала поделись контактом в боте"}</span>
                            </div>
                        </WizardPanel>
                    )}

                    {telegramStep === 2 && (
                        <WizardPanel>
                            <h4>Проверка привязки</h4>
                            <p>Нажми проверку после ввода кода в боте.</p>
                        </WizardPanel>
                    )}

                    {telegramStep !== 0 && (
                        <WizardActions>
                            <Button type="button" variant="secondary" disabled={telegramStep === 0} onClick={() => setTelegramStep((prev) => Math.max(0, prev - 1))}>Prev</Button>
                            {telegramStep === 1 ? (
                                <Button type="button" onClick={() => setTelegramStep(2)}>Next</Button>
                            ) : (
                                <Button type="button" onClick={refreshTelegramWizardStatus}>Проверить статус</Button>
                            )}
                        </WizardActions>
                    )}
                </WizardShell>
            </Modal>
        );
    }

    if (loading) {
        return (
            <Page
                title="Мой аккаунт"
                subtitle="Профиль, безопасность и Telegram-привязка"
                actions={
                    <Button onClick={() => window.location.reload()}>
                        Обновить
                    </Button>
                }
            >
                <FloatingAlerts error={error} onDismissError={() => setError("")} />
                <LoadingLogo inline label="Загрузка аккаунта" />
            </Page>
        );
    }

    return (
        <Page
            title="Мой аккаунт"
            subtitle="Профиль, безопасность и Telegram-привязка"
            actions={
                <Button onClick={() => window.location.reload()}>
                    Обновить
                </Button>
            }
        >
            <Card title="Профиль">
                <div className="account-grid">
                    <div>
                        <div className="account-label">ФИО</div>
                        <div className="account-value">{user?.full_name || "-"}</div>
                    </div>

                    <div>
                        <div className="account-label">Логин</div>
                        <div className="account-value">@{user?.username || "-"}</div>
                    </div>

                    <div>
                        <div className="account-label">Роль</div>
                        <div className="account-value">{user?.role || "-"}</div>
                    </div>

                    <div>
                        <div className="account-label">Geo required</div>
                        <div className={geoRequired ? "badge badge-warning" : "badge badge-success"}>
                            {geoRequired ? "Требуется" : "Не требуется"}
                        </div>
                    </div>
                </div>
            </Card>

            <Card title={t("Язык интерфейса")}>
                <div className="account-security-list">
                    <div className="account-security-item">
                        <div>
                            <b>{t("Язык")}</b>
                            <p>{t("Изменение языка применяется сразу и сохраняется в аккаунте.")}</p>
                        </div>
                        <div className="account-language-select">
                            <Select
                                value={language}
                                onChange={(value) => setLanguage(value)}
                                options={supportedLanguages.map((item) => ({
                                    value: item.value,
                                    label: item.label,
                                }))}
                            />
                        </div>
                    </div>
                </div>
            </Card>

            <Card title="Настройки уведомлений">
                <div className="account-security-list">
                    <div className="account-security-item">
                        <div>
                            <b>Уведомления</b>
                            <p>
                                Показывать счётчик и список уведомлений в верхней панели.
                            </p>
                        </div>

                        <Switch
                            checked={notificationSettings.enabled}
                            onChange={(checked) =>
                                updateNotificationSettings({
                                    enabled: checked,
                                })
                            }
                            label="Включено"
                        />
                    </div>

                    <div className="account-security-item">
                        <div>
                            <b>Звук уведомлений</b>
                            <p>
                                Подготовка под будущие звуковые уведомления.
                            </p>
                        </div>

                        <Switch
                            checked={notificationSettings.sound}
                            disabled={!notificationSettings.enabled}
                            onChange={(checked) =>
                                updateNotificationSettings({
                                    sound: checked,
                                })
                            }
                            label="Звук"
                        />
                    </div>
                </div>
            </Card>

            <Card title="Безопасность">
                <div className="account-security-list">
                    <div className="account-security-item">
                        <div>
                            <b>2FA / OTP</b>

                            {twoFactor?.enabled ? (
                                <p>
                                    Двухфакторная аутентификация включена. Для входа потребуется код из Authenticator app.
                                </p>
                            ) : (
                                <p>
                                    Включите 2FA через Google Authenticator, Aegis, 1Password или другое OTP-приложение.
                                </p>
                            )}

                        </div>


                        <div className="account-telegram-actions">
                            {!twoFactor?.enabled && !twoFactorSetup && (
                                <Button onClick={openTwoFactorWizard}>
                                    Настроить 2FA
                                </Button>
                            )}

                            {twoFactor?.enabled && (
                                <Button variant="secondary" onClick={openTwoFactorWizard}>
                                    Управлять 2FA
                                </Button>
                            )}
                        </div>
                    </div>
                    <div className="account-security-item">
                        <div>
                            <b>Пароль</b>
                            <p>
                                {twoFactor?.enabled
                                    ? "Для смены потребуется текущий пароль и код 2FA."
                                    : "Сначала включите 2FA. Без неё смена пароля через аккаунт заблокирована."}
                            </p>
                        </div>

                        <div className="account-telegram-actions">
                            <Button
                                variant="secondary"
                                disabled={!twoFactor?.enabled}
                                onClick={openPasswordModal}
                            >
                                Изменить пароль
                            </Button>
                        </div>
                    </div>

                    <div className="account-security-item">
                        <div>
                            <b>Telegram привязка</b>

                            {telegram?.telegram_linked ? (
                                <p>
                                    Привязан: @{telegram.telegram_username || "-"} / {telegram.telegram_phone || "-"}
                                </p>
                            ) : telegram?.pending ? (
                                <p>
                                    Шаг 1: открой системного Telegram-бота и отправь <b>/start</b>.
                                    <br />
                                    Шаг 2: нажми в боте кнопку <b>Поделиться контактом</b>.
                                    <br />
                                    Шаг 3: после подтверждения контакта отправь код: <b>{telegram.code}</b>.
                                    <br />
                                    {telegram.contact_verified ? "Контакт уже подтверждён, бот ждёт код." : "Контакт ещё не подтверждён."}
                                </p>
                            ) : (
                                <p>
                                    Введите номер телефона. Затем бот попросит поделиться контактом и ввести одноразовый код.
                                </p>
                            )}
                        </div>

                        <div className="account-telegram-actions">
                            {!telegram?.telegram_linked && !telegram?.pending && (
                                <Button onClick={openTelegramWizard}>
                                    Настроить Telegram
                                </Button>
                            )}

                            {telegram?.pending && (
                                <>
                                    <Button variant="secondary" onClick={openTelegramWizard}>
                                        Открыть настройку
                                    </Button>
                                    <Button variant="secondary" onClick={handleCancelTelegramLink}>
                                        Отменить
                                    </Button>
                                </>
                            )}

                            {telegram?.telegram_linked && (
                                <>
                                    <Badge className="badge-success">Linked</Badge>
                                    <Button variant="secondary" onClick={openTelegramWizard}>
                                        Детали
                                    </Button>
                                </>
                            )}
                        </div>
                    </div>

                    <div className="account-security-item">
                        <div>
                            <b>QR вход через Telegram WebApp</b>
                            <p>
                                QR-вход доступен через привязанный Telegram WebApp. QR-код живёт 30 секунд.
                                Геолокация и биометрия запрашиваются только в момент QR-авторизации.
                            </p>
                        </div>
                        <div className="account-telegram-actions">
                            <span className={security?.qr_login_available ? "badge badge-success" : "badge"}>
                                {security?.qr_login_available
                                    ? (security?.telegram_webapp_device_bound ? "Device linked" : "Available")
                                    : "Link Telegram first"}
                            </span>
                            {security?.telegram_webapp_device_bound && (
                                <Button variant="danger" onClick={handleUnlinkTelegramWebAppDevice}>
                                    Сбросить WebApp-устройство
                                </Button>
                            )}
                        </div>
                    </div>
                </div>
            </Card>

            <Card
                title="Доверенные устройства"
                actions={
                    trustedDevices.length > 0 && (
                        <Button variant="danger" onClick={handleRevokeAllTrustedDevices}>
                            Отозвать все
                        </Button>
                    )
                }
            >
                <div className="trusted-devices-list">
                    {trustedDevices.map((device) => (
                        <div key={device.id} className="trusted-device-item">
                            <div>
                                <div className="trusted-device-title">
                                    {device.name || "Trusted browser"}
                                    {device.is_current && (
                                        <Badge className="badge-success">
                                            current
                                        </Badge>
                                    )}
                                </div>

                                <div className="trusted-device-meta">
                                    IP: {device.ip_address || "-"}
                                </div>

                                <div className="trusted-device-meta">
                                    Last used: {device.last_used_at || "-"}
                                </div>

                                <div className="trusted-device-meta">
                                    Expires: {device.expires_at || "-"}
                                </div>

                                <div className="trusted-device-agent">
                                    {device.user_agent || "-"}
                                </div>
                            </div>

                            <Button
                                variant="danger"
                                onClick={() => handleRevokeTrustedDevice(device.id)}
                            >
                                Отозвать
                            </Button>
                        </div>
                    ))}

                    {!trustedDevices.length && (
                        <div className="trusted-device-empty">
                            Нет доверенных устройств
                        </div>
                    )}
                </div>
            </Card>
            <Card title="Флаги доступа">
                <BadgeList>
                    {flags.length ? (
                        flags.map((flag) => (
                            <Badge key={flag} >
                                {flag}
                            </Badge>
                        ))
                    ) : (
                        <span>Нет флагов</span>
                    )}
                </BadgeList>
            </Card>


            {renderPasswordModal()}
            {renderTwoFactorWizard()}
            {renderTelegramWizard()}
        </Page>
    );
}