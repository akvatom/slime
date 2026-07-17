import React from "react";
import SlimeLogo from "./SlimeLogo";

export default function LoadingLogo({ full = false, inline = false, label = "Загрузка" }) {
    const className = [
        "route-loading",
        full ? "route-loading-full" : "",
        inline ? "route-loading-inline" : "",
    ].filter(Boolean).join(" ");

    return (
        <div className={className} role="status" aria-label={label}>
            <SlimeLogo className="route-loading-logo" />
            <span className="sr-only">{label}</span>
        </div>
    );
}
