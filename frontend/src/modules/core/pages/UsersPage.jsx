import React, { useEffect, useMemo, useState } from "react";
import {
    createUserRequest,
    deleteUserRequest,
    getRolesRequest,
    getUsersRequest,
    updateUserRequest,
} from "../api";
import { useAuth } from "../../../app/auth";
import Page from "../../../shared/ui/Page";
import { FloatingAlerts } from "../../../shared/ui/Toast";
import Card from "../../../shared/ui/Card";
import Button from "../../../shared/ui/Button";
import TableShell from "../../../shared/ui/TableShell";
import UserModal from "../components/UserModal";
import LoadingLogo from "../../../shared/ui/LoadingLogo";
import StatsGrid from "../../../shared/ui/StatsGrid";
import StatCard, { StatLabel, StatValue } from "../../../shared/ui/StatCard";
import Table, { TableActions } from "../../../shared/ui/Table";

export default function UsersPage() {
    const { hasFlag, user: currentUser } = useAuth();
    const [users, setUsers] = useState([]);
    const [roles, setRoles] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [modalOpen, setModalOpen] = useState(false);
    const [modalMode, setModalMode] = useState("create");
    const [editingUser, setEditingUser] = useState(null);

    const [submitError, setSubmitError] = useState("");
    const [submitLoading, setSubmitLoading] = useState(false);

    async function loadData() {
        setLoading(true);
        setError("");

        try {
            const [usersData, rolesData] = await Promise.all([
                getUsersRequest(),
                getRolesRequest({ force: true }),
            ]);

            setUsers(usersData);
            setRoles(rolesData);
        } catch (err) {
            setError(err.message || "Не удалось загрузить пользователей");
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        loadData();
    }, []);

    const usersCount = useMemo(() => users.length, [users]);
    const assignableRoles = useMemo(
        () => roles.filter((role) => role.can_manage),
        [roles],
    );

    function canManageUser(target) {
        return (
            hasFlag("users_edit")
            && target.id !== currentUser?.id
            && target.role_id !== currentUser?.role_id
        );
    }

    function handleOpenCreate() {
        setModalMode("create");
        setEditingUser(null);
        setSubmitError("");
        setModalOpen(true);
    }

    function handleOpenEdit(target) {
        if (!canManageUser(target)) return;

        setModalMode("edit");
        setEditingUser({
            id: target.id,
            full_name: target.full_name || "",
            username: target.username || "",
            role_id: target.role_id,
            is_active: !!target.is_active,
        });
        setSubmitError("");
        setModalOpen(true);
    }

    function handleCloseModal() {
        setModalOpen(false);
        setEditingUser(null);
        setSubmitError("");
        setSubmitLoading(false);
    }

    async function handleSubmit(form) {
        setSubmitError("");
        setSubmitLoading(true);

        try {
            const payload = {
                full_name: form.full_name,
                username: form.username,
                role_id: form.role_id,
                is_active: form.is_active,
            };

            if (form.password) {
                payload.password = form.password;
            }

            if (modalMode === "edit" && editingUser?.id) {
                await updateUserRequest(editingUser.id, payload);
            } else {
                await createUserRequest(payload);
            }

            handleCloseModal();
            await loadData();
        } catch (err) {
            setSubmitError(err.message || "Не удалось сохранить пользователя");
        } finally {
            setSubmitLoading(false);
        }
    }

    async function handleDelete(target) {
        if (!canManageUser(target)) return;

        const confirmed = window.confirm("Удалить этого пользователя?");
        if (!confirmed) return;

        try {
            await deleteUserRequest(target.id);
            await loadData();
        } catch (err) {
            setError(err.message || "Не удалось удалить пользователя");
        }
    }

    const canCreateUser = hasFlag("users_create") && assignableRoles.length > 0;

    return (
        <Page
            title="Пользователи"
            subtitle="Управление пользователями с учётом иерархии ролей"
            actions={
                canCreateUser ? (
                    <Button onClick={handleOpenCreate}>
                        Создать пользователя
                    </Button>
                ) : null
            }
        >
            <Card title="Сводка">
                <StatsGrid className="stats-grid-single">
                    <StatCard>
                        <StatLabel>Количество пользователей</StatLabel>
                        <StatValue>{usersCount}</StatValue>
                    </StatCard>
                </StatsGrid>
            </Card>

            <FloatingAlerts error={error} onDismissError={() => setError("")} />

            <TableShell>
                {loading ? (
                    <LoadingLogo inline label="Загрузка пользователей" />
                ) : (
                    <Table>
                        <thead>
                            <tr>
                                <th>ID</th>
                                <th>Полное имя</th>
                                <th>Логин</th>
                                <th>Активен</th>
                                <th>Роль</th>
                                {hasFlag("users_edit") && <th>Действия</th>}
                            </tr>
                        </thead>
                        <tbody>
                            {users.map((target) => {
                                const manageable = canManageUser(target);

                                return (
                                    <tr key={target.id}>
                                        <td>{target.id}</td>
                                        <td>{target.full_name}</td>
                                        <td>{target.username}</td>
                                        <td>{target.is_active ? "Да" : "Нет"}</td>
                                        <td>{target.role?.name || "-"}</td>

                                        {hasFlag("users_edit") && (
                                            <td>
                                                {manageable ? (
                                                    <TableActions>
                                                        <Button
                                                            variant="secondary"
                                                            onClick={() => handleOpenEdit(target)}
                                                        >
                                                            Редактировать
                                                        </Button>

                                                        <Button
                                                            variant="danger"
                                                            onClick={() => handleDelete(target)}
                                                        >
                                                            Удалить
                                                        </Button>
                                                    </TableActions>
                                                ) : (
                                                    <span className="text-muted">Недоступно по иерархии</span>
                                                )}
                                            </td>
                                        )}
                                    </tr>
                                );
                            })}
                        </tbody>
                    </Table>
                )}
            </TableShell>

            <UserModal
                open={modalOpen}
                mode={modalMode}
                initialData={editingUser}
                roles={assignableRoles}
                loading={submitLoading}
                error={submitError}
                onClose={handleCloseModal}
                onSubmit={handleSubmit}
            />
        </Page>
    );
}
