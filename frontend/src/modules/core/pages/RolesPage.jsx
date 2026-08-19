import React, { useEffect, useMemo, useState } from "react";
import {
    createRoleRequest,
    deleteRoleRequest,
    getAssignableRoleFlagsRequest,
    getRolesRequest,
    updateRoleHierarchyRequest,
    updateRoleRequest,
} from "../api";
import Page from "../../../shared/ui/Page";
import { FloatingAlerts } from "../../../shared/ui/Toast";
import Card from "../../../shared/ui/Card";
import Button from "../../../shared/ui/Button";
import TableShell from "../../../shared/ui/TableShell";
import RoleModal from "../components/RoleModal";
import RoleHierarchyEditor from "../components/RoleHierarchyEditor";
import LoadingLogo from "../../../shared/ui/LoadingLogo";
import { useAuth } from "../../../app/auth";
import StatsGrid from "../../../shared/ui/StatsGrid";
import StatCard, { StatLabel, StatValue } from "../../../shared/ui/StatCard";
import Badge from "../../../shared/ui/Badge";
import BadgeList from "../../../shared/ui/BadgeList";
import Table, { TableActions } from "../../../shared/ui/Table";

function stringToHslColor(value) {
    let hash = 0;

    for (let i = 0; i < value.length; i += 1) {
        hash = value.charCodeAt(i) + ((hash << 5) - hash);
    }

    const hue = Math.abs(hash % 360);

    return {
        badgeBg: `hsla(${hue}, 70%, 55%, 0.14)`,
        badgeBorder: `hsla(${hue}, 70%, 60%, 0.28)`,
        badgeText: `hsl(${hue}, 90%, 78%)`,
    };
}

export default function RolesPage() {
    const { hasFlag, user } = useAuth();
    const canCreateRoles = hasFlag("roles_create");

    const [roles, setRoles] = useState([]);
    const [flags, setFlags] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [activeTab, setActiveTab] = useState("list");

    const [modalOpen, setModalOpen] = useState(false);
    const [modalMode, setModalMode] = useState("create");
    const [editingRole, setEditingRole] = useState(null);

    const [submitError, setSubmitError] = useState("");
    const [submitLoading, setSubmitLoading] = useState(false);

    async function loadData() {
        setLoading(true);
        setError("");

        try {
            const rolesPromise = getRolesRequest({ force: true });
            const flagsPromise = canCreateRoles
                ? getAssignableRoleFlagsRequest()
                : Promise.resolve([]);
            const [rolesData, flagsData] = await Promise.all([rolesPromise, flagsPromise]);

            setRoles(rolesData);
            setFlags(flagsData);
        } catch (err) {
            setError(err.message || "Не удалось загрузить роли");
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        loadData();
    }, [canCreateRoles]);

    const rolesCount = useMemo(() => roles.length, [roles]);

    function handleOpenCreate() {
        setModalMode("create");
        setEditingRole(null);
        setSubmitError("");
        setModalOpen(true);
    }

    function handleOpenEdit(role) {
        if (!role.can_manage) return;

        setModalMode("edit");
        setEditingRole({
            id: role.id,
            name: role.name || "",
            description: role.description || "",
            flag_ids: role.flags ? role.flags.map((flag) => flag.id) : [],
        });
        setSubmitError("");
        setModalOpen(true);
    }

    function handleCloseModal() {
        setModalOpen(false);
        setEditingRole(null);
        setSubmitError("");
        setSubmitLoading(false);
    }

    async function handleSubmit(form) {
        setSubmitError("");
        setSubmitLoading(true);

        try {
            if (modalMode === "edit" && editingRole?.id) {
                await updateRoleRequest(editingRole.id, form);
            } else {
                await createRoleRequest(form);
            }

            handleCloseModal();
            await loadData();
        } catch (err) {
            setSubmitError(err.message || "Не удалось сохранить роль");
        } finally {
            setSubmitLoading(false);
        }
    }

    async function handleDelete(role) {
        if (!role.can_manage) return;

        const confirmed = window.confirm("Удалить эту роль?");
        if (!confirmed) return;

        try {
            await deleteRoleRequest(role.id);
            await loadData();
        } catch (err) {
            setError(err.message || "Не удалось удалить роль");
        }
    }

    async function handleHierarchySave(items) {
        const updatedRoles = await updateRoleHierarchyRequest(items);
        setRoles(updatedRoles);
    }

    return (
        <Page
            title="Роли"
            subtitle="Управление ролями, флагами и вертикальной иерархией доступа"
            actions={
                canCreateRoles ? (
                    <Button onClick={handleOpenCreate}>
                        Создать роль
                    </Button>
                ) : null
            }
        >
            <Card title="Сводка">
                <StatsGrid className="stats-grid-single">
                    <StatCard>
                        <StatLabel>Ролей в доступном поддереве</StatLabel>
                        <StatValue>{rolesCount}</StatValue>
                    </StatCard>
                </StatsGrid>
            </Card>

            <div className="role-page-tabs" role="tablist" aria-label="Разделы ролей">
                <button
                    type="button"
                    className={activeTab === "list" ? "active" : ""}
                    onClick={() => setActiveTab("list")}
                >
                    Список ролей
                </button>
                <button
                    type="button"
                    className={activeTab === "hierarchy" ? "active" : ""}
                    onClick={() => setActiveTab("hierarchy")}
                >
                    Иерархия ролей
                </button>
            </div>

            <FloatingAlerts error={error} onDismissError={() => setError("")} />

            {activeTab === "list" ? (
                <TableShell>
                    {loading ? (
                        <LoadingLogo inline label="Загрузка ролей" />
                    ) : (
                        <Table>
                            <thead>
                                <tr>
                                    <th>ID</th>
                                    <th>Название</th>
                                    <th>Родитель</th>
                                    <th>Описание</th>
                                    <th>Флаги</th>
                                    <th>Создано</th>
                                    {canCreateRoles && <th>Действия</th>}
                                </tr>
                            </thead>
                            <tbody>
                                {roles.map((role) => (
                                    <tr key={role.id}>
                                        <td>{role.id}</td>
                                        <td>
                                            {role.name}
                                            {role.is_actor_role ? <Badge className="role-self-badge">Ваша роль</Badge> : null}
                                        </td>
                                        <td>{role.parent_name || "Корневая роль"}</td>
                                        <td>{role.description || "-"}</td>
                                        <td>
                                            {role.flags?.length ? (
                                                <BadgeList>
                                                    {role.flags.map((flag) => {
                                                        const owner = flag.module || flag.source || "core";
                                                        const colors = stringToHslColor(owner);

                                                        return (
                                                            <Badge
                                                                key={flag.id}
                                                                
                                                                style={{
                                                                    background: colors.badgeBg,
                                                                    color: colors.badgeText,
                                                                    border: `1px solid ${colors.badgeBorder}`,
                                                                }}
                                                            >
                                                                {flag.code}
                                                                {flag.module_title ? ` · ${flag.module_title}` : ""}
                                                            </Badge>
                                                        );
                                                    })}
                                                </BadgeList>
                                            ) : (
                                                "-"
                                            )}
                                        </td>
                                        <td>{role.created_at}</td>
                                        {canCreateRoles && (
                                            <td>
                                                {role.can_manage ? (
                                                    <TableActions>
                                                        <Button
                                                            variant="secondary"
                                                            onClick={() => handleOpenEdit(role)}
                                                        >
                                                            Редактировать
                                                        </Button>

                                                        <Button
                                                            variant="danger"
                                                            onClick={() => handleDelete(role)}
                                                        >
                                                            Удалить
                                                        </Button>
                                                    </TableActions>
                                                ) : (
                                                    <span className="text-muted">Собственная роль</span>
                                                )}
                                            </td>
                                        )}
                                    </tr>
                                ))}
                            </tbody>
                        </Table>
                    )}
                </TableShell>
            ) : (
                <Card>
                    {loading ? (
                        <LoadingLogo inline label="Загрузка иерархии" />
                    ) : (
                        <RoleHierarchyEditor
                            roles={roles}
                            actorRoleId={user?.role_id}
                            canEdit={canCreateRoles}
                            onSave={handleHierarchySave}
                        />
                    )}
                </Card>
            )}

            <RoleModal
                open={modalOpen}
                mode={modalMode}
                initialData={editingRole}
                flags={flags}
                loading={submitLoading}
                error={submitError}
                onClose={handleCloseModal}
                onSubmit={handleSubmit}
            />
        </Page>
    );
}
