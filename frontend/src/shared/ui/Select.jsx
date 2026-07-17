import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";
import { triggerSlimeSplash } from "./slimeSplash";

function normalizeOption(option) {
    if (typeof option === "string" || typeof option === "number") {
        return {
            value: option,
            label: String(option),
        };
    }

    return option;
}

export default function Select({
    value,
    onChange,
    options = [],
    placeholder = "Выбрать",
    className = "",
    disabled = false,
    renderValue,
    renderOption,
    menuPlacement = "bottom",
    portal = false,
}) {
    const [open, setOpen] = useState(false);
    const [portalStyle, setPortalStyle] = useState({});
    const rootRef = useRef(null);
    const triggerRef = useRef(null);
    const menuRef = useRef(null);

    const normalizedOptions = useMemo(
        () => options.map(normalizeOption),
        [options],
    );

    const selectedOption = normalizedOptions.find(
        (option) => String(option.value) === String(value),
    );

    const updatePortalPosition = useCallback(() => {
        if (!portal) return;

        const anchor = triggerRef.current || rootRef.current;

        if (!anchor) return;

        const rect = anchor.getBoundingClientRect();
        const gap = 8;
        const viewportMargin = 12;
        const maxMenuHeight = 292;
        const minUsefulHeight = 72;
        const width = Math.round(rect.width);
        const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0;
        const desiredTop = Math.round(rect.bottom + gap);
        const availableBelow = Math.max(0, viewportHeight - desiredTop - viewportMargin);
        const needsClamp = availableBelow < minUsefulHeight;
        const top = needsClamp
            ? Math.max(viewportMargin, viewportHeight - viewportMargin - minUsefulHeight)
            : desiredTop;
        const maxHeight = Math.max(0, Math.min(maxMenuHeight, viewportHeight - top - viewportMargin));

        setPortalStyle({
            position: "fixed",
            left: `${Math.round(rect.left)}px`,
            top: `${top}px`,
            width: `${width}px`,
            minWidth: `${width}px`,
            maxWidth: `${width}px`,
            maxHeight: `${maxHeight}px`,
            boxSizing: "border-box",
            overflowY: "auto",
        });
    }, [portal]);

    useEffect(() => {
        if (!open) return undefined;

        updatePortalPosition();

        function handleDocumentClick(event) {
            const target = event.target;

            if (
                rootRef.current?.contains(target)
                || menuRef.current?.contains(target)
            ) {
                return;
            }

            setOpen(false);
        }

        function handleEscape(event) {
            if (event.key === "Escape") {
                setOpen(false);
            }
        }

        document.addEventListener("mousedown", handleDocumentClick);
        document.addEventListener("keydown", handleEscape);
        window.addEventListener("resize", updatePortalPosition);
        window.addEventListener("scroll", updatePortalPosition, true);

        return () => {
            document.removeEventListener("mousedown", handleDocumentClick);
            document.removeEventListener("keydown", handleEscape);
            window.removeEventListener("resize", updatePortalPosition);
            window.removeEventListener("scroll", updatePortalPosition, true);
        };
    }, [open, updatePortalPosition]);

    function selectOption(option) {
        onChange?.(option.value, option);
        setOpen(false);
    }

    function handleTriggerPointerDown(event) {
        triggerSlimeSplash(event);
    }

    const effectiveMenuPlacement = portal ? "bottom" : menuPlacement;

    const menu = open ? (
        <div
            ref={menuRef}
            className={[
                "custom-select-menu",
                effectiveMenuPlacement === "top" ? "custom-select-menu-up" : "custom-select-menu-down",
                portal ? "custom-select-menu-portal custom-select-menu-portal-down" : "",
            ].filter(Boolean).join(" ")}
            role="listbox"
            style={portal ? portalStyle : undefined}
        >
            {normalizedOptions.map((option) => {
                const active = String(option.value) === String(value);

                return (
                    <button
                        key={option.value}
                        type="button"
                        className={active ? "custom-select-option slime-interactive active" : "custom-select-option slime-interactive"}
                        onPointerDown={triggerSlimeSplash}
                        onClick={() => selectOption(option)}
                        role="option"
                        aria-selected={active}
                    >
                        {renderOption ? renderOption(option, active) : option.label}
                    </button>
                );
            })}

            {!normalizedOptions.length && (
                <div className="custom-select-empty">
                    Нет вариантов
                </div>
            )}
        </div>
    ) : null;

    return (
        <div
            ref={rootRef}
            className={`custom-select ${open ? "custom-select-open" : ""} ${className}`.trim()}
        >
            <button
                ref={triggerRef}
                type="button"
                className="custom-select-trigger slime-interactive"
                disabled={disabled}
                onPointerDown={handleTriggerPointerDown}
                onClick={() => setOpen((prev) => !prev)}
            >
                <span className={selectedOption ? "custom-select-value" : "custom-select-placeholder"}>
                    {selectedOption
                        ? (renderValue ? renderValue(selectedOption) : selectedOption.label)
                        : placeholder}
                </span>
                <ChevronDown size={16} className="custom-select-chevron" />
            </button>

            {portal ? (menu && createPortal(menu, document.body)) : menu}
        </div>
    );
}
