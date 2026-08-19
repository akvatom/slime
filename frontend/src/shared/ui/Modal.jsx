import React, { useEffect, useRef, useState } from "react";
import { triggerSlimeSplash } from "./slimeSplash";

const MODAL_EXIT_MS = 260;

export default function Modal({ open, title, onClose, children, footer = null, closeOnBackdrop = true }) {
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
        if (closing) {
            return;
        }

        setClosing(true);
        window.clearTimeout(closeTimerRef.current);
        window.clearTimeout(resetTimerRef.current);

        closeTimerRef.current = window.setTimeout(() => {
            onClose?.();

            resetTimerRef.current = window.setTimeout(() => {
                if (openRef.current) {
                    setClosing(false);
                }
            }, 40);
        }, MODAL_EXIT_MS);
    }

    useEffect(() => {
        if (!rendered || !open) {
            return undefined;
        }

        function handleKeyDown(event) {
            if (event.key === "Escape") {
                requestClose();
            }
        }

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [open, rendered, closing]);

    if (!rendered) return null;

    const backdropClassName = closing
        ? "modal-backdrop modal-backdrop-out"
        : "modal-backdrop modal-backdrop-in";

    const modalShellClassName = closing
        ? "modal-shell modal-shell-out"
        : "modal-shell modal-shell-in";

    const modalClassName = "modal";

    function handleBackdropMouseDown(event) {
        if (!closeOnBackdrop || event.target !== event.currentTarget) {
            return;
        }

        requestClose();
    }

    return (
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
                    className={modalClassName}
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby={title ? "slime-modal-title" : undefined}
                >
                    <div className="modal-header">
                        <h3 className="modal-title" id="slime-modal-title">{title}</h3>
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
    );
}
