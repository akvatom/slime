import React, { useEffect, useMemo, useState } from "react";
import { apiRequest } from "../api/client";
import Checkbox from "./Checkbox";
import Field from "./Field";
import Select from "./Select";
import TextInput from "./TextInput";

function query(params = {}) {
    const search = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
    });
    const raw = search.toString();
    return raw ? `?${raw}` : "";
}

export default function DynamicEntityFieldsForm({ subjectKey, taxonomyNodeId = "", values = {}, onChange, disabled = false, onSchemaChange, className = "", allDefinitions = false }) {
    const [schema, setSchema] = useState([]);
    const [loading, setLoading] = useState(false);
    const [unavailable, setUnavailable] = useState(false);

    useEffect(() => {
        let alive = true;
        if (!subjectKey) { setSchema([]); return () => { alive = false; }; }
        setLoading(true); setUnavailable(false);
        const endpoint = allDefinitions
            ? `/entity-fields/definitions${query({ subject_key: subjectKey })}`
            : `/entity-fields/schema${query({ subject_key: subjectKey, taxonomy_node_id: taxonomyNodeId || "" })}`;
        apiRequest(endpoint, { method: "GET" })
            .then((rows) => {
                if (!alive) return;
                const next = Array.isArray(rows) ? rows : [];
                setSchema(next);
                onSchemaChange?.(next);
            })
            .catch((error) => {
                if (!alive) return;
                if ([403, 404].includes(Number(error?.status))) setUnavailable(true);
                setSchema([]);
                onSchemaChange?.([]);
            })
            .finally(() => alive && setLoading(false));
        return () => { alive = false; };
    }, [subjectKey, taxonomyNodeId, allDefinitions]); // eslint-disable-line react-hooks/exhaustive-deps

    const sections = useMemo(() => {
        const result = [];
        const map = new Map();
        schema.forEach((item) => {
            const path = (item.taxonomy_path_names || []).join(" / ");
            const key = path || "__global__";
            if (!map.has(key)) {
                const section = { key, title: path || "Общие поля", rows: [] };
                map.set(key, section); result.push(section);
            }
            map.get(key).rows.push(item);
        });
        return result;
    }, [schema]);

    function setValue(code, value) { onChange?.({ ...(values || {}), [code]: value }); }

    function renderControl(item) {
        const value = values?.[item.code] ?? (item.field_type === "boolean" ? false : item.field_type === "multiselect" ? [] : "");
        if (item.field_type === "boolean") return <Checkbox checked={Boolean(value)} disabled={disabled} onChange={(next) => setValue(item.code, next)} label={Boolean(value) ? "Да" : "Нет"} />;
        if (item.field_type === "select") return <Select portal disabled={disabled} value={value ?? ""} onChange={(next) => setValue(item.code, next)} options={(item.options || []).map((option) => ({ value: String(option), label: String(option) }))} />;
        if (item.field_type === "multiselect") return <TextInput disabled={disabled} value={Array.isArray(value) ? value.join(", ") : value || ""} onChange={(event) => setValue(item.code, event.target.value.split(",").map((part) => part.trim()).filter(Boolean))} placeholder="Через запятую" />;
        const type = ["number", "decimal"].includes(item.field_type) ? "number" : item.field_type === "date" ? "date" : item.field_type === "datetime" ? "datetime-local" : ["email", "url"].includes(item.field_type) ? item.field_type : "text";
        return <TextInput multiline={item.field_type === "textarea"} type={type} disabled={disabled} value={value ?? ""} onChange={(event) => setValue(item.code, event.target.value)} />;
    }

    if (unavailable) return null;
    if (loading) return <small className="muted">Загрузка дополнительных полей…</small>;
    if (!schema.length) return <small className="muted">Дополнительных полей для выбранной сущности/темы нет.</small>;

    return <div className={`dynamic-entity-fields ${className}`.trim()}>
        {sections.map((section) => <div key={section.key} className="dynamic-entity-fields-section">
            <strong>{section.title}</strong>
            <div className="dynamic-entity-fields-grid">
                {section.rows.map((item) => <Field key={item.id} label={`${item.name}${item.is_required ? " *" : ""}`} hint={item.description || item.code}>{renderControl(item)}</Field>)}
            </div>
        </div>)}
    </div>;
}
