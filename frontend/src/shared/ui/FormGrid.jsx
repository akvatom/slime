import React from "react";

export default function FormGrid({ as: Component = "div", className = "", children, ...props }) {
    return (
        <Component className={`form-grid ${className}`.trim()} {...props}>
            {children}
        </Component>
    );
}
