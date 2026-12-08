import React, { forwardRef } from "react";

const TextInput = forwardRef(function TextInput(
    {
        icon,
        multiline = false,
        className = "",
        controlClassName = "",
        rows = 3,
        ...props
    },
    ref,
) {
    const Control = multiline ? "textarea" : "input";

    return (
        <div className={`ui-text-control ${icon ? "ui-text-control-with-icon" : ""} ${className}`.trim()}>
            {icon && <span className="ui-text-control-icon" aria-hidden="true">{icon}</span>}
            <Control
                ref={ref}
                rows={multiline ? rows : undefined}
                className={`ui-text-control-input ${multiline ? "ui-text-control-textarea" : ""} ${controlClassName}`.trim()}
                {...props}
            />
        </div>
    );
});

export default TextInput;

TextInput.fieldControl = true;
