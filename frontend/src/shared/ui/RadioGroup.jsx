import React from "react";
import Radio from "./Radio";

export default function RadioGroup({
    name,
    value,
    onChange,
    options = [],
    className = "",
    disabled = false,
}) {
    return (
        <div className={`ui-radio-group ${className}`.trim()} role="radiogroup">
            {options.map((option) => (
                <Radio
                    key={String(option.value)}
                    name={name}
                    value={option.value}
                    checked={String(value) === String(option.value)}
                    disabled={disabled || Boolean(option.disabled)}
                    label={option.label}
                    description={option.description}
                    onChange={() => onChange?.(option.value, option)}
                />
            ))}
        </div>
    );
}
