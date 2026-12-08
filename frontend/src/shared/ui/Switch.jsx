import React from "react";

export default function Switch({
    checked,
    onChange,
    disabled = false,
    label,
    id,
    "aria-describedby": describedBy,
    "aria-invalid": invalid,
    "aria-labelledby": labelledBy,
}) {
    return (
        <label className="switch">
            <input
                id={id}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                aria-labelledby={labelledBy}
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
Switch.fieldControl = true;
