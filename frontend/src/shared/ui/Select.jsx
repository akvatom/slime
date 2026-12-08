import { enabledOptionIndexes, initialOptionIndex, moveOptionIndex, portalPlacement } from "./selectInteraction";
import { useModalOwner, activeModalOwner } from "./modalScope";
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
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
    id,
    "aria-describedby": describedBy,
    "aria-invalid": invalid,
    "aria-label": ariaLabel,
    "aria-labelledby": labelledBy,
}) {
    const modalOwner = useModalOwner();
    const menuId = `${useId()}-options`;
    const [open, setOpen] = useState(false);
    const [activeIndex, setActiveIndex] = useState(-1);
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

    const enabledIndexes = enabledOptionIndexes(normalizedOptions);
    const selectedIndex = normalizedOptions.indexOf(selectedOption);
    const currentIndex = enabledIndexes.includes(activeIndex) ? activeIndex : (enabledIndexes.includes(selectedIndex) ? selectedIndex : (enabledIndexes[0] ?? -1));

    function openMenu(last = false) {
        if (disabled) return;
        setActiveIndex(initialOptionIndex(enabledIndexes, selectedIndex, last));
        updatePortalPosition();
        setOpen(true);
    }

    useEffect(() => { if (disabled) setOpen(false); }, [disabled]);
    useEffect(() => {
        if (!open || currentIndex < 0 || !menuRef.current) return;
        const menu = menuRef.current;
        const item = document.getElementById(`${menuId}-${currentIndex}`);
        if (!item) return;
        const bounds = menu.getBoundingClientRect(), row = item.getBoundingClientRect();
        if (row.top < bounds.top) menu.scrollTop += row.top - bounds.top;
        else if (row.bottom > bounds.bottom) menu.scrollTop += row.bottom - bounds.bottom;
    }, [open, currentIndex, menuId]);

    const updatePortalPosition = useCallback(() => {
        if (!portal) return;

        const anchor = triggerRef.current || rootRef.current;

        if (!anchor) return;

        const rect = anchor.getBoundingClientRect();
        const { width, left, top, bottom, maxHeight } = portalPlacement(rect, document.documentElement.clientWidth, window.innerHeight, menuPlacement);
        if (maxHeight < 1 || rect.bottom <= 0 || rect.top >= window.innerHeight || rect.right <= 0 || rect.left >= document.documentElement.clientWidth) { setOpen(false); return; }

        setPortalStyle({
            position: "fixed",
            left: `${Math.round(left)}px`,
            top: top == null ? "auto" : `${Math.round(top)}px`,
            bottom: bottom == null ? "auto" : `${Math.round(bottom)}px`,
            width: `${width}px`,
            minWidth: `${width}px`,
            maxWidth: `${width}px`,
            maxHeight: `${maxHeight}px`,
            boxSizing: "border-box",
            overflowY: "auto",
        });
    }, [portal, menuPlacement]);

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
            if (event.key === "Escape" && activeModalOwner(modalOwner) && (rootRef.current?.contains(event.target) || menuRef.current?.contains(event.target))) {
                event.preventDefault();
                event.stopPropagation();
                setOpen(false);
                triggerRef.current?.focus();
            }
        }

        document.addEventListener("pointerdown", handleDocumentClick, true);
        document.addEventListener("focusin", handleDocumentClick);
        document.addEventListener("keydown", handleEscape);
        window.addEventListener("resize", updatePortalPosition);
        window.addEventListener("scroll", updatePortalPosition, true);

        return () => {
            document.removeEventListener("pointerdown", handleDocumentClick, true);
            document.removeEventListener("focusin", handleDocumentClick);
            document.removeEventListener("keydown", handleEscape);
            window.removeEventListener("resize", updatePortalPosition);
            window.removeEventListener("scroll", updatePortalPosition, true);
        };
    }, [open, updatePortalPosition, modalOwner]);

    function selectOption(option) {
        if (disabled || option.disabled) return;
        setOpen(false);
        triggerRef.current?.focus();
        onChange?.(option.value, option);
    }

    function handleKeyDown(event) {
        const key = event.key;
        if (key === "Tab") { setOpen(false); return; }
        if (key === "Escape" && open) {
            event.preventDefault(); event.stopPropagation(); setOpen(false); return;
        }
        if (!["ArrowDown", "ArrowUp", "Home", "End", "Enter", " "].includes(key)) return;
        event.preventDefault();
        if (!open) { openMenu(key === "ArrowUp" || key === "End"); return; }
        if (key === "Enter" || key === " ") {
            if (currentIndex >= 0) selectOption(normalizedOptions[currentIndex]);
            return;
        }
        if (!enabledIndexes.length) return;
        setActiveIndex(moveOptionIndex(enabledIndexes, currentIndex, key));
    }

    function handleTriggerPointerDown(event) {
        triggerSlimeSplash(event);
    }

    const effectiveMenuPlacement = portal ? "bottom" : menuPlacement;

    const menu = open && !disabled ? (
        <div
            ref={menuRef}
            className={[
                "custom-select-menu",
                effectiveMenuPlacement === "top" ? "custom-select-menu-up" : "custom-select-menu-down",
                portal ? "custom-select-menu-portal custom-select-menu-portal-down" : "",
            ].filter(Boolean).join(" ")}
            id={menuId}
            data-modal-owner={modalOwner || undefined}
            role="listbox"
            aria-label={labelledBy ? undefined : ariaLabel || placeholder}
            aria-labelledby={labelledBy}
            style={portal ? portalStyle : undefined}
        >
            {normalizedOptions.map((option, index) => {
                const active = String(option.value) === String(value);

                return (
                    <button
                        key={option.value}
                        id={`${menuId}-${index}`}
                        type="button"
                        tabIndex={-1}
                        disabled={Boolean(option.disabled)}
                        aria-disabled={Boolean(option.disabled)}
                        onMouseDown={(event) => event.preventDefault()}
                        className={`custom-select-option slime-interactive ${active ? "active" : ""} ${currentIndex === index ? "keyboard-active" : ""}`}
                        onPointerDown={triggerSlimeSplash}
                        onClick={() => selectOption(option)}
                        role="option"
                        aria-selected={active}
                    >
                        {option.translate === false && !renderOption ? <span data-i18n-ignore="true">{option.label}</span> : renderOption ? renderOption(option, active) : option.label}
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
                id={id}
                role="combobox"
                aria-haspopup="listbox"
                aria-expanded={open && !disabled}
                aria-controls={open && !disabled ? menuId : undefined}
                aria-activedescendant={open && !disabled && currentIndex >= 0 ? `${menuId}-${currentIndex}` : undefined}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                aria-label={labelledBy ? undefined : ariaLabel || placeholder}
                aria-labelledby={labelledBy}
                disabled={disabled}
                onKeyDown={handleKeyDown}
                onPointerDown={handleTriggerPointerDown}
                onClick={() => open ? setOpen(false) : openMenu()}
            >
                <span key={selectedOption?.translate === false && !renderValue ? "literal" : "translated"} className={selectedOption ? "custom-select-value" : "custom-select-placeholder"} data-i18n-ignore={selectedOption?.translate === false && !renderValue ? "true" : undefined}>
                    {selectedOption
                        ? (renderValue ? renderValue(selectedOption) : selectedOption.label)
                        : placeholder}
                </span>
                <ChevronDown size={16} className="custom-select-chevron" aria-hidden="true" />
            </button>

            {portal ? (menu && createPortal(menu, document.body)) : menu}
        </div>
    );
}

Select.fieldControl = true;
