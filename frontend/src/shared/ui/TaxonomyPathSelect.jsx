import { useModalOwner, activeModalOwner } from "./modalScope";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, Tags, X } from "lucide-react";
import { apiRequest } from "../api/client";

const CACHE_PREFIX = "slime_taxonomy_options_v2:";

function withQuery(endpoint, params = {}) {
    const url = new URL(endpoint, window.location.origin);
    Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
    });
    return `${url.pathname}${url.search}`;
}

function readCache(subjectKey) {
    try { return JSON.parse(localStorage.getItem(`${CACHE_PREFIX}${subjectKey}`) || "null"); } catch { return null; }
}

function writeCache(subjectKey, payload) {
    try { localStorage.setItem(`${CACHE_PREFIX}${subjectKey}`, JSON.stringify(payload)); } catch { /* localStorage can be unavailable */ }
}

export async function loadTaxonomyOptionsCached(subjectKey, { force = false } = {}) {
    const cached = readCache(subjectKey);
    try {
        const revision = await apiRequest(withQuery("/taxonomy/options/revision", { subject_key: subjectKey }), { method: "GET" });
        if (!force && cached?.revision && cached.revision === revision?.revision && Array.isArray(cached.nodes)) return cached.nodes;
        const payload = await apiRequest(withQuery("/taxonomy/options/nodes", { subject_key: subjectKey }), { method: "GET" });
        const nodes = Array.isArray(payload?.nodes) ? payload.nodes : [];
        writeCache(subjectKey, { revision: payload?.revision || revision?.revision || "", updated_at: payload?.updated_at || revision?.updated_at || null, count: Number(payload?.count ?? revision?.count ?? nodes.length), nodes });
        return nodes;
    } catch {
        return Array.isArray(cached?.nodes) ? cached.nodes : [];
    }
}

export default function TaxonomyPathSelect({
    subjectKey,
    value,
    onChange,
    placeholder = "Без классификации",
    disabled = false,
    limit = 5,
    className = "",
    id,
    "aria-describedby": describedBy,
    "aria-invalid": invalid,
    "aria-labelledby": labelledBy,
}) {
    const modalOwner = useModalOwner();
    const [nodes, setNodes] = useState([]);
    const [open, setOpen] = useState(false);
    const [fragment, setFragment] = useState("");
    const [cursorId, setCursorId] = useState(value ? Number(value) : null);
    const [loading, setLoading] = useState(false);
    const [menuStyle, setMenuStyle] = useState({});
    const openRef = useRef(false);
    const rootRef = useRef(null);
    const menuRef = useRef(null);
    const inputRef = useRef(null);

    const byId = useMemo(() => new Map(nodes.map((node) => [Number(node.id), node])), [nodes]);
    const selected = value ? byId.get(Number(value)) : null;
    const cursor = cursorId ? byId.get(Number(cursorId)) : null;

    const load = useCallback(async () => {
        if (!subjectKey) { setNodes([]); return; }
        setLoading(true);
        try { setNodes(await loadTaxonomyOptionsCached(subjectKey)); } finally { setLoading(false); }
    }, [subjectKey]);

    useEffect(() => { load(); }, [load]);
    useEffect(() => { if (open) load(); }, [open, load]);
    useEffect(() => { if (!open) setCursorId(value ? Number(value) : null); }, [value, open]);

    const children = useMemo(() => {
        const parentId = cursorId || null;
        const query = fragment.trim().toLocaleLowerCase("ru-RU");
        return nodes
            .filter((node) => (node.parent_id == null ? parentId == null : Number(node.parent_id) === Number(parentId)))
            .filter((node) => !query || String(node.name || "").toLocaleLowerCase("ru-RU").startsWith(query))
            .slice(0, limit);
    }, [nodes, cursorId, fragment, limit]);

    const updatePosition = useCallback(() => {
        const rect = rootRef.current?.getBoundingClientRect();
        if (!rect) return;
        const margin = 12;
        const top = Math.min(rect.bottom + 6, window.innerHeight - margin - 80);
        setMenuStyle({ position: "fixed", left: rect.left, top, width: rect.width, maxHeight: Math.max(80, Math.min(300, window.innerHeight - top - margin)) });
    }, []);

    function setMenuOpen(next) {
        openRef.current = next;
        setOpen(next);
    }

    function openMenu() {
        if (disabled || openRef.current) return;
        setCursorId(value ? Number(value) : null);
        setFragment("");
        setMenuOpen(true);
    }

    function commitAndClose() {
        if (!openRef.current) return;
        setMenuOpen(false);
        setFragment("");
        // Reopening and closing an unchanged path must not reset Entity Fields.
        if (cursorId && String(cursorId) !== String(value || "")) {
            const node = byId.get(Number(cursorId));
            if (node) onChange?.(String(cursorId), node);
        }
    }

    function cancelAndClose() {
        setMenuOpen(false);
        setFragment("");
        setCursorId(value ? Number(value) : null);
    }

    useEffect(() => {
        if (!open) return undefined;
        updatePosition();
        const onDown = (event) => {
            if (rootRef.current?.contains(event.target) || menuRef.current?.contains(event.target)) return;
            commitAndClose();
        };
        const onKey = (event) => {
            if (!activeModalOwner(modalOwner) || event.key !== "Escape" || !openRef.current) return;
            event.preventDefault();
            event.stopPropagation();
            cancelAndClose();
        };
        // Modal stops bubbling mousedown. Capture pointer/focus before that.
        document.addEventListener("pointerdown", onDown, true);
        document.addEventListener("focusin", onDown, true);
        document.addEventListener("keydown", onKey, true);
        window.addEventListener("resize", updatePosition);
        window.addEventListener("scroll", updatePosition, true);
        return () => {
            document.removeEventListener("pointerdown", onDown, true);
            document.removeEventListener("focusin", onDown, true);
            document.removeEventListener("keydown", onKey, true);
            window.removeEventListener("resize", updatePosition);
            window.removeEventListener("scroll", updatePosition, true);
        };
    }, [open, updatePosition, cursorId, byId, value, onChange, modalOwner]); // eslint-disable-line react-hooks/exhaustive-deps

    function pathText(node, trailing = false) {
        if (!node) return "";
        const names = Array.isArray(node.path_names) ? node.path_names : [node.name];
        return `${names.join("/")}${trailing ? "/" : ""}`;
    }

    function choose(node) {
        const id = Number(node.id);
        setCursorId(id);
        setFragment("");
        inputRef.current?.focus();
    }

    function clear(event) {
        event.preventDefault();
        event.stopPropagation();
        setCursorId(null);
        setFragment("");
        setMenuOpen(false);
        onChange?.("", null);
    }

    const display = open
        ? `${pathText(cursor, Boolean(cursor))}${fragment}`
        : pathText(selected, false);

    return <div ref={rootRef} className={`taxonomy-path-select search-select ${open ? "is-open" : ""} ${className}`.trim()}>
        <Tags size={15} className="search-select-icon" />
        <input
            ref={inputRef}
                id={id}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                aria-labelledby={labelledBy}
            className="search-select-input"
            disabled={disabled}
            value={display}
            placeholder={loading ? "Загрузка классификации…" : placeholder}
            onFocus={openMenu}
            onClick={openMenu}
            onChange={(event) => {
                const raw = event.target.value;
                const prefix = pathText(cursor, Boolean(cursor));
                const closedPrefix = pathText(cursor, false);
                const editPrefix = raw.startsWith(prefix) ? prefix : !openRef.current && closedPrefix && raw.startsWith(closedPrefix) ? closedPrefix : prefix;
                setFragment(raw.startsWith(editPrefix) ? raw.slice(editPrefix.length) : raw.split("/").pop() || "");
                setMenuOpen(true);
            }}
            onKeyDown={(event) => {
                if (event.key === "Tab" && open && children[0] && !event.shiftKey) { event.preventDefault(); choose(children[0]); }
                else if (event.key === "Enter" && open) {
                    event.preventDefault();
                    if (fragment && children[0]) {
                        const node = children[0];
                        setCursorId(Number(node.id));
                        setFragment("");
                        setMenuOpen(false);
                        if (String(node.id) !== String(value || "")) onChange?.(String(node.id), node);
                    } else commitAndClose();
                }
                else if (event.key === "Backspace" && !fragment && cursor?.parent_id) {
                    event.preventDefault(); setCursorId(Number(cursor.parent_id));
                }
            }}
        />
        {value && !disabled && <button type="button" className="search-select-clear" onMouseDown={(event) => event.preventDefault()} onClick={clear} aria-label="Очистить"><X size={14} /></button>}
        {open && createPortal(<div ref={menuRef} data-modal-owner={modalOwner || undefined} className="search-select-menu taxonomy-path-menu" style={menuStyle}>
            <div className="taxonomy-path-menu-head">
                <span key={cursor ? "literal" : "root"} data-i18n-ignore={cursor ? "true" : undefined}>{cursor ? pathText(cursor, false) : "Корень классификации"}</span>
                {cursor?.taxonomy_name && <small data-i18n-ignore="true">{cursor.taxonomy_name}</small>}
            </div>
            {children.map((node) => <button key={node.id} type="button" className="search-select-option taxonomy-path-option" onMouseDown={(event) => event.preventDefault()} onClick={() => choose(node)}>
                <span><strong data-i18n-ignore="true">{node.name}</strong>{node.taxonomy_name && !cursor && <small data-i18n-ignore="true">{node.taxonomy_name}</small>}</span>
                {node.has_children && <ChevronRight size={15} />}
            </button>)}
            {!children.length && <div className="search-select-state">{cursor ? "Следующих уровней нет" : "Темы не найдены"}</div>}
            <div className="taxonomy-path-hint">Tab — первое значение · Enter/клик вне поля — зафиксировать уровень</div>
        </div>, document.body)}
    </div>;
}

TaxonomyPathSelect.fieldControl = true;
