import React from "react";
import { triggerSlimeSplash } from "./slimeSplash";

export default function Button({
    children,
    type = "button",
    variant = "primary",
    className = "",
    onPointerDown,
    ...props
}) {
    function handlePointerDown(event) {
        triggerSlimeSplash(event);
        onPointerDown?.(event);
    }

    return (
        <button
            type={type}
            className={`btn btn-${variant} slime-interactive ${className}`.trim()}
            onPointerDown={handlePointerDown}
            {...props}
        >
            {children}
        </button>
    );
}
