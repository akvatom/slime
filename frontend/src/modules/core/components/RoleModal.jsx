import React, { useMemo, useState } from "react";
import Modal from "../../../shared/ui/Modal";
import Button from "../../../shared/ui/Button";
import Field from "../../../shared/ui/Field";
import Switch from "../../../shared/ui/Switch";
import TextInput from "../../../shared/ui/TextInput";
import { FloatingAlerts } from "../../../shared/ui/Toast";
import ModalActions from "../../../shared/ui/ModalActions";

function getFlagOwner(flag) {
    const key = flag.module || flag.source || "other";

    return {
        key,
        title: flag.module_title || key,
    };
}

function groupFlagsByModule(flags) {
    const map = new Map();

    for (const flag of flags) {
        const owner = getFlagOwner(flag);

        if (!map.has(owner.key)) {
            map.set(owner.key, {
                key: owner.key,
                title: owner.title,
                items: [],
            });
        }

        map.get(owner.key).items.push(flag);
    }

    return Array.from(map.values()).sort((left, right) => (
        left.key === "core" ? -1 : right.key === "core" ? 1 : left.title.localeCompare(right.title)
    ));
}

function stringToHslColor(value) {
    let hash = 0;

    for (let i = 0; i < value.length; i += 1) {
        hash = value.charCodeAt(i) + ((hash << 5) - hash);
    }

    const hue = Math.abs(hash % 360);

    return {
        headerBg: `hsla(${hue}, 70%, 55%, 0.18)`,
        bodyBg: `hsla(${hue}, 50%, 18%, 0.42)`,
        title: `hsl(${hue}, 90%, 78%)`,
        soft: `hsla(${hue}, 70%, 70%, 0.18)`,
    };
}

export default function RoleModal({
    open,
    mode,
    initialData,
    flags,
    loading,
    error,
    onClose,
    onSubmit,
}) {
    const [form, setForm] = useState(() => ({
        name: initialData?.name || "",
        description: initialData?.description || "",
        flag_ids: initialData?.flag_ids || [],
    }));
    const [validationError, setValidationError] = useState("");
    const [collapsedGroups, setCollapsedGroups] = useState({});

    React.useEffect(() => {
        setForm({
            name: initialData?.name || "",
            description: initialData?.description || "",
            flag_ids: initialData?.flag_ids || [],
        });
        setValidationError("");
    }, [initialData, open]);

    const groupedFlags = useMemo(() => groupFlagsByModule(flags || []), [flags]);

    function handleChange(event) {
        const { name, value } = event.target;

        setForm((prev) => ({
            ...prev,
            [name]: value,
        }));
    }

    function handleFlagToggle(flagId) {
        setForm((prev) => {
            const exists = prev.flag_ids.includes(flagId);

            return {
                ...prev,
                flag_ids: exists
                    ? prev.flag_ids.filter((id) => id !== flagId)
                    : [...prev.flag_ids, flagId],
            };
        });
    }

    function toggleGroup(source) {
        setCollapsedGroups((prev) => ({
            ...prev,
            [source]: !prev[source],
        }));
    }

    function handleSubmit(event) {
        event.preventDefault();
        const name = form.name.trim();
        if (!name) {
            setValidationError("Название роли обязательно");
            return;
        }

        setValidationError("");
        onSubmit({
            ...form,
            name,
            description: form.description.trim() || null,
        });
    }

    return (
        <Modal
            open={open}
            title={mode === "edit" ? "Редактирование роли" : "Создание роли"}
            onClose={onClose}
        >
            <form
                onSubmit={handleSubmit}
                style={{
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                }}
            >
                <div className="role-modal-layout">
                    <div className="role-modal-left">
                        <Field label="Название роли">
                            <TextInput
                                name="name"
                                value={form.name}
                                onChange={handleChange}
                                required
                            />
                        </Field>

                        <Field label="Описание">
                            <TextInput
                                multiline
                                name="description"
                                value={form.description}
                                onChange={handleChange}
                                rows={8}
                            />
                        </Field>

                        <div className="role-parent-note">
                            Новая роль автоматически создаётся непосредственно под вашей ролью. Положение можно изменить во вкладке «Иерархия ролей».
                        </div>
                    </div>

                    <div className="role-modal-right">
                        <div className="role-flags-header">
                            <div>
                                <div className="role-flags-title">Доступные флаги</div>
                                <div className="text-muted">Показаны только права, которые разрешено делегировать.</div>
                            </div>
                            <div className="role-flags-count">
                                Выбрано: {form.flag_ids.length}
                            </div>
                        </div>

                        <div className="role-flag-groups">
                            {groupedFlags.map((group) => {
                                const isCollapsed = !!collapsedGroups[group.key];
                                const colors = stringToHslColor(group.key);

                                return (
                                    <div
                                        key={group.key}
                                        className="role-flag-group"
                                        style={{
                                            borderColor: colors.soft,
                                            background: colors.bodyBg,
                                        }}
                                    >
                                        <button
                                            type="button"
                                            className="role-flag-group-toggle"
                                            onClick={() => toggleGroup(group.key)}
                                            style={{
                                                background: colors.headerBg,
                                                color: colors.title,
                                            }}
                                        >
                                            <span>{group.title}</span>
                                            <span>{isCollapsed ? "+" : "−"}</span>
                                        </button>

                                        {!isCollapsed && (
                                            <div
                                                className="role-flag-group-body"
                                                style={{
                                                    background: colors.bodyBg,
                                                    borderTopColor: colors.soft,
                                                }}
                                            >
                                                {group.items.map((flag) => (
                                                    <label key={flag.id} className="role-flag-item">
                                                        <Switch
                                                            checked={form.flag_ids.includes(flag.id)}
                                                            onChange={() => handleFlagToggle(flag.id)}
                                                        />

                                                        <div className="role-flag-texts">
                                                            <div className="role-flag-code">
                                                                {flag.code}
                                                            </div>
                                                            <div className="role-flag-description">
                                                                {flag.description || "Без описания"}
                                                            </div>
                                                        </div>
                                                    </label>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}

                            {!groupedFlags.length ? (
                                <div className="role-flags-empty">Нет флагов, доступных для делегирования.</div>
                            ) : null}
                        </div>
                    </div>

                    <FloatingAlerts
                        error={validationError || error}
                        onDismissError={() => setValidationError("")}
                    />

                    <ModalActions>
                        <Button type="submit" disabled={loading}>
                            {loading
                                ? (mode === "edit" ? "Сохранение..." : "Создание...")
                                : (mode === "edit" ? "Сохранить" : "Создать")}
                        </Button>

                        <Button type="button" variant="secondary" onClick={onClose}>
                            Отмена
                        </Button>
                    </ModalActions>
                </div>
            </form>
        </Modal>
    );
}
