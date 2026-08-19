import React from "react";

export default function EmptyState({ as: Component = "div", className = "", children, ...props }) {
    return (
        <Component className={`empty-state ${className}`.trim()} {...props}>
            {children}
        </Component>
    );
}
