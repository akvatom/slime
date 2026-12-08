import React from "react";

export default function Radio({
    checked,
    onChange,
    label,
    description,
    disabled = false,
    className = "",
    ...props
}) {
    return (
        <label className={`ui-choice ui-radio ${disabled ? "is-disabled" : ""} ${className}`.trim()}>
            <input
                type="radio"
                checked={Boolean(checked)}
                disabled={disabled}
                onChange={(event) => {
                    if (event.target.checked) onChange?.(event);
                }}
                {...props}
            />
            <span className="ui-choice-control ui-radio-control" aria-hidden="true" />
            {(label || description) && (
                <span className="ui-choice-copy">
                    {label && <span className="ui-choice-label">{label}</span>}
                    {description && <small className="ui-choice-description">{description}</small>}
                </span>
            )}
        </label>
    );
}

Radio.fieldControl = true;
