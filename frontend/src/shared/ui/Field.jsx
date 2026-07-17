import React from "react";

export default function Field({ label, children, hint, error, className = "" }) {
    return (
        <div className={`field ${className}`.trim()}>
            {label && <label>{label}</label>}
            {children}
            {hint && <small className="field-hint">{hint}</small>}
            {error && <small className="field-error">{error}</small>}
        </div>
    );
}
