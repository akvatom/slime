import { useModalOwner, activeModalOwner } from "./modalScope";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Search, X } from "lucide-react";
import { apiRequest } from "../api/client";

function withQuery(endpoint, params = {}) {
    const url = new URL(endpoint, window.location.origin);
    Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
    });
    return `${url.pathname}${url.search}`;
}

export default function CustomerSearchSelect({
    value,
    onChange,
    endpoint = "/customers/options/search",
    placeholder = "Найти клиента",
    disabled = false,
    selectedLabel = "",
    limit = 5,
    className = "",
    id,
    "aria-describedby": describedBy,
    "aria-invalid": invalid,
    "aria-labelledby": labelledBy,
}) {
    const modalOwner = useModalOwner();
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState(null);
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(false);
    const [resolved, setResolved] = useState(null);
    const [menuStyle, setMenuStyle] = useState({});
    const openRef = useRef(false);
    const rootRef = useRef(null);
    const inputRef = useRef(null);
    const menuRef = useRef(null);
    const requestSeqRef = useRef(0);

    const selectedId = value == null ? "" : String(value);
    const resolvedLabel = selectedLabel || (resolved?.id === selectedId ? resolved.label : "");

    // Resolve the controlled value independently of the active search.
    useEffect(() => {
        if (!selectedId || resolvedLabel) return undefined;
        let active = true;
        apiRequest(withQuery(endpoint, { q: selectedId, limit }), { method: "GET" })
            .then((items) => {
                if (!active || !Array.isArray(items)) return;
                const current = items.find((item) => String(item.value ?? item.id) === selectedId);
                if (current) setResolved({ id: selectedId, label: current.label || current.display_name || `Customer #${selectedId}` });
            })
            .catch(() => {});
        return () => { active = false; };
    }, [endpoint, limit, selectedId, resolvedLabel]);

    useEffect(() => {
        if (!open) return undefined;
        const seq = ++requestSeqRef.current;
        setLoading(true);
        const timer = window.setTimeout(async () => {
            try {
                const next = await apiRequest(withQuery(endpoint, { q: (query ?? "").trim(), limit }), { method: "GET" });
                if (seq === requestSeqRef.current) setRows(Array.isArray(next) ? next.slice(0, limit) : []);
            } catch {
                if (seq === requestSeqRef.current) setRows([]);
            } finally {
                if (seq === requestSeqRef.current) setLoading(false);
            }
        }, 140);
        return () => {
            window.clearTimeout(timer);
            if (seq === requestSeqRef.current) ++requestSeqRef.current;
        };
    }, [open, query, endpoint, limit]);

    function setMenuOpen(next) {
        openRef.current = next;
        setOpen(next);
    }

    function openMenu() {
        if (disabled || openRef.current) return;
        setQuery(null);
        setRows([]);
        setLoading(true);
        setMenuOpen(true);
        // Keep the selected name visible; allow replacing it by typing.
        inputRef.current?.select();
    }

    function closeMenu() {
        if (!openRef.current) return;
        ++requestSeqRef.current;
        setMenuOpen(false);
        setQuery(null);
        setRows([]);
        setLoading(false);
    }

    const updatePosition = useCallback(() => {
        const rect = rootRef.current?.getBoundingClientRect();
        if (!rect) return;
        const margin = 12;
        const top = Math.min(rect.bottom + 6, window.innerHeight - margin - 80);
        setMenuStyle({ position: "fixed", left: rect.left, top, width: rect.width, maxHeight: Math.max(80, Math.min(280, window.innerHeight - top - margin)) });
    }, []);

    useEffect(() => {
        if (!open) return undefined;
        updatePosition();
        const onDown = (event) => {
            if (rootRef.current?.contains(event.target) || menuRef.current?.contains(event.target)) return;
            closeMenu();
        };
        const onKey = (event) => {
            if (!activeModalOwner(modalOwner) || event.key !== "Escape" || !openRef.current) return;
            event.preventDefault();
            event.stopPropagation();
            closeMenu();
        };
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
    }, [open, updatePosition, modalOwner]);

    const visibleValue = open && query !== null ? query : (selectedId ? resolvedLabel || `Customer #${selectedId}` : "");
    const options = useMemo(() => rows.map((row) => ({ ...row, value: String(row.value ?? row.id), label: row.label || row.display_name || `Customer #${row.id}` })), [rows]);

    function choose(option) {
        setResolved({ id: option.value, label: option.label });
        closeMenu();
        if (option.value !== selectedId) onChange?.(option.value, option);
    }

    function clear(event) {
        event.preventDefault();
        event.stopPropagation();
        setResolved(null);
        closeMenu();
        onChange?.("", null);
    }

    return <div ref={rootRef} className={`search-select customer-search-select ${open ? "is-open" : ""} ${className}`.trim()}>
        <Search size={15} className="search-select-icon" />
        <input
            ref={inputRef}
                id={id}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                aria-labelledby={labelledBy}
            className="search-select-input"
            disabled={disabled}
            value={visibleValue}
            placeholder={placeholder}
            onFocus={openMenu}
            onClick={() => {
                openMenu();
                if (query === null && selectedId) inputRef.current?.select();
            }}
            onChange={(event) => {
                ++requestSeqRef.current;
                setRows([]);
                setLoading(true);
                setMenuOpen(true);
                setQuery(event.target.value);
            }}
            onKeyDown={(event) => {
                if (event.key === "Enter" && open) {
                    event.preventDefault();
                    if (query === null && selectedId) closeMenu();
                    else if (!loading && options[0]) choose(options[0]);
                }
                if (event.key === "Tab" && open && !loading && options[0] && (query !== null || !selectedId) && !event.shiftKey) { event.preventDefault(); choose(options[0]); }
            }}
        />
        {value && !disabled && <button type="button" className="search-select-clear" onMouseDown={(event) => event.preventDefault()} onClick={clear} aria-label="Очистить"><X size={14} /></button>}
        {open && createPortal(<div ref={menuRef} data-modal-owner={modalOwner || undefined} className="search-select-menu" style={menuStyle}>
            {loading && <div className="search-select-state">Поиск…</div>}
            {!loading && options.map((option) => <button key={option.value} type="button" className="search-select-option" onMouseDown={(event) => event.preventDefault()} onClick={() => choose(option)}>
                <strong data-i18n-ignore="true">{option.label}</strong>
                {option.match === "identity" && <small>совпадение: {option.identity_namespace || "identity"}</small>}
            </button>)}
            {!loading && !options.length && <div className="search-select-state">Клиенты не найдены</div>}
        </div>, document.body)}
    </div>;
}

CustomerSearchSelect.fieldControl = true;
