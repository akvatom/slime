import React, { useEffect, useState } from "react";
import { Database, Plus, RefreshCw, Trash2 } from "lucide-react";
import Page from "../../../shared/ui/Page";
import Card from "../../../shared/ui/Card";
import Button from "../../../shared/ui/Button";
import Modal from "../../../shared/ui/Modal";
import Switch from "../../../shared/ui/Switch";
import TextInput from "../../../shared/ui/TextInput";
import { useToast } from "../../../shared/ui/Toast";
import {
    createStorageProfileRequest,
    deleteStorageProfileRequest,
    getStorageProfilesRequest,
    testStorageProfileRequest,
    updateStorageProfileRequest,
} from "../api";
import "../styles/storage.css";
import EmptyState from "../../../shared/ui/EmptyState";

const EMPTY = {
    name: "",
    endpoint_url: "",
    public_endpoint_url: "",
    region: "us-east-1",
    bucket: "",
    access_key: "",
    secret_key: "",
    use_ssl: true,
    path_style: true,
    is_default: false,
    is_active: true,
    max_upload_mb: 100,
    presign_ttl_seconds: 900,
};

export default function StoragePage() {
    const { showToast } = useToast();
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [editing, setEditing] = useState(null);
    const [form, setForm] = useState(EMPTY);
    const [saving, setSaving] = useState(false);
    const [testingId, setTestingId] = useState(null);

    async function load() {
        setLoading(true);
        try { setRows(await getStorageProfilesRequest()); }
        catch (error) { showToast(error?.message || "Не удалось загрузить хранилища", "error"); }
        finally { setLoading(false); }
    }

    useEffect(() => { load(); }, []);

    function openCreate() {
        setEditing({ id: null });
        setForm({ ...EMPTY, is_default: rows.length === 0 });
    }

    function openEdit(row) {
        setEditing(row);
        setForm({
            name: row.name || "",
            endpoint_url: row.endpoint_url || "",
            public_endpoint_url: row.public_endpoint_url || "",
            region: row.region || "us-east-1",
            bucket: row.bucket || "",
            access_key: row.access_key || "",
            secret_key: "",
            use_ssl: Boolean(row.use_ssl),
            path_style: Boolean(row.path_style),
            is_default: Boolean(row.is_default),
            is_active: Boolean(row.is_active),
            max_upload_mb: Number(row.max_upload_mb || 100),
            presign_ttl_seconds: Number(row.presign_ttl_seconds || 900),
        });
    }

    function setField(key, value) { setForm((prev) => ({ ...prev, [key]: value })); }

    async function save() {
        if (!form.name.trim() || !form.endpoint_url.trim() || !form.bucket.trim() || !form.access_key.trim()) {
            showToast("Заполни название, endpoint, bucket и access key.", "error");
            return;
        }
        if (!editing?.id && !form.secret_key) {
            showToast("Secret key обязателен для нового профиля.", "error");
            return;
        }
        setSaving(true);
        try {
            const payload = {
                ...form,
                name: form.name.trim(),
                endpoint_url: form.endpoint_url.trim(),
                public_endpoint_url: form.public_endpoint_url.trim() || null,
                region: form.region.trim() || "us-east-1",
                bucket: form.bucket.trim(),
                access_key: form.access_key.trim(),
                max_upload_mb: Math.max(1, Number(form.max_upload_mb || 100)),
                presign_ttl_seconds: Math.max(60, Number(form.presign_ttl_seconds || 900)),
            };
            if (editing.id) {
                if (!payload.secret_key) delete payload.secret_key;
                await updateStorageProfileRequest(editing.id, payload);
            } else {
                await createStorageProfileRequest(payload);
            }
            setEditing(null);
            await load();
            showToast("Профиль хранилища сохранён.", "success");
        } catch (error) { showToast(error?.message || "Не удалось сохранить профиль", "error"); }
        finally { setSaving(false); }
    }

    async function test(row) {
        setTestingId(row.id);
        try {
            const result = await testStorageProfileRequest(row.id);
            showToast("Подключение и PUT/GET/DELETE работают.", "success");
        } catch (error) { showToast(error?.message || "Проверка S3 не прошла", "error"); }
        finally { setTestingId(null); }
    }

    async function remove(row) {
        if (!window.confirm(`Удалить профиль «${row.name}»? Профиль с файлами удалить нельзя.`)) return;
        try { await deleteStorageProfileRequest(row.id); await load(); }
        catch (error) { showToast(error?.message || "Не удалось удалить профиль", "error"); }
    }

    return (
        <Page title="Хранилище" subtitle="S3-compatible профили для файлов Slime. Helpdesk и другие модули используют общий Core Storage.">
            <div className="storage-toolbar"><Button onClick={openCreate}><Plus size={16} /> Добавить профиль</Button><Button variant="secondary" onClick={load}><RefreshCw size={16} /> Обновить</Button></div>
            {loading ? <Card>Загрузка…</Card> : <div className="storage-profile-grid">
                {rows.map((row) => <Card key={row.id} className="storage-profile-card">
                    <div className="storage-card-title"><div className="storage-card-icon"><Database size={20} /></div><div><strong>{row.name}</strong><span>S3-compatible</span></div></div>
                    <dl className="storage-meta"><dt>Endpoint</dt><dd>{row.endpoint_url}</dd><dt>Bucket</dt><dd>{row.bucket}</dd><dt>Region</dt><dd>{row.region}</dd><dt>Лимит</dt><dd>{row.max_upload_mb} MB</dd></dl>
                    <div className="storage-badges">{row.is_default ? <span>По умолчанию</span> : null}{row.is_active ? <span>Активно</span> : <span className="muted">Выключено</span>}</div>
                    <div className="storage-actions"><Button variant="secondary" onClick={() => test(row)} disabled={testingId === row.id}>{testingId === row.id ? "Проверка…" : "Проверить"}</Button><Button variant="secondary" onClick={() => openEdit(row)}>Изменить</Button><Button variant="danger" onClick={() => remove(row)}><Trash2 size={15} /></Button></div>
                </Card>)}
                {!rows.length ? <Card><EmptyState>Нет storage-профилей. Добавь S3-compatible хранилище.</EmptyState></Card> : null}
            </div>}

            <Modal open={Boolean(editing)} title={editing?.id ? "Редактирование хранилища" : "Новое хранилище"} onClose={() => setEditing(null)} footer={<><Button variant="secondary" onClick={() => setEditing(null)}>Отмена</Button><Button onClick={save} disabled={saving}>{saving ? "Сохранение…" : "Сохранить"}</Button></>}>
                <div className="storage-form-grid">
                    <label><span>Название</span><TextInput value={form.name} onChange={(e) => setField("name", e.target.value)} /></label>
                    <label className="wide"><span>Endpoint</span><TextInput placeholder="https://s3.example.com" value={form.endpoint_url} onChange={(e) => setField("endpoint_url", e.target.value)} /></label>
                    <label className="wide"><span>Public endpoint, необязательно</span><TextInput placeholder="https://files.example.com" value={form.public_endpoint_url} onChange={(e) => setField("public_endpoint_url", e.target.value)} /><small>Используется только для presigned URL. Helpdesk отдаёт файлы через авторизованный backend proxy.</small></label>
                    <label><span>Bucket</span><TextInput value={form.bucket} onChange={(e) => setField("bucket", e.target.value)} /></label>
                    <label><span>Region</span><TextInput value={form.region} onChange={(e) => setField("region", e.target.value)} /></label>
                    <label><span>Access key</span><TextInput value={form.access_key} onChange={(e) => setField("access_key", e.target.value)} /></label>
                    <label><span>Secret key</span><TextInput type="password" placeholder={editing?.id ? "Оставь пустым, чтобы не менять" : "Secret key"} value={form.secret_key} onChange={(e) => setField("secret_key", e.target.value)} /></label>
                    <label><span>Макс. размер, MB</span><TextInput type="number" min="1" max="512" value={form.max_upload_mb} onChange={(e) => setField("max_upload_mb", e.target.value)} /></label>
                    <label><span>Presigned TTL, сек</span><TextInput type="number" min="60" max="86400" value={form.presign_ttl_seconds} onChange={(e) => setField("presign_ttl_seconds", e.target.value)} /></label>
                    <div className="storage-switches wide"><Switch checked={form.use_ssl} onChange={(value) => setField("use_ssl", value)} label="SSL" /><Switch checked={form.path_style} onChange={(value) => setField("path_style", value)} label="Path-style" /><Switch checked={form.is_active} onChange={(value) => setField("is_active", value)} label="Активно" /><Switch checked={form.is_default} onChange={(value) => setField("is_default", value)} label="По умолчанию" /></div>
                </div>
            </Modal>
        </Page>
    );
}
