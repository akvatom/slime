import { ModalScope, useModalOwner, topModal, registerModal, belongsToModal, modalTabStops, focusElement } from "./modalScope";
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { triggerSlimeSplash } from "./slimeSplash";

const MODAL_EXIT_MS = 260;

export default function Modal({ open, title, onClose, children, footer = null, closeOnBackdrop = true, className = "", shellClassName = "" }) {
    const modalId = useId();
    const parentOwner = useModalOwner();
    const dialogRef = useRef(null);
    const requestCloseRef = useRef(null);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;
    const [rendered, setRendered] = useState(Boolean(open));
    const [closing, setClosing] = useState(false);
    const closeTimerRef = useRef(null);
    const resetTimerRef = useRef(null);
    const openRef = useRef(Boolean(open));

    useEffect(() => {
        openRef.current = Boolean(open);
    }, [open]);

    useEffect(() => () => {
        window.clearTimeout(closeTimerRef.current);
        window.clearTimeout(resetTimerRef.current);
    }, []);

    useEffect(() => {
        let externalCloseTimer = null;

        if (open) {
            setRendered(true);
            setClosing(false);
            return undefined;
        }

        if (rendered) {
            setClosing(true);
            externalCloseTimer = window.setTimeout(() => {
                setRendered(false);
                setClosing(false);
            }, MODAL_EXIT_MS);
        }

        return () => window.clearTimeout(externalCloseTimer);
    }, [open, rendered]);

    function requestClose() {
        if (closing || topModal()?.id !== modalId) {
            return;
        }

        setClosing(true);
        window.clearTimeout(closeTimerRef.current);
        window.clearTimeout(resetTimerRef.current);

        closeTimerRef.current = window.setTimeout(() => {
            onCloseRef.current?.();

            resetTimerRef.current = window.setTimeout(() => {
                if (openRef.current) {
                    setClosing(false);
                }
            }, 40);
        }, MODAL_EXIT_MS);
    }

    requestCloseRef.current = requestClose;

    useLayoutEffect(() => {
        if (!rendered || !dialogRef.current) return undefined;
        const entry = { id: modalId, parent: parentOwner, element: dialogRef.current };
        const opener = document.activeElement;
        const unregister = registerModal(entry);
        if (topModal() === entry) focusElement(entry.element);

        function handleFocus(event) {
            if (topModal() === entry && !belongsToModal(entry, event.target)) focusElement(entry.element);
        }
        function handleKeyDown(event) {
            if (topModal() !== entry || event.defaultPrevented) return;
            if (event.key === "Escape") {
                event.preventDefault();
                requestCloseRef.current?.();
            } else if (event.key === "Tab") {
                const stops = modalTabStops(entry);
                const index = stops.indexOf(document.activeElement);
                const next = index < 0 ? (event.shiftKey ? stops.at(-1) : stops[0]) : stops[(index + (event.shiftKey ? -1 : 1) + stops.length) % stops.length];
                event.preventDefault();
                focusElement(next || entry.element, false);
            }
        }
        document.addEventListener("focusin", handleFocus);
        window.addEventListener("keydown", handleKeyDown);
        return () => {
            document.removeEventListener("focusin", handleFocus);
            window.removeEventListener("keydown", handleKeyDown);
            const wasTop = topModal() === entry;
            unregister();
            if (wasTop) queueMicrotask(() => {
                const next = topModal();
                if (next && belongsToModal(next, document.activeElement)) return;
                if (!next || belongsToModal(next, opener)) focusElement(opener);
                if (next && !belongsToModal(next, document.activeElement)) focusElement(next.element);
            });
        };
    }, [rendered, modalId, parentOwner]);

    if (!rendered) return null;

    const backdropClassName = closing
        ? "modal-backdrop modal-backdrop-out"
        : "modal-backdrop modal-backdrop-in";

    const modalShellClassName = `${closing
        ? "modal-shell modal-shell-out"
        : "modal-shell modal-shell-in"} ${shellClassName}`.trim();

    const modalClassName = `modal ${className}`.trim();

    function handleBackdropMouseDown(event) {
        if (!closeOnBackdrop || event.target !== event.currentTarget) {
            return;
        }

        requestClose();
    }

    return (
        <ModalScope.Provider value={modalId}>
        <div
            className={backdropClassName}
            onMouseDown={handleBackdropMouseDown}
            role="presentation"
        >
            <div
                className={modalShellClassName}
                onMouseDown={(event) => event.stopPropagation()}
            >
                <div
                    ref={dialogRef}
                    tabIndex={-1}
                    data-modal-owner={modalId}
                    className={modalClassName}
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby={title ? `${modalId}-title` : undefined}
                    aria-label={title ? undefined : "Диалог"}
                >
                    <div className="modal-header">
                        <h3 className="modal-title" id={`${modalId}-title`}>{title}</h3>
                        <button
                            type="button"
                            className="modal-close slime-interactive"
                            onPointerDown={triggerSlimeSplash}
                            onClick={requestClose}
                            aria-label="Закрыть"
                        >
                            ×
                        </button>
                    </div>

                    <div className="modal-body">
                        {children}
                    </div>

                    {footer && (
                        <div className="modal-footer">
                            {footer}
                        </div>
                    )}
                </div>
            </div>
        </div>
        </ModalScope.Provider>
    );
}
