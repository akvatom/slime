import React from "react";

export default function ModalActions({ as: Component = "div", className = "", children, ...props }) {
    return (
        <Component className={`modal-actions ${className}`.trim()} {...props}>
            {children}
        </Component>
    );
}
