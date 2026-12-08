import React, { useId } from "react";

// Only known single controls are cloned. Composite fields keep their own labels.
function isFieldControl(element) {
    return React.isValidElement(element) && (
        ["input", "textarea", "select"].includes(element.type) || element.type?.fieldControl === true
    );
}

export default function Field({ label, children, hint, error, className = "", htmlFor }) {
    const uid = useId();
    const items = React.Children.toArray(children);
    const control = items.length === 1 && isFieldControl(items[0]) ? items[0] : null;
    const controlId = control ? (control.props.id || htmlFor || `${uid}-control`) : htmlFor;
    const labelId = `${uid}-label`;
    const hintId = `${uid}-hint`;
    const errorId = `${uid}-error`;
    const describedBy = [control?.props["aria-describedby"], hint && hintId, error && errorId].filter(Boolean).join(" ") || undefined;
    const content = control ? React.cloneElement(control, {
        id: controlId,
        "aria-describedby": describedBy,
        "aria-invalid": error ? true : control.props["aria-invalid"],
        ...(label && control.type?.fieldControl === true && !control.props["aria-label"] && !control.props["aria-labelledby"] ? { "aria-labelledby": labelId } : {}),
    }) : children;
    return (
        <div className={`field ${className}`.trim()} role={label && !controlId ? "group" : undefined} aria-labelledby={label && !controlId ? labelId : undefined}>
            {label && (controlId ? <label id={labelId} htmlFor={controlId}>{label}</label> : <span id={labelId} className="field-label">{label}</span>)}
            {content}
            {hint && <small id={hintId} className="field-hint">{hint}</small>}
            {error && <small id={errorId} className="field-error">{error}</small>}
        </div>
    );
}
