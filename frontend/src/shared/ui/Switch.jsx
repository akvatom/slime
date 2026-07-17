import React from "react";

export default function Switch({
    checked,
    onChange,
    disabled = false,
    label,
}) {
    return (
        <label className="switch">
            <input
                type="checkbox"
                checked={checked}
                disabled={disabled}
                onChange={(event) => onChange(event.target.checked)}
            />

            <span className="switch-slider" />

            {label && (
                <span className="switch-label">
                    {label}
                </span>
            )}
        </label>
    );
}