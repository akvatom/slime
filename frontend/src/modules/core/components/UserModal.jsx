import React, { useEffect, useState } from "react";
import Modal from "../../../shared/ui/Modal";
import Button from "../../../shared/ui/Button";
import Field from "../../../shared/ui/Field";
import Select from "../../../shared/ui/Select";
import Switch from "../../../shared/ui/Switch";
import TextInput from "../../../shared/ui/TextInput";
import { FloatingAlerts } from "../../../shared/ui/Toast";
import ModalActions from "../../../shared/ui/ModalActions";

export default function UserModal({
    open,
    mode,
    initialData,
    roles,
    loading,
    error,
    onClose,
    onSubmit,
}) {
    const [form, setForm] = useState({
        full_name: "",
        username: "",
        password: "",
        confirm_password: "",
        role_id: "",
        is_active: true,
    });
    const [validationError, setValidationError] = useState("");

    useEffect(() => {
        setForm({
            full_name: initialData?.full_name || "",
            username: initialData?.username || "",
            password: "",
            confirm_password: "",
            role_id: initialData?.role_id ? String(initialData.role_id) : "",
            is_active: initialData?.is_active ?? true,
        });
        setValidationError("");
    }, [initialData, open]);

    function handleChange(event) {
        const { name, value, type, checked } = event.target;

        setForm((prev) => ({
            ...prev,
            [name]: type === "checkbox" ? checked : value,
        }));
    }

    function handleSubmit(event) {
        event.preventDefault();

        const fullName = form.full_name.trim();
        const username = form.username.trim();
        const password = form.password.trim();
        const confirmPassword = form.confirm_password.trim();

        if (!username) {
            setValidationError("Логин обязателен");
            return;
        }

        if (username.length < 3) {
            setValidationError("Логин должен быть минимум 3 символа");
            return;
        }

        if (mode === "create" && !password) {
            setValidationError("Пароль обязателен при создании пользователя");
            return;
        }

        if (password && password.length < 6) {
            setValidationError("Пароль должен быть минимум 6 символов");
            return;
        }

        if (password && password !== confirmPassword) {
            setValidationError("Пароли не совпадают");
            return;
        }

        if (!form.role_id) {
            setValidationError("Нужно выбрать роль");
            return;
        }

        setValidationError("");

        onSubmit({
            ...form,
            full_name: fullName,
            username,
            password,
            role_id: Number(form.role_id),
        });
    }

    return (
        <Modal
            open={open}
            title={mode === "edit" ? "Редактирование пользователя" : "Создание пользователя"}
            onClose={onClose}
        >
            <form onSubmit={handleSubmit} className="user-modal-layout">
                <div className="user-modal-grid">
                    <Field label="Полное имя">
                        <TextInput
                            name="full_name"
                            value={form.full_name}
                            onChange={handleChange}
                        />
                    </Field>

                    <Field label="Логин">
                        <TextInput
                            name="username"
                            value={form.username}
                            onChange={handleChange}
                            required
                        />
                    </Field>

                    <Field label={mode === "edit" ? "Новый пароль (необязательно)" : "Пароль"}>
                        <TextInput
                            type="password"
                            name="password"
                            value={form.password}
                            onChange={handleChange}
                            required={mode === "create"}
                            minLength={form.password ? 6 : undefined}
                        />
                    </Field>

                    <Field label={mode === "edit" ? "Повтор нового пароля" : "Повтор пароля"}>
                        <TextInput
                            type="password"
                            name="confirm_password"
                            value={form.confirm_password}
                            onChange={handleChange}
                            required={mode === "create"}
                        />
                    </Field>

                    <Field label="Роль">
                        <Select
                            value={form.role_id}
                            onChange={(value) =>
                                setForm((prev) => ({
                                    ...prev,
                                    role_id: value,
                                }))
                            }
                            placeholder="Выбери роль"
                            portal
                            menuPlacement="top"
                            options={[
                                { value: "", label: "Выбери роль" },
                                ...roles.map((role) => ({
                                    value: String(role.id),
                                    label: `${role.name}${role.parent_name ? ` · под ${role.parent_name}` : ""} — ${role.description || "Без описания"}`,
                                })),
                            ]}
                        />
                    </Field>

                    <Switch
                        checked={form.is_active}
                        onChange={(checked) =>
                            setForm((prev) => ({
                                ...prev,
                                is_active: checked,
                            }))
                        }
                        label="Активен"
                    />
                </div>

                <FloatingAlerts
                    error={validationError || error}
                    onDismissError={() => setValidationError("")}
                />

                <ModalActions className="user-modal-actions">
                    <Button type="submit" disabled={loading}>
                        {loading
                            ? (mode === "edit" ? "Сохранение..." : "Создание...")
                            : (mode === "edit" ? "Сохранить" : "Создать")}
                    </Button>

                    <Button type="button" variant="secondary" onClick={onClose}>
                        Отмена
                    </Button>
                </ModalActions>
            </form>
        </Modal>
    );
}