import React from "react";

export default function Checkbox({
    checked,
    onChange,
    label,
    description,
    disabled = false,
    className = "",
    ...props
}) {
    return (
        <label className={`ui-choice ui-checkbox ${disabled ? "is-disabled" : ""} ${className}`.trim()}>
            <input
                type="checkbox"
                checked={Boolean(checked)}
                disabled={disabled}
                onChange={(event) => onChange?.(event.target.checked, event)}
                {...props}
            />
            <span className="ui-choice-control ui-checkbox-control" aria-hidden="true" />
            {(label || description) && (
                <span className="ui-choice-copy">
                    {label && <span className="ui-choice-label">{label}</span>}
                    {description && <small className="ui-choice-description">{description}</small>}
                </span>
            )}
        </label>
    );
}

Checkbox.fieldControl = true;
